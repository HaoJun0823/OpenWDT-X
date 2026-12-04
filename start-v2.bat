@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required.
  pause
  exit /b 1
)
echo OpenWDT-X V2 Strategic Command / VERA20K bridge
echo Open http://127.0.0.1:4790 in your browser after startup.
npm run start:v2
pause
