@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer before starting OpenWDT-X.
  pause
  exit /b 1
)
node apps/server/server.mjs
if errorlevel 1 pause
