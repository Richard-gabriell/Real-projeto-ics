/**
 * Integração com a Groq (API compatível com OpenAI Chat Completions).
 *
 * Responsabilidades:
 * - ler a configuração do .env;
 * - enviar system prompt + histórico + pergunta;
 * - tratar timeout, falhas de rede, limite de requisições e respostas inválidas;
 * - nunca expor a chave da API.
 */

const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b';
const DEFAULT_TIMEOUT_MS = 30_000;

export class GroqServiceError extends Error {
  constructor(message, { status = 502, code = 'ai_error', retryAfter = null } = {}) {
    super(message);
    this.name = 'GroqServiceError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function readConfig() {
  const apiKey = String(process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || '').trim();
  const baseUrl = String(process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const model = String(process.env.OPENAI_MODEL || DEFAULT_MODEL).trim();

  return { apiKey, baseUrl, model };
}

export function getPublicConfig() {
  const { baseUrl, model, apiKey } = readConfig();

  return {
    baseUrl,
    model,
    keyConfigured: Boolean(apiKey),
  };
}

export function isConfigured() {
  return Boolean(readConfig().apiKey);
}

function normalizeReply(value) {
  if (typeof value !== 'string') return '';

  return value
    .replace(/<\/?think>/gi, '')
    .replace(/\*\*(.+?)\*\*/gs, '$1')
    .replace(/__(.+?)__/gs, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[*-]\s+/gm, '• ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mapHttpError(status, retryAfterHeader) {
  const retryAfter = Number(retryAfterHeader) || null;

  if (status === 401 || status === 403) {
    return new GroqServiceError(
      'A chave da API da Groq foi recusada. Verifique a configuração do servidor.',
      { status: 502, code: 'invalid_api_key' },
    );
  }

  if (status === 429) {
    return new GroqServiceError(
      'O limite de requisições da Groq foi atingido. Aguarde alguns segundos e tente novamente.',
      { status: 429, code: 'rate_limited', retryAfter },
    );
  }

  if (status === 400 || status === 422) {
    return new GroqServiceError(
      'A IA recusou a requisição. Tente reformular a pergunta.',
      { status: 400, code: 'bad_request' },
    );
  }

  if (status === 404) {
    return new GroqServiceError(
      'O modelo de IA configurado não foi encontrado na Groq. Verifique a variável OPENAI_MODEL.',
      { status: 502, code: 'model_not_found' },
    );
  }

  return new GroqServiceError(
    'O serviço de IA está indisponível no momento. Tente novamente em instantes.',
    { status: 502, code: 'upstream_error' },
  );
}

export async function createChatCompletion({
  messages,
  temperature = 0.35,
  maxTokens = 700,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const { apiKey, baseUrl, model } = readConfig();

  if (!apiKey) {
    throw new GroqServiceError(
      'O JARVIS ainda não está conectado: a chave da API da Groq não foi configurada no servidor.',
      { status: 503, code: 'missing_api_key' },
    );
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new GroqServiceError('Nenhuma mensagem foi enviada para a IA.', {
      status: 400,
      code: 'empty_messages',
    });
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    const rawBody = await response.text();

    if (!response.ok) {
      try {
        const detail = JSON.parse(rawBody)?.error?.message;
        if (detail) console.warn(`[groq] status ${response.status}: ${String(detail).slice(0, 200)}`);
      } catch {
        /* corpo de erro não é JSON: ignora */
      }

      throw mapHttpError(response.status, response.headers.get('retry-after'));
    }

    let data;
    try {
      data = JSON.parse(rawBody);
    } catch {
      throw new GroqServiceError('A IA retornou uma resposta inválida. Tente novamente.', {
        status: 502,
        code: 'invalid_response',
      });
    }

    const content = normalizeReply(data?.choices?.[0]?.message?.content);

    if (!content) {
      throw new GroqServiceError('A IA não retornou uma resposta. Tente reformular a pergunta.', {
        status: 502,
        code: 'empty_response',
      });
    }

    return {
      content,
      model: data?.model || model,
      usage: data?.usage ?? null,
    };
  } catch (error) {
    if (error instanceof GroqServiceError) throw error;

    if (timedOut || error?.name === 'AbortError') {
      throw new GroqServiceError(
        'A resposta da IA demorou mais que o esperado. Tente novamente em instantes.',
        { status: 504, code: 'timeout' },
      );
    }

    console.error('[groq] falha de rede:', error?.message || error);

    throw new GroqServiceError(
      'Não consegui falar com o serviço de IA da Groq. Verifique a conexão do servidor e tente novamente.',
      { status: 502, code: 'network_error' },
    );
  } finally {
    clearTimeout(timer);
  }
}
