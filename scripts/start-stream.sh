#!/bin/bash
set -e
echo "🛑 Limpiando procesos anteriores..."
pkill -f "bun run server.js" || true
pkill -f "vite" || true

echo "⚙️ Configurando entorno..."
export STREAM_MODE=true

echo "🚀 Levantando Ghost Node (Backend)..."
bun run server.js > /tmp/etherai-server.log 2>&1 &

echo "🚀 Levantando EtherAI UI (Frontend)..."
bun run dev > /tmp/etherai-frontend.log 2>&1 &

echo "======================================================="
echo "✅ ETHER AI STREAM NODE ACTIVO Y OPERATIVO"
echo "📡 La transmisión está lista en: http://localhost:8080/stream-hud"
echo "🎥 Abre OBS Studio, añade la Fuente de Navegador y GO LIVE."
echo "======================================================="
wait
