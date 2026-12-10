# JARVIS AI — Backend

Backend do assistente virtual do **Instituto Café Solidário (ICS)**.
Stack: Node.js, Express, dotenv, cors e Groq (API compatível com OpenAI Chat Completions).

## 1. Requisitos

- Node.js 18.17 ou superior (testado com Node 24).
- Chave da API da Groq.

## 2. Instalação

```bash
cd backend
npm install
```

## 3. Configuração do `.env`

O arquivo `.env` fica na **raiz do projeto** (um nível acima de `backend/`):

```env
GROQ_API_KEY=sua_chave_aqui
OPENAI_BASE_URL=https://api.groq.com/openai/v1
OPENAI_MODEL=qwen/qwen3.8-27b
PORT=3000
```

Observações:

- O backend aceita `GROQ_API_KEY` **ou** `OPENAI_API_KEY`.
- O `.env` já está no `.gitignore`. Nunca comite a chave.
- Se a chave for exposta, revogue e gere outra no painel da Groq.

## 4. Executar

```bash
npm start      # produção/local
npm run dev    # com --watch (reinicia ao salvar)
```

Depois abra **http://localhost:3000** — o backend já serve o frontend da pasta `Júlio`.

Também é possível abrir o frontend pelo Live Server (porta 5500): o CORS padrão já libera essas origens.

## 5. Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | Status do servidor, modelo e se a chave está configurada (nunca devolve a chave). |
| POST | `/api/chat` | `{ "message": "...", "sessionId": "opcional" }` → `{ reply, sessionId, navigate, model }` |
| POST | `/api/chat/reset` | `{ "sessionId": "..." }` → apaga o histórico daquela sessão. |

## 6. Teste rápido

Com o servidor rodando:

```bash
npm run test:smoke
```

O script envia as perguntas institucionais obrigatórias, um teste de contexto (duas mensagens na mesma sessão) e um teste de navegação.

## 7. Segurança implementada

- Chave somente no backend (`.env`), nunca no navegador.
- Rate limiting: 20 mensagens por minuto por IP em `/api/chat` (ajustável por `CHAT_RATE_LIMIT_MAX` e `CHAT_RATE_LIMIT_WINDOW_MS`).
- Validação de mensagem (tipo, vazio e limite de 1000 caracteres).
- Histórico com limite de 12 mensagens por sessão e expiração em 30 minutos.
- CORS restrito a origens conhecidas.
- Erros amigáveis, sem stack trace nem credenciais na resposta.
- Prompt de sistema com regras rígidas contra invenção e prompt injection.

> Observação sobre a Groq: o plano gratuito do modelo `qwen/qwen3.8-27b` tem limite de **7000 tokens de entrada por minuto**. O prompt do JARVIS usa cerca de 900 tokens por requisição. Em testes automatizados, o script de fumaça aguarda e tenta novamente ao receber `429`; em uso normal, o visitante dificilmente atinge o limite. Para mais volume, use um plano maior ou outro modelo.

## 8. Estrutura

```
backend/
  server.js
  routes/chat.js
  services/groqService.js
  services/conversationStore.js
  middleware/rateLimit.js
  config/systemPrompt.js
  data/icsKnowledge.js
  scripts/smoke-test.mjs
```
