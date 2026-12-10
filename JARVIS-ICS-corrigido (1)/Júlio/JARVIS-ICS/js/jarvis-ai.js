/**
 * Ponte entre o chat e o backend do JARVIS AI.
 *
 * - Resolve a URL da API para mesma origem ou backend local na porta 3001.
 * - Armazena apenas o token de sessão assinado que o backend emitir.
 * - Traduz falhas em mensagens amigáveis, sem expor detalhes internos.
 */

const SESSION_KEY = 'jarvis.sessionId';
const SESSION_PATTERN = /^s_[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/;
const DEFAULT_TIMEOUT_MS = 45_000;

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

const ERROR_MESSAGES = {
  network: 'Não consegui falar com o servidor do JARVIS. Verifique se o backend está rodando (npm start em backend/).',
  timeout: 'O JARVIS demorou demais para responder. Tente novamente em instantes.',
  rate_limited: 'Muitas perguntas em pouco tempo. Aguarde alguns segundos e tente novamente.',
  missing_api_key: 'O servidor do JARVIS está sem a chave da API configurada. Avise o responsável pelo projeto.',
  invalid_api_key: 'A chave da API da Groq foi recusada. Verifique a configuração do servidor.',
  upstream_forbidden: 'O acesso ao serviço de IA foi recusado. Verifique a configuração da conta Groq.',
  model_not_found: 'O modelo de IA configurado não foi encontrado. Verifique a variável OPENAI_MODEL.',
  upstream_unavailable: 'O serviço de IA está temporariamente indisponível. Tente novamente em instantes.',
  upstream_error: 'O serviço de IA está indisponível no momento. Tente novamente em instantes.',
  invalid_response: 'A IA retornou uma resposta inválida. Tente reformular a pergunta.',
  empty_response: 'A IA não retornou uma resposta. Tente reformular a pergunta.',
  message_too_long: 'Sua mensagem é muito longa. Resuma um pouco e tente novamente.',
  invalid_json: 'Não consegui enviar sua mensagem. Tente novamente.',
  payload_too_large: 'Sua mensagem é muito longa. Resuma um pouco e tente novamente.',
};

let memorySessionId = null;

function readStoredSession() {
  try {
    const stored = window.sessionStorage.getItem(SESSION_KEY);
    if (stored && SESSION_PATTERN.test(stored)) return stored;
  } catch {
    // sessionStorage indisponível: usa a variável em memória.
  }

  return null;
}

function storeSession(sessionId) {
  if (typeof sessionId !== 'string' || !SESSION_PATTERN.test(sessionId)) return;

  memorySessionId = sessionId;

  try {
    window.sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch {
    // O armazenamento em memória continua disponível nesta aba.
  }
}

export function getSessionId() {
  const stored = readStoredSession();
  if (stored) return stored;
  return memorySessionId && SESSION_PATTERN.test(memorySessionId) ? memorySessionId : null;
}

export function resetSession() {
  memorySessionId = null;

  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // sessionStorage pode estar bloqueado pelo navegador.
  }

  return null;
}

function resolveApiBase() {
  if (typeof window.JARVIS_API_BASE === 'string') {
    return window.JARVIS_API_BASE.trim().replace(/\/+$/, '');
  }

  const { protocol, hostname, port } = window.location;

  if (protocol === 'file:') return 'http://localhost:3001';

  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    if (port === '3001') return '';
    return `${protocol === 'https:' ? 'https' : 'http'}://${hostname}:3001`;
  }

  // Em produção, configure window.JARVIS_API_BASE antes de carregar este módulo
  // quando o frontend e o backend estiverem em domínios diferentes.
  return '';
}

const API_BASE = resolveApiBase();

const normalize = (value) => String(value ?? '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export function detectLocalNavigation(message) {
  const text = normalize(message);
  if (!text) return null;

  const isCommand = NAV_PATTERNS.some((pattern) => pattern.test(text));
  if (!isCommand) return null;

  const match = ROUTE_HINTS.find((route) => route.words.some((word) => text.includes(word)));
  return match ? match.route : null;
}

function errorResult(code) {
  return {
    text: ERROR_MESSAGES[code] || 'Não consegui responder agora. Tente novamente em instantes.',
    error: true,
  };
}

/** Cria o respondedor usado pelo chat. Devolve { text, navigate?, error? }. */
export function createAiResponder({ timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return async function respond(message) {
    const navigation = detectLocalNavigation(message);

    if (navigation && ROUTE_LABELS[navigation]) {
      return {
        text: `Abrindo a página de ${ROUTE_LABELS[navigation]}.`,
        navigate: navigation,
      };
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const sessionId = getSessionId();
    const body = { message };
    if (sessionId) body.sessionId = sessionId;

    let response;

    try {
      response = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') return errorResult('timeout');
      console.error('[jarvis-ai] falha de rede:', error);
      if (error?.type === 'failed-to-fetch' || error?.message?.includes('failed to fetch')) {
        return {
          text: 'Não consegui conectar ao servidor do JARVIS. Verifique se o backend está rodando em http://localhost:3001.',
          error: true,
        };
      }
      return errorResult('network');
    } finally {
      window.clearTimeout(timer);
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      return errorResult(payload?.error?.code || 'upstream_error');
    }

    const reply = typeof payload?.reply === 'string' ? payload.reply.trim() : '';
    if (!reply) return errorResult('empty_response');

    if (typeof payload.sessionId === 'string' && SESSION_PATTERN.test(payload.sessionId)) {
      storeSession(payload.sessionId);
    }

    return {
      text: reply,
      navigate: ROUTE_LABELS[payload.navigate] ? payload.navigate : null,
      sessionId: payload.sessionId,
    };
  };
}

/** Consulta o backend ao abrir o site. */
export async function checkAiHealth(timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE}/api/health`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) return { online: false, status: response.status };

    const data = await response.json();
    return {
      online: true,
      aiConfigured: Boolean(data.aiConfigured),
      model: data.model || null,
    };
  } catch (error) {
    console.error('[jarvis-ai] falha ao verificar saúde do servidor:', error);
    if (error?.type === 'failed-to-fetch' || error?.message?.includes('failed to fetch')) {
      return { online: false, error: 'connection_refused' };
    }
    return { online: false, error: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

/** Encerra a sessão anterior no servidor e remove o token desta aba. */
export function startNewConversation() {
  const previous = getSessionId();

  if (previous) {
    fetch(`${API_BASE}/api/chat/reset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ sessionId: previous }),
      keepalive: true,
    }).catch(() => {
      // A sessão local ainda é removida mesmo quando o backend está offline.
    });
  }

  return resetSession();
}
