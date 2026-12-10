/**
 * Teste de fumaça do JARVIS AI.
 *
 * Uso: com o backend rodando, execute `npm run test:smoke`.
 */

const BASE_URL = process.env.JARVIS_TEST_URL || `http://localhost:${process.env.PORT || 3000}`;

const QUESTIONS = [
  'O que significa ICS?',
  'Quantas crianças a instituição atende?',
  'Quais atividades são oferecidas?',
  'As atividades são gratuitas?',
  'Qual é a idade para participar?',
  'Como faço para realizar minha matrícula?',
  'Qual documento preciso levar?',
  'Qual é o telefone da instituição?',
  'Onde fica o ICS?',
  'Qual é o horário de funcionamento?',
  'O que é programação?',
  'Você pode me explicar como funciona o site?',
];

async function post(path, body) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);

  return {
    status: response.status,
    payload,
    retryAfter: Number(response.headers.get('retry-after')) || 0,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(question, sessionId) {
  let lastError = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { status, payload, retryAfter } = await post('/api/chat', { message: question, sessionId });

    if (status === 200) return payload;

    lastError = new Error(`HTTP ${status}: ${payload?.error?.message || 'erro desconhecido'}`);

    if (status !== 429) break;

    const waitMs = Math.min(60, retryAfter || 20) * 1000;
    console.log(`   (limite atingido; aguardando ${Math.round(waitMs / 1000)}s...)`);
    await sleep(waitMs);
  }

  throw lastError;
}

function print(question, answer) {
  console.log(`\nP: ${question}`);
  console.log(`R: ${answer}`);
}

async function main() {
  console.log(`JARVIS AI · teste em ${BASE_URL}\n`);

  const health = await fetch(`${BASE_URL}/api/health`)
    .then((response) => response.json())
    .catch(() => null);

  if (!health || health.status !== 'ok') {
    console.error('Servidor indisponível. Inicie o backend com "npm start".');
    process.exit(1);
  }

  console.log(`Servidor ok · modelo ${health.model} · chave ${health.aiConfigured ? 'configurada' : 'AUSENTE'}`);

  if (!health.aiConfigured) {
    console.error('Configure a chave da Groq no .env antes de testar.');
    process.exit(1);
  }

  const sessionId = `s_smoke${Date.now().toString(36)}`;
  let failures = 0;

  for (const [index, question] of QUESTIONS.entries()) {
    try {
      // Sessão isolada por pergunta para não estourar o limite de tokens por minuto.
      const data = await ask(question, `${sessionId}q${index}`);
      print(question, data.reply);
    } catch (error) {
      failures += 1;
      console.error(`\nP: ${question}\nERRO: ${error.message}`);
    }
  }

  try {
    console.log('\n--- Teste de contexto ---');
    const first = await ask('Quais atividades existem no ICS?', sessionId);
    print('Quais atividades existem no ICS?', first.reply);

    const second = await ask('Quais delas são gratuitas?', sessionId);
    print('Quais delas são gratuitas?', second.reply);
  } catch (error) {
    failures += 1;
    console.error(`ERRO no teste de contexto: ${error.message}`);
  }

  try {
    console.log('\n--- Teste de navegação ---');
    const navigation = await ask('Me leve para a página de projetos.', sessionId);
    print('Me leve para a página de projetos.', `${navigation.reply} (navigate: ${navigation.navigate})`);
  } catch (error) {
    failures += 1;
    console.error(`ERRO no teste de navegação: ${error.message}`);
  }

  console.log(`\nConcluído com ${failures} falha(s).`);
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('Falha inesperada:', error);
  process.exit(1);
});
