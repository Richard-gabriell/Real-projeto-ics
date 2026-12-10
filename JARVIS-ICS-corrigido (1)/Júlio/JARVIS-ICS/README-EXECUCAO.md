# JARVIS AI — Instituto Café Solidário

## Requisitos
- Node.js 18.17 ou superior.
- Uma chave de API da Groq.

## Configurar o backend
1. Abra um terminal na pasta `backend/`.
2. Execute `npm install`.
3. Copie `.env.example` para `.env`.
4. Preencha `GROQ_API_KEY` com uma chave nova obtida na Groq.
5. Gere um segredo de sessão com:
   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
6. Coloque o resultado em `SESSION_SECRET` no arquivo `.env`.
7. Ajuste `CORS_ORIGIN` para a origem/porta em que o frontend será executado.
8. Execute `npm start`.
9. Verifique `http://localhost:3001/api/health`.

> Não reutilize nenhuma chave que já tenha sido publicada em arquivos, commits ou conversas. Revogue credenciais expostas e gere uma nova.

## Configurar o frontend
Sirva a pasta `JARVIS-ICS/` usando Live Server ou outro servidor HTTP local. O frontend servido em `localhost` ou `127.0.0.1` utiliza automaticamente o backend na porta `3001`.

Em produção, defina `window.JARVIS_API_BASE` antes dos módulos do JARVIS quando a API estiver em outro domínio, por exemplo:

```html
<script>
  window.JARVIS_API_BASE = 'https://api.seudominio.com';
</script>
```

O domínio do frontend também precisa estar listado em `CORS_ORIGIN` no backend.

## Variáveis de ambiente
- `GROQ_API_KEY`: chave da API Groq (obrigatória em produção).
- `OPENAI_BASE_URL`: endpoint OpenAI-compatible; padrão `https://api.groq.com/openai/v1`.
- `OPENAI_MODEL`: modelo usado; padrão `qwen/qwen3.8-27b`.
- `PORT`: porta HTTP; padrão `3001`.
- `CORS_ORIGIN`: origens permitidas separadas por vírgula. Obrigatória em produção.
- `SESSION_SECRET`: segredo usado para assinar tokens de sessão. Obrigatório em produção.
- `TRUST_PROXY`: quantidade exata de proxies confiáveis (padrão `0`). Configure apenas quando a hospedagem usar proxy reverso.
- `SESSION_TTL_MS`: tempo de vida de uma sessão em milissegundos (padrão quatro horas).
- `SESSION_MAX_SESSIONS`: limite de sessões em memória (padrão `3000`).
- `NODE_ENV`: use `production` na hospedagem.

## Testes
Na pasta `backend/`, execute:

```bash
npm test
```

Os testes usam um servidor de IA simulado. Não consomem créditos da Groq e não precisam de uma chave real.

## Segurança e limites
- Nunca publique `.env` ou credenciais.
- O exemplo `.env.example` contém somente marcadores, não chaves reais.
- As sessões são temporárias e armazenadas em memória. Elas desaparecem ao reiniciar o processo e não são compartilhadas entre várias instâncias do backend.
- Os tokens de sessão são assinados pelo backend e não podem ser escolhidos livremente pelo navegador.
- O rate limit é aplicado antes do parser JSON nas rotas de chat.
- Em produção, configure HTTPS, `CORS_ORIGIN`, `SESSION_SECRET` e `TRUST_PROXY` conforme a infraestrutura real.

## Voz
O seletor oferece até cinco vozes `pt-*` fornecidas pelo navegador/SO. A lista pode variar por dispositivo. O reconhecimento por Web Speech API depende do suporte e das permissões do navegador.
