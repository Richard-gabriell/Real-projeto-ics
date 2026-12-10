@echo off
cd /d "%~dp0"

echo ============================================
echo   JARVIS AI - Instituto Café Solidário
echo   Iniciando backend + frontend...
echo ============================================

start "backend" cmd /c "cd backend && npm start"

timeout /t 2 >nul

echo.
echo ============================================
echo   Backend : http://localhost:3001
echo   Frontend: http://localhost:5500
echo   Health  : http://localhost:3001/api/health
echo ============================================
echo.
echo   Pressione Ctrl+C para encerrar.
echo.

npx http-server -p 5500 -o
