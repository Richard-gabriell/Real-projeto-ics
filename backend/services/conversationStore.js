/**
 * Memória temporária das conversas.
 *
 * - Uma sessão por visitante (sessionId enviado pelo frontend).
 * - Histórico separado, com limite de mensagens e expiração por inatividade.
 * - Nada de dados pessoais: guardamos apenas as mensagens trocadas.
 * - A interface é isolada para permitir trocar por banco de dados no futuro.
 */

import { randomUUID } from 'node:crypto';

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutos
const MAX_MESSAGES_PER_SESSION = 12; // 6 trocas (pergunta + resposta)
const MAX_SESSIONS = 500;
const MAX_STORED_CHARS = 1200;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const sessions = new Map();
const now = () => Date.now();

function pruneExpired() {
  const limit = now() - SESSION_TTL_MS;

  for (const [id, session] of sessions) {
    if (session.updatedAt < limit) sessions.delete(id);
  }
}

function enforceCapacity() {
  while (sessions.size > MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

function touch(id, session) {
  sessions.delete(id);
  session.updatedAt = now();
  sessions.set(id, session);
}

export function isValidSessionId(value) {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

export function createSessionId() {
  return `s_${randomUUID().replace(/-/g, '')}`;
}

export function getHistory(sessionId) {
  pruneExpired();

  const session = sessions.get(sessionId);
  if (!session) return [];

  touch(sessionId, session);

  return session.messages.map((message) => ({ ...message }));
}

export function appendTurn(sessionId, userMessage, assistantMessage) {
  pruneExpired();

  const session = sessions.get(sessionId) || {
    messages: [],
    createdAt: now(),
    updatedAt: now(),
  };

  const trim = (value) => String(value ?? '').slice(0, MAX_STORED_CHARS);

  session.messages.push({ role: 'user', content: trim(userMessage) });
  session.messages.push({ role: 'assistant', content: trim(assistantMessage) });

  if (session.messages.length > MAX_MESSAGES_PER_SESSION) {
    session.messages.splice(0, session.messages.length - MAX_MESSAGES_PER_SESSION);
  }

  touch(sessionId, session);
  enforceCapacity();

  return session.messages.length;
}

export function resetSession(sessionId) {
  return sessions.delete(sessionId);
}

export function getStoreStats() {
  pruneExpired();

  return {
    sessions: sessions.size,
    maxSessions: MAX_SESSIONS,
    maxMessagesPerSession: MAX_MESSAGES_PER_SESSION,
    ttlMinutes: SESSION_TTL_MS / 60_000,
  };
}

const sweeper = setInterval(pruneExpired, 5 * 60 * 1000);
sweeper.unref?.();
