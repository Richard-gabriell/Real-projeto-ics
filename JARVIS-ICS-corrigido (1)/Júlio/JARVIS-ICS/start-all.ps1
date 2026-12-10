# JARVIS AI — Instituto Café Solidário
# Inicia backend + frontend com um único comando

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$backendDir = Join-Path $root "backend"

Write-Host "╔═══════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   JARVIS AI — Instituto Café Solidário            ║" -ForegroundColor Cyan
Write-Host "║   Iniciando backend + frontend...                 ║" -ForegroundColor Cyan
Write-Host "╚═══════════════════════════════════════════════════╝" -ForegroundColor Cyan

# Inicia o backend em segundo plano
$backend = Start-Process -FilePath "node" -ArgumentList "src/server.js" -WorkingDirectory $backendDir -PassThru -NoNewWindow -RedirectStandardOutput "$env:TEMP\jarvis-backend.log" -RedirectStandardError "$env:TEMP\jarvis-backend-error.log"

Start-Sleep -Seconds 2

# Inicia o frontend
Write-Host ""
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "  Backend : http://localhost:3001" -ForegroundColor Green
Write-Host "  Frontend: http://localhost:5500" -ForegroundColor Green
Write-Host "  Health  : http://localhost:3001/api/health" -ForegroundColor Green
Write-Host "══════════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Pressione Ctrl+C para encerrar ambos." -ForegroundColor Yellow
Write-Host ""

# Inicia o frontend (bloqueia o terminal)
& npx http-server -p 5500 -o -WorkingDirectory $root

# Quando o frontend for encerrado, mata o backend
Write-Host "`n[SISTEMA] Encerrando backend..." -ForegroundColor Yellow
Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
