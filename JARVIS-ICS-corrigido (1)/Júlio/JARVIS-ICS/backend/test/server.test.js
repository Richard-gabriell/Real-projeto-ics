import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

async function getFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function readRequestBody(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

async function waitForHealth(url, child, getLogs) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Backend encerrou durante a inicialização.\n${getLogs()}`);
    }

    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) return response.json();
    } catch {
      // Backend ainda iniciando.
    }

    await delay(100);
  }

  throw new Error(`Backend não iniciou a tempo.\n${getLogs()}`);
}

test('backend JARVIS: sessão assinada, CORS, validação, concorrência e reset', async (t) => {
  const providerPort = await getFreePort();
  const backendPort = await getFreePort();
  const providerRequests = [];
  let providerDisconnected = false;

  const provider = http.createServer(async (request, response) => {
    try {
      const body = await readRequestBody(request);
      providerRequests.push(body);
      const lastUserMessage = [...(body.messages || [])]
        .reverse()
        .find((item) => item.role === 'user')?.content || '';

      if (lastUserMessage === 'resposta lenta') {
        await delay(700);
      } else if (lastUserMessage === 'desconectar') {
        response.once('close', () => {
          if (!response.writableEnded) providerDisconnected = true;
        });
        await delay(2500);
      } else if (lastUserMessage === 'primeiro paralelo') {
        await delay(120);
      } else if (lastUserMessage === 'segundo paralelo') {
        await delay(5);
      }

      if (response.destroyed) return;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        choices: [{ message: { content: `Resposta simulada: ${lastUserMessage}` } }],
      }));
    } catch {
      if (!response.destroyed) {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end('{}');
      }
    }
  });

  await new Promise((resolve, reject) => {
    provider.once('error', reject);
    provider.listen(providerPort, '127.0.0.1', resolve);
  });

  let childLogs = '';
  const backend = spawn(process.execPath, ['src/server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(backendPort),
      GROQ_API_KEY: 'test-key-not-real',
      OPENAI_BASE_URL: `http://127.0.0.1:${providerPort}/v1`,
      OPENAI_MODEL: 'test-model',
      CORS_ORIGIN: '',
      SESSION_SECRET: 'test-secret-session-key-0123456789-abcdefghijklmnopqrstuvwxyz',
      TRUST_PROXY: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  backend.stdout.setEncoding('utf8').on('data', (chunk) => { childLogs += chunk; });
  backend.stderr.setEncoding('utf8').on('data', (chunk) => { childLogs += chunk; });

  const api = `http://127.0.0.1:${backendPort}`;

  t.after(async () => {
    backend.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => backend.once('exit', resolve)),
      delay(2000),
    ]);
    if (backend.exitCode === null) backend.kill('SIGKILL');
    await new Promise((resolve) => provider.close(resolve));
  });

  const healthData = await waitForHealth(api, backend, () => childLogs);
  assert.equal(healthData.online, true);
  assert.equal(healthData.aiConfigured, true);
  assert.equal(healthData.model, 'test-model');

  const deniedOrigin = await fetch(`${api}/api/health`, {
    headers: { Origin: 'https://origem-nao-autorizada.example' },
  });
  assert.equal(deniedOrigin.status, 403);
  assert.equal(deniedOrigin.headers.get('access-control-allow-origin'), null);

  const allowedLocalOrigin = await fetch(`${api}/api/health`, {
    headers: { Origin: 'http://localhost:5500' },
  });
  assert.equal(allowedLocalOrigin.status, 200);
  assert.equal(allowedLocalOrigin.headers.get('access-control-allow-origin'), 'http://localhost:5500');

  const malformedJson = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{json inválido',
  });
  assert.equal(malformedJson.status, 400);
  assert.equal((await malformedJson.json()).error.code, 'invalid_json');

  const oversizedBody = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'x'.repeat(25_000) }),
  });
  assert.equal(oversizedBody.status, 413);
  assert.equal((await oversizedBody.json()).error.code, 'payload_too_large');

  const oversizedMessage = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'x'.repeat(1201) }),
  });
  assert.equal(oversizedMessage.status, 413);
  assert.equal((await oversizedMessage.json()).error.code, 'message_too_long');

  const initialResponse = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'iniciar sessão', sessionId: 'sessao_falsificada' }),
  });
  assert.equal(initialResponse.status, 200);
  const initialPayload = await initialResponse.json();
  assert.match(initialPayload.sessionId, /^s_[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(initialPayload.reply, 'Resposta simulada: iniciar sessão');

  const sessionId = initialPayload.sessionId;
  const concurrentResponses = await Promise.all([
    fetch(`${api}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'primeiro paralelo', sessionId }),
    }),
    fetch(`${api}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'segundo paralelo', sessionId }),
    }),
  ]);
  assert.deepEqual(concurrentResponses.map((response) => response.status), [200, 200]);
  await Promise.all(concurrentResponses.map((response) => response.json()));

  const thirdResponse = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'terceira mensagem', sessionId }),
  });
  assert.equal(thirdResponse.status, 200);
  await thirdResponse.json();

  const thirdProviderCall = providerRequests.at(-1);
  const historyText = thirdProviderCall.messages.map((item) => `${item.role}:${item.content}`).join('\n');
  assert.match(historyText, /user:primeiro paralelo/);
  assert.match(historyText, /assistant:Resposta simulada: primeiro paralelo/);
  assert.match(historyText, /user:segundo paralelo/);
  assert.match(historyText, /assistant:Resposta simulada: segundo paralelo/);
  assert.match(historyText, /user:terceira mensagem/);

  const resetResponse = await fetch(`${api}/api/chat/reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  assert.equal(resetResponse.status, 204);

  const afterResetResponse = await fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'depois do reset', sessionId }),
  });
  assert.equal(afterResetResponse.status, 200);
  const afterResetPayload = await afterResetResponse.json();
  assert.notEqual(afterResetPayload.sessionId, sessionId);
  const afterResetCall = providerRequests.at(-1);
  assert.equal(afterResetCall.messages.filter((item) => item.role === 'user').length, 1);
  assert.equal(afterResetCall.messages.at(-1).content, 'depois do reset');

  const inFlightRequest = fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'resposta lenta', sessionId: afterResetPayload.sessionId }),
  });
  await delay(100);
  const concurrentReset = fetch(`${api}/api/chat/reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: afterResetPayload.sessionId }),
  });
  await delay(50);
  const requestAfterConcurrentReset = fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'depois do reset concorrente', sessionId: afterResetPayload.sessionId }),
  });

  const [inFlightResponse, resetDuringFlightResponse, afterConcurrentResetResponse] = await Promise.all([
    inFlightRequest,
    concurrentReset,
    requestAfterConcurrentReset,
  ]);
  assert.equal(inFlightResponse.status, 200);
  await inFlightResponse.json();
  assert.equal(resetDuringFlightResponse.status, 204);
  assert.equal(afterConcurrentResetResponse.status, 200);
  const afterConcurrentResetPayload = await afterConcurrentResetResponse.json();
  assert.notEqual(afterConcurrentResetPayload.sessionId, afterResetPayload.sessionId);
  const raceProviderCall = providerRequests.at(-1);
  assert.equal(raceProviderCall.messages.filter((item) => item.role === 'user').length, 1);
  assert.equal(raceProviderCall.messages.at(-1).content, 'depois do reset concorrente');

  const abortController = new AbortController();
  const slowRequest = fetch(`${api}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'desconectar', sessionId: afterResetPayload.sessionId }),
    signal: abortController.signal,
  });
  await delay(150);
  abortController.abort();
  await assert.rejects(slowRequest, { name: 'AbortError' });
  await delay(200);
  assert.equal(providerDisconnected, true, 'o backend deve cancelar a chamada upstream quando o cliente desconectar');
});
