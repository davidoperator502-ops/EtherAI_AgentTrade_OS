#!/bin/bash

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "🚀 INICIANDO ETHERAI OMNI-BROADCAST..."

echo "[1/4] Verificando servicios..."
if curl -s http://localhost:3001 > /dev/null 2>&1; then
  echo "  ✓ Backend ya corriendo en puerto 3001"
  BACKEND_RUNNING=true
else
  echo "  ⚡ Iniciando backend..."
  cd backend
  node --env-file=.env.local server.js > /tmp/etherai-backend.log 2>&1 &
  BACKEND_PID=$!
  cd ..
  echo "  ✓ Backend iniciado (PID: $BACKEND_PID)"
fi

if curl -s http://localhost:8080 > /dev/null 2>&1; then
  echo "  ✓ Frontend ya corriendo en puerto 8080"
else
  echo "  ⚡ Iniciando frontend..."
  cd frontend
  npm run dev > /tmp/etherai-frontend.log 2>&1 &
  FRONTEND_PID=$!
  cd ..
  echo "  ✓ Frontend iniciado (PID: $FRONTEND_PID)"
  sleep 5
fi

echo "[2/4] Verificando stream-hud..."
if curl -s http://localhost:8080/stream-hud > /dev/null 2>&1; then
  echo "  ✓ Stream HUD disponible"
else
  echo "  ✗ Error: Stream HUD no disponible"
  exit 1
fi

echo "[3/4] Detectando navegador..."
BROWSER=""
if command -v chromium &> /dev/null; then
  BROWSER="chromium"
elif command -v chromium-browser &> /dev/null; then
  BROWSER="chromium-browser"
elif command -v google-chrome &> /dev/null; then
  BROWSER="google-chrome"
elif command -v brave-browser &> /dev/null; then
  BROWSER="brave-browser"
else
  echo "  ✗ ERROR: Ningún navegador compatible encontrado"
  echo "  Instala: chromium, google-chrome o brave-browser"
  exit 1
fi
echo "  ✓ Navegador detectado: $BROWSER"

echo "[4/4] Lanzando modo KIOSCO..."
$BROWSER --kiosk --incognito --start-fullscreen "http://localhost:8080/stream-hud" &

echo ""
echo "✅ OMNI-BROADCAST ACTIVO"
echo "========================"
echo "📡 Stream HUD: http://localhost:8080/stream-hud"
echo "🔧 Backend API: http://localhost:3001"
echo "📺 Modo: PANTALLA COMPLETA (KIOSCO)"
echo ""
echo "Presiona Ctrl+C para cerrar el navegador"
wait
