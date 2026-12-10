import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ICS_KNOWLEDGE } from './knowledge.js';

const app = express();

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';
const port = Number(process.env.PORT || 3001);
const apiKey = process.env.GROQ_API_KEY?.trim();
const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const model = process.env.OPENAI_MODEL?.trim() || 'qwen/qwen3.8-27b';
const MAX_MESSAGE_LENGTH = 1200;
const MAX_HISTORY_MESSAGES = 16;
const MAX_BODY_SIZE = '20kb';
const REQUEST_TIMEOUT_MS = 35_000;
const SESSION_TTL_MS = readPositiveInteger(process.env.SESSION_TTL_MS, 4 * 60 * 60 * 1000);
const MAX_SESSIONS = readPositiveInteger(process.env.SESSION_MAX_SESSIONS, 3000);
const SESSION_CLEANUP_INTERVAL_MS = 60_000;

function readPositiveInteger(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function validateStartupConfig() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT deve ser um número inteiro entre 1 e 65535.');
  }

  let parsedBaseUrl;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error('OPENAI_BASE_URL precisa ser uma URL válida.');
  }

  if (!['http:', 'https:'].includes(parsedBaseUrl.protocol)) {
    throw new Error('OPENAI_BASE_URL deve utilizar HTTP ou HTTPS.');
  }

  if (isProduction && parsedBaseUrl.protocol !== 'https:') {
    throw new Error('OPENAI_BASE_URL deve utilizar HTTPS em produção.');
  }

  if (isProduction && !apiKey) {
    throw new Error('GROQ_API_KEY é obrigatória em produção.');
  }

  if (isProduction && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
    throw new Error('SESSION_SECRET é obrigatória em produção e deve ter pelo menos 32 caracteres.');
  }

  if (isProduction && !process.env.CORS_ORIGIN?.trim()) {
    throw new Error('CORS_ORIGIN deve listar os domínios permitidos em produção.');
  }
}

validateStartupConfig();

const sessionSecret = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET && !isProduction) {
  console.warn('[config] SESSION_SECRET não definida. As sessões serão invalidadas quando o backend reiniciar.');
}

const sessions = new Map();
const sessionLocks = new Map();

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// O Express só deve confiar no número real de proxies configurado pelo operador.
const trustedProxyHops = process.env.TRUST_PROXY?.trim();
if (trustedProxyHops) {
  const hops = Number(trustedProxyHops);
  if (!Number.isInteger(hops) || hops < 0 || hops > 10) {
    throw new Error('TRUST_PROXY deve ser um número inteiro entre 0 e 10.');
  }
  app.set('trust proxy', hops);
}

const configuredOrigins = new Set(
  (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

for (const origin of configuredOrigins) {
  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    throw new Error(`CORS_ORIGIN contém uma origem inválida: ${origin}`);
  }

  if (parsedOrigin.origin !== origin || parsedOrigin.origin === 'null') {
    throw new Error(`CORS_ORIGIN deve conter somente origens, sem caminhos: ${origin}`);
  }

  if (isProduction && parsedOrigin.protocol !== 'https:') {
    throw new Error(`Origens HTTPS são obrigatórias em produção: ${origin}`);
  }
}

function isLoopbackOrigin(origin) {
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

app.use(cors({
  origin(origin, callback) {
    // Chamadas sem Origin (curl, health checks e backend-to-backend) continuam válidas.
    if (!origin) return callback(null, false);
    if (configuredOrigins.has(origin)) return callback(null, true);
    if (!isProduction && (origin === 'null' || isLoopbackOrigin(origin))) {
      return callback(null, true);
    }

    const error = new Error('Origem não permitida pelo CORS.');
    error.code = 'origin_denied';
    return callback(error);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept'],
  optionsSuccessStatus: 204,
}));

const chatRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({
      error: {
        code: 'rate_limited',
        message: 'Muitas solicitações. Aguarde um minuto e tente novamente.',
      },
    });
  },
});

// O limitador vem antes do parser para evitar trabalho desnecessário com corpos abusivos.
app.use('/api/chat', chatRateLimiter);
app.use(express.json({ limit: MAX_BODY_SIZE, strict: true }));

function signSessionId(id) {
  return createHmac('sha256', sessionSecret).update(id).digest('base64url');
}

function createSessionToken() {
  const id = randomBytes(16).toString('hex');
  return {
    id,
    token: `s_${id}.${signSessionId(id)}`,
  };
}

function verifySessionToken(token) {
  if (typeof token !== 'string') return null;

  const match = /^s_([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;

  const [, id, signature] = match;
  const expected = Buffer.from(signSessionId(id), 'base64url');
  const provided = Buffer.from(signature, 'base64url');

  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return null;
  }

  return id;
}

function cleanupExpiredSessions(now = Date.now()) {
  for (const [id, session] of sessions) {
    if (now - session.updatedAt > SESSION_TTL_MS && !sessionLocks.has(id)) {
      sessions.delete(id);
    }
  }

  while (sessions.size > MAX_SESSIONS) {
    let oldestId = null;
    let oldestTimestamp = Number.POSITIVE_INFINITY;

    for (const [id, session] of sessions) {
      if (!sessionLocks.has(id) && session.updatedAt < oldestTimestamp) {
        oldestId = id;
        oldestTimestamp = session.updatedAt;
      }
    }

    if (!oldestId) break;
    sessions.delete(oldestId);
  }
}

function getOrCreateSession(id) {
  const now = Date.now();
  let session = sessions.get(id);

  if (session && now - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(id);
    session = null;
  }

  if (!session) {
    if (sessions.size >= MAX_SESSIONS) {
      let oldestId = null;
      let oldestTimestamp = Number.POSITIVE_INFINITY;

      for (const [candidateId, candidate] of sessions) {
        if (sessionLocks.has(candidateId)) continue;
        if (candidate.updatedAt < oldestTimestamp) {
          oldestTimestamp = candidate.updatedAt;
          oldestId = candidateId;
        }
      }

      if (oldestId) sessions.delete(oldestId);
    }

    session = { messages: [], createdAt: now, updatedAt: now };
  }

  // Reinsere para manter a ordem aproximada de uso recente do Map.
  sessions.delete(id);
  sessions.set(id, session);
  return session;
}

async function withSessionLock(id, callback) {
  const previous = sessionLocks.get(id) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  sessionLocks.set(id, current);
  await previous.catch(() => {});

  try {
    return await callback();
  } finally {
    release();
    if (sessionLocks.get(id) === current) {
      sessionLocks.delete(id);
      cleanupExpiredSessions();
    }
  }
}

const cleanupTimer = setInterval(cleanupExpiredSessions, SESSION_CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

app.get('/api/health', (_req, res) => {
  res.json({
    online: true,
    aiConfigured: Boolean(apiKey),
    model,
    ttsConfigured: Boolean(process.env.ELEVENLABS_API_KEY),
  });
});

app.post('/api/tts', async (req, res, next) => {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({
      error: { code: 'tts_not_configured', message: 'Síntese ElevenLabs não configurada no servidor.' },
    });
  }

  const { text, voice_id, model_id = 'eleven_multilingual_v2', output_format = 'mp3_44100_128' } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: { code: 'invalid_text', message: 'Texto é obrigatório.' } });
  }

  const targetVoiceId = voice_id || process.env.ELEVENLABS_VOICE_ID || '';

  try {
    const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': apiKey,
      },
      body: JSON.stringify({
        text: text.trim(),
        model_id,
        output_format,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.3,
          use_speaker_boost: true,
        },
      }),
    });

    if (!upstream.ok) {
      const errorBody = await upstream.text().catch(() => '');
      console.error(`[elevenlabs] HTTP ${upstream.status}: ${errorBody}`);
      return res.status(upstream.status >= 500 ? 502 : 400).json({
        error: {
          code: 'elevenlabs_error',
          message: 'Falha ao gerar áudio com ElevenLabs.',
        },
      });
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, no-cache');
    res.send(buffer);
  } catch (error) {
    return next(error);
  }
});

app.post('/api/chat/reset', async (req, res, next) => {
  const sessionId = verifySessionToken(req.body?.sessionId);
  if (!sessionId) return res.status(204).end();

  try {
    await withSessionLock(sessionId, async () => {
      sessions.delete(sessionId);
    });
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

app.post('/api/chat', async (req, res, next) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

  if (!message) {
    return res.status(400).json({ error: { code: 'invalid_message', message: 'A mensagem não pode ficar vazia.' } });
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(413).json({ error: { code: 'message_too_long', message: 'A mensagem ultrapassa o limite de 1200 caracteres.' } });
  }

  if (!apiKey) {
    return res.status(503).json({ error: { code: 'missing_api_key', message: 'A chave da API não está configurada no servidor.' } });
  }

  let sessionId = verifySessionToken(req.body?.sessionId);
  let sessionToken = req.body?.sessionId;
  let isNewSession = false;

  // Um token assinado só é reutilizado enquanto a sessão existir no processo.
  // Após reset, expiração, remoção por capacidade ou reinício, emite-se outro token.
  if (!sessionId || !sessions.has(sessionId)) {
    const created = createSessionToken();
    sessionId = created.id;
    sessionToken = created.token;
    isNewSession = true;
  }

  try {
    await withSessionLock(sessionId, async () => {
      // O token pode ter sido revogado por um reset enquanto esta requisição aguardava a fila.
      if (!isNewSession && !sessions.has(sessionId)) {
        const created = createSessionToken();
        sessionId = created.id;
        sessionToken = created.token;
        isNewSession = true;
      }
  
      const session = getOrCreateSession(sessionId);
      const messages = [
        {
          role: 'system',
          content: `Você é JARVIS AI, assistente virtual do Instituto Café Solidário. Responda em português brasileiro, com naturalidade, clareza e objetividade. Para perguntas institucionais, use somente os fatos confirmados abaixo. Nunca invente dados. Se a informação não estiver na base, diga que não tem confirmação e indique o telefone oficial. Você também pode responder perguntas gerais, deixando claro quando não forem informações oficiais do ICS.
  
  BASE OFICIAL:
  ${ICS_KNOWLEDGE}`,
        },
        ...session.messages,
        { role: 'user', content: message },
      ];
  
      const controller = new AbortController();
      let timedOut = false;
      let clientDisconnected = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);
  
      const abortForDisconnectedClient = () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
          controller.abort();
        }
      };
  
      req.once('aborted', abortForDisconnectedClient);
      res.once('close', abortForDisconnectedClient);
  
      try {
        const upstream = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.55,
            max_tokens: 700,
          }),
          signal: controller.signal,
        });
  
        const payload = await upstream.json().catch(() => null);
  
        if (!upstream.ok) {
          const upstreamStatus = upstream.status;
          const code = upstreamStatus === 401
            ? 'invalid_api_key'
            : upstreamStatus === 403
              ? 'upstream_forbidden'
              : upstreamStatus === 404
                ? 'model_not_found'
                : upstreamStatus === 429
                  ? 'rate_limited'
                  : upstreamStatus >= 500
                    ? 'upstream_unavailable'
                    : 'upstream_error';
  
          console.error(`[groq] Resposta HTTP ${upstreamStatus}. Código interno: ${code}.`);
  
          if (!clientDisconnected && !res.destroyed) {
            const httpStatus = upstreamStatus === 429 ? 429 : 502;
            res.status(httpStatus).json({
              error: {
                code,
                message: 'Falha ao consultar o serviço de inteligência artificial.',
              },
            });
          }
          return;
        }
  
        const reply = payload?.choices?.[0]?.message?.content;
        if (typeof reply !== 'string' || !reply.trim()) {
          if (!clientDisconnected && !res.destroyed) {
            res.status(502).json({ error: { code: 'empty_response', message: 'O serviço de IA retornou uma resposta vazia.' } });
          }
          return;
        }
  
        const normalizedReply = reply.trim();
        session.messages = [
          ...session.messages,
          { role: 'user', content: message },
          { role: 'assistant', content: normalizedReply },
        ].slice(-MAX_HISTORY_MESSAGES);
        session.updatedAt = Date.now();
  
        if (!clientDisconnected && !res.destroyed) {
          res.json({
            reply: normalizedReply,
            sessionId: sessionToken,
            model,
          });
        }
      } catch (error) {
        if (clientDisconnected || res.destroyed) return;
  
        const code = timedOut || error.name === 'AbortError' ? 'timeout' : 'upstream_error';
        const messageText = code === 'timeout'
          ? 'O serviço de IA demorou demais para responder. Tente novamente.'
          : 'Não foi possível consultar o serviço de IA.';
  
        console.error(`[groq] Falha na comunicação: ${code}.`);
        if (!res.headersSent) {
          res.status(502).json({ error: { code, message: messageText } });
        }
      } finally {
        clearTimeout(timeout);
        req.off('aborted', abortForDisconnectedClient);
        res.off('close', abortForDisconnectedClient);
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.use((error, _req, res, _next) => {
  if (res.destroyed) return;
  if (res.headersSent) return res.end();

  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'payload_too_large', message: 'O corpo da requisição ultrapassa o limite permitido.' } });
  }

  if (error?.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    return res.status(400).json({ error: { code: 'invalid_json', message: 'O corpo da requisição contém JSON inválido.' } });
  }

  if (error?.code === 'origin_denied') {
    return res.status(403).json({ error: { code: 'origin_denied', message: 'Esta origem não está autorizada a acessar a API.' } });
  }

  console.error('[server] Erro interno:', error?.message || 'erro desconhecido');
  return res.status(500).json({ error: { code: 'internal_error', message: 'Ocorreu um erro interno no servidor.' } });
});

const server = app.listen(port, () => {
  console.log(`JARVIS backend ativo em http://localhost:${port} · modelo: ${model}`);
});

function shutdown(signal) {
  console.log(`[server] ${signal} recebido. Encerrando...`);
  clearInterval(cleanupTimer);
  server.close((error) => {
    if (error) {
      console.error('[server] Erro ao encerrar:', error.message);
      process.exitCode = 1;
    }
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
