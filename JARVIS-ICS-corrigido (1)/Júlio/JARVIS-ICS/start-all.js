const { spawn, execSync } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');

const root = __dirname;
const backendDir = path.join(root, 'backend');

console.log('╔═══════════════════════════════════════════════════╗');
console.log('║   JARVIS AI — Instituto Café Solidário            ║');
console.log('║   Iniciando sistema...                            ║');
console.log('╚═══════════════════════════════════════════════════╝');

function log(prefix, data) {
  const msg = String(data).trim();
  if (msg) console.log(`[${prefix}] ${msg}`);
}

// ---------- Verifica se uma porta está em uso ----------
function portInUse(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.on('error', () => resolve(true));
    s.listen(port, '::', () => {
      s.close(() => resolve(false));
    });
  });
}

// ---------- 1. Backend ----------
(async () => {
  const backendPortInUse = await portInUse(3001);

  if (!backendPortInUse) {
    console.log('[BACKEND] Iniciando backend na porta 3001...');
    const backend = spawn('node', ['src/server.js'], {
      cwd: backendDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    backend.stdout.on('data', (data) => log('BACKEND', data));
    backend.stderr.on('data', (data) => log('BACKEND', data));

    backend.on('error', (err) => {
      console.error('[ERRO] Falha ao iniciar o backend:', err.message);
    });

    backend.on('close', (code) => {
      if (code !== 0) {
        console.error(`[BACKEND] Encerrado com código ${code}`);
      }
    });
  } else {
    console.log('[BACKEND] Já está rodando na porta 3001.');
  }

  // ---------- 2. Aguarda o backend ficar disponível ----------
  console.log('[SISTEMA] Aguardando o backend ficar disponível...');
  let backendReady = false;
  for (let i = 0; i < 30; i++) {
    try {
      const response = await fetch('http://localhost:3001/api/health');
      if (response.ok) {
        const data = await response.json();
        if (data.aiConfigured) {
          console.log('[BACKEND] Pronto e IA configurada.');
          backendReady = true;
          break;
        } else {
          console.log('[AVISO] Backend online, mas IA não configurada (GROQ_API_KEY ausente no backend/.env).');
          backendReady = true;
          break;
        }
      }
    } catch {
      // ainda não respondeu
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  if (!backendReady) {
    console.log('[AVISO] Backend não respondeu. Verifique se ele está rodando.');
  }

  // ---------- 3. Frontend ----------
  console.log('[FRONTEND] Iniciando servidor na porta 5500...');
  try {
    const frontend = spawn('npx', ['http-server', '-p', '5500', '-o'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
      shell: true,
    });

    frontend.stdout.on('data', (data) => log('FRONTEND', data));
    frontend.stderr.on('data', (data) => log('FRONTEND', data));

    frontend.on('error', (err) => {
      console.error('[ERRO] Falha ao iniciar o frontend:', err.message);
    });

    frontend.on('close', (code) => {
      if (code !== 0) {
        console.error(`[FRONTEND] Encerrado com código ${code}`);
      }
    });
  } catch (err) {
    console.error('[ERRO] Não foi possível iniciar o frontend:', err.message);
  }

  console.log('');
  console.log('══════════════════════════════════════════════════════════');
  console.log('  Site:     http://localhost:5500');
  console.log('  Backend:  http://localhost:3001');
  console.log('  Health:   http://localhost:3001/api/health');
  console.log('══════════════════════════════════════════════════════════');
  console.log('');
  console.log('  Pressione Ctrl+C para encerrar.');
  console.log('');
})();
