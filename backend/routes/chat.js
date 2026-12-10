/**
 * Rotas do chat do JARVIS.
 *
 * POST /api/chat        → recebe a mensagem, consulta a Groq e devolve a resposta.
 * POST /api/chat/reset  → apaga o histórico de uma sessão.
 */

import { Router } from 'express';

import { buildSystemPrompt } from '../config/systemPrompt.js';
import { createChatCompletion, GroqServiceError } from '../services/groqService.js';
import {
  appendTurn,
  createSessionId,
  getHistory,
  isValidSessionId,
  resetSession,
} from '../services/conversationStore.js';

const MAX_MESSAGE_LENGTH = 1000;

const ROUTE_LABELS = {
  inicio: 'Início',
  projetos: 'Projetos',
  sobre: 'Sobre',
  recursos: 'Recursos',
  ajuda: 'Ajuda',
};

const NAV_PATTERNS = [
  /^(por favor,?\s+)?(me\s+)?(leve|leva|levar|levem|ir|va|vai|vou|navegue|navegar|acesse|acessar|abra|abrir|abre|mostre|mostrar|mostra|direcione|mande|manda)\b/,
  /\b(me\s+leve|me\s+leva|me\s+mande|me\s+manda|pode\s+me\s+levar)\b/,
];

const ROUTE_HINTS = [
  { route: 'inicio', words: ['inicio', 'home', 'pagina inicial', 'principal', 'comeco', 'tela inicial'] },
  { route: 'projetos', words: ['projetos', 'projeto', 'portfolio'] },
  { route: 'sobre', words: ['sobre', 'institucional'] },
  { route: 'recursos', words: ['recursos', 'recurso', 'funcionalidades', 'funcionalidade'] },
  { route: 'ajuda', words: ['ajuda', 'comandos', 'suporte', 'faq'] },
];

const normalize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function detectNavigation(message) {
  const text = normalize(message);
  if (!text) return null;

  const isCommand = NAV_PATTERNS.some((pattern) => pattern.test(text));
  if (!isCommand) return null;

  const match = ROUTE_HINTS.find((route) => route.words.some((word) => text.includes(word)));
  return match ? match.route : null;
}

const router = Router();

router.post('/', async (req, res, next) => {
  const body = req.body ?? {};
  const rawMessage = body.message;

  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    return res.status(400).json({
      error: {
        code: 'empty_message',
        message: 'Envie uma mensagem para o JARVIS.',
      },
    });
  }

  const message = rawMessage.trim();

  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: {
        code: 'message_too_long',
        message: `A mensagem pode ter no máximo ${MAX_MESSAGE_LENGTH} caracteres.`,
      },
    });
  }

  const sessionId = isValidSessionId(body.sessionId) ? body.sessionId : createSessionId();
  const history = getHistory(sessionId);

  const messages = [
    { role: 'system', content: buildSystemPrompt() },
    ...history,
    { role: 'user', content: message },
  ];

  try {
    const result = await createChatCompletion({ messages });

    appendTurn(sessionId, message, result.content);

    const navigate = detectNavigation(message);

    return res.json({
      reply: result.content,
      sessionId,
      navigate: navigate && ROUTE_LABELS[navigate] ? navigate : null,
      model: result.model,
      usage: result.usage,
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/reset', (req, res) => {
  const { sessionId } = req.body ?? {};

  if (isValidSessionId(sessionId)) resetSession(sessionId);

  return res.json({ ok: true });
});

export { GroqServiceError };
export default router;
