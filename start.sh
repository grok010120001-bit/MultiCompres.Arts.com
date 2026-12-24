#!/bin/sh
# Menjalankan Server Upload Link (Linux, macOS, Termux/Android).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js belum terpasang."
  echo "  Termux (Android): pkg install nodejs"
  echo "  Linux/macOS     : https://nodejs.org (versi 18 atau lebih baru)"
  exit 1
fi
# Link HTTPS gratis otomatis bila cloudflared terpasang
if command -v cloudflared >/dev/null 2>&1; then export TUNNEL=1; fi
exec node server.mjs
