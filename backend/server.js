/**
 * Servidor do JARVIS AI — Instituto Café Solidário.
 *
 * - Serve o frontend existente (pasta "Júlio") e expõe a API.
 * - Carrega credenciais exclusivamente no backend, via .env.
 * - Nunca devolve a chave da API para o navegador.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';

import chatRouter from './routes/chat.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { getPublicConfig, GroqServiceError } from './services/groqService.js';
import { getStoreStats } from './services/conversationStore.js';

const backendDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(backendDir, '..');

// O .env fica na raiz do projeto; um .env dentro de backend/ tem prioridade.
dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.join(backendDir, '.env') });

const PORT = Number(process.env.PORT) || 3000;
const frontendDir = process.env.FRONTEND_DIR
  ? path.resolve(rootDir, process.env.FRONTEND_DIR)
  : path.join(rootDir, 'Júlio');

const DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5501',
  'http://127.0.0.1:5501',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];

const extraOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowAllOrigins = extraOrigins.includes('*');
const allowedOrigins = new Set([...DEFAULT_ORIGINS, ...extraOrigins]);

const app = express();

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowAllOrigins) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  maxAge: 600,
}));

app.use(express.json({ limit: '16kb', strict: true }));

// Log enxuto: nunca registra mensagens nem credenciais.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/')) return next();

  const startedAt = Date.now();
  const method = req.method;
  const pathLabel = req.originalUrl.split('?')[0];

  res.on('finish', () => {
    const elapsed = Date.now() - startedAt;
    console.log(`[api] ${method} ${pathLabel} ${res.statusCode} ${elapsed}ms`);
  });

  res.setHeader('Cache-Control', 'no-store');
  return next();
});

app.get('/api/health', (req, res) => {
  const config = getPublicConfig();

  res.json({
    status: 'ok',
    service: 'jarvis-ai-ics',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    model: config.model,
    aiConfigured: config.keyConfigured,
    memory: getStoreStats(),
  });
});

const chatLimiter = createRateLimiter({
  windowMs: Number(process.env.CHAT_RATE_LIMIT_WINDOW_MS) || 60_000,
  max: Number(process.env.CHAT_RATE_LIMIT_MAX) || 20,
  message: 'Muitas perguntas em pouco tempo. Aguarde alguns segundos e tente novamente.',
});

// O reset não consome tokens da IA e precisa funcionar mesmo após o limite,
// para o visitante conseguir recomeçar a conversa.
app.use('/api/chat', (req, res, next) => {
  if (req.method === 'POST' && req.path === '/reset') return next();
  return chatLimiter(req, res, next);
}, chatRouter);

app.use('/api', (req, res) => {
  res.status(404).json({
    error: { code: 'not_found', message: 'Rota da API não encontrada.' },
  });
});

app.use(express.static(frontendDir, { index: 'index.html', extensions: ['html'] }));

// Erros de JSON malformado e corpo grande demais.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'invalid_json', message: 'O corpo da requisição não é um JSON válido.' },
    });
  }

  if (error?.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'payload_too_large', message: 'A mensagem enviada é muito grande.' },
    });
  }

  const status = Number(error?.status) || 500;
  const isAiError = error instanceof GroqServiceError;
  const code = error?.code || 'internal_error';

  const message = status >= 500 && !isAiError
    ? 'Ocorreu um erro interno no servidor. Tente novamente em instantes.'
    : (error?.message || 'Não foi possível concluir a solicitação.');

  if (status >= 500) {
    console.error(`[api] ${code}: ${error?.message || error}`);
  }

  if (error?.retryAfter) {
    res.setHeader('Retry-After', String(error.retryAfter));
  }

  return res.status(status).json({ error: { code, message } });
});

const server = app.listen(PORT, () => {
  const config = getPublicConfig();

  console.log('');
  console.log('  JARVIS AI · Instituto Café Solidário');
  console.log(`  Frontend: http://localhost:${PORT}`);
  console.log(`  API:      http://localhost:${PORT}/api/health`);
  console.log(`  Modelo:   ${config.model}`);
  console.log(`  Chave:    ${config.keyConfigured ? 'configurada' : 'AUSENTE (configure o .env)'}`);
  console.log('');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[server] A porta ${PORT} já está em uso. Encerre o outro processo ou defina PORT no .env.`);
    process.exit(1);
  }

  throw error;
});

function shutdown(signal) {
  console.log(`\n[server] Encerrando (${signal})...`);

  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export default app;
