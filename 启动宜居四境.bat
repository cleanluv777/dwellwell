@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS and retry.
  pause
  exit /b 1
)
node scripts\serve.mjs --open
