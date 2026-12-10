import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { ICS_KNOWLEDGE } from './knowledge.js';

const app = express();
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.GROQ_API_KEY;
const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
const model = process.env.OPENAI_MODEL || 'qwen/qwen3.8-27b';
const sessions = new Map();
const MAX_HISTORY = 16;
const SESSION_TTL = 1000 * 60 * 60 * 4;

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map((v) => v.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) { if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true); return callback(new Error('Origem não permitida pelo CORS.')); } }));
app.use(express.json({ limit: '20kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'rate_limited', message: 'Muitas solicitações. Aguarde um minuto.' } } }));

app.get('/api/health', (_req, res) => res.json({ online: true, aiConfigured: Boolean(apiKey), model }));
app.post('/api/chat/reset', (req, res) => { const id = String(req.body?.sessionId || ''); sessions.delete(id); res.json({ ok: true }); });
app.post('/api/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  let sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
  if (!message) return res.status(400).json({ error: { code: 'invalid_message' } });
  if (message.length > 1200) return res.status(413).json({ error: { code: 'message_too_long' } });
  if (!apiKey) return res.status(503).json({ error: { code: 'missing_api_key' } });
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) sessionId = `s_${randomUUID().replaceAll('-', '')}`;

  const now = Date.now();
  for (const [id, session] of sessions) if (now - session.updatedAt > SESSION_TTL) sessions.delete(id);
  const session = sessions.get(sessionId) || { messages: [], updatedAt: now };
  const messages = [
    { role: 'system', content: `Você é JARVIS AI, assistente virtual do Instituto Café Solidário. Responda em português brasileiro, com naturalidade, clareza e objetividade. Para perguntas institucionais, use somente os fatos confirmados abaixo. Nunca invente dados. Se a informação não estiver na base, diga que não tem confirmação e indique o telefone oficial. Você também pode responder perguntas gerais, deixando claro quando não forem informações oficiais do ICS.

BASE OFICIAL:
${ICS_KNOWLEDGE}` },
    ...session.messages,
    { role: 'user', content: message },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);
  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, temperature: 0.55, max_tokens: 700 }), signal: controller.signal,
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const code = upstream.status === 401 ? 'invalid_api_key' : upstream.status === 404 ? 'model_not_found' : upstream.status === 429 ? 'rate_limited' : 'upstream_error';
      return res.status(upstream.status === 429 ? 429 : 502).json({ error: { code, message: 'Falha ao consultar o serviço de IA.' } });
    }
    const reply = payload?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) return res.status(502).json({ error: { code: 'empty_response' } });
    session.messages = [...session.messages, { role: 'user', content: message }, { role: 'assistant', content: reply.trim() }].slice(-MAX_HISTORY);
    session.updatedAt = Date.now(); sessions.set(sessionId, session);
    return res.json({ reply: reply.trim(), sessionId, model });
  } catch (error) {
    const code = error.name === 'AbortError' ? 'timeout' : 'upstream_error';
    return res.status(502).json({ error: { code, message: 'Não foi possível obter resposta da IA.' } });
  } finally { clearTimeout(timeout); }
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError) return res.status(400).json({ error: { code: 'invalid_json' } });
  if (error.message?.includes('CORS')) return res.status(403).json({ error: { code: 'origin_denied' } });
  console.error('[server]', error.message);
  return res.status(500).json({ error: { code: 'internal_error' } });
});
app.listen(port, () => console.log(`JARVIS backend ativo em http://localhost:${port} · modelo: ${model}`));
