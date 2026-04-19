#!/bin/bash
# Lo-Fi Stream HUD 10.0 - Start Script

echo "=========================================="
echo "🚀 ETHERAI GHOST NODE 10.0 - STREAM HUD"
echo "=========================================="

# Terminal 1: Backend WebSocket Server
echo ""
echo "[1/2] Iniciando Ghost Node Server (WebSocket :3002)..."
echo "      STREAM_MODE=true bun run server.js"
bun run server.js &

sleep 2

# Terminal 2: Vite Dev Server  
echo ""
echo "[2/2] Iniciando Frontend Dev Server (:8080)..."
echo "      bun run dev"
echo ""
echo "=========================================="
echo "📺 STREAMS DISPONIBLES:"
echo "   http://localhost:8080/stream-hud"
echo ""
echo "⏹️  Presiona Ctrl+C para detener"
echo "=========================================="

bun run dev
