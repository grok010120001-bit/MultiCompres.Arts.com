@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Pasang dari https://nodejs.org ^(versi 18 atau lebih baru^), lalu jalankan lagi.
  pause
  exit /b 1
)
where cloudflared >nul 2>nul
if not errorlevel 1 set TUNNEL=1
node server.mjs
pause
