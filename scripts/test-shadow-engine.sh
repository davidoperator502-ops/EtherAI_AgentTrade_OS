#!/bin/bash

echo "=========================================="
echo "  🧪 SHADOW ENGINE TEST - SCRIPT"
echo "=========================================="
echo ""

echo "[1] Verificando que el servidor esté activo..."
SERVER_URL="http://localhost:3001/api/balance"
if ! curl -s --max-time 5 "$SERVER_URL" > /dev/null 2>&1; then
    echo "❌ ERROR: Servidor no disponible en localhost:3001"
    echo "   Ejecuta: node server.js"
    exit 1
fi
echo "✅ Servidor activo"
echo ""

echo "[2] Obteniendo balance inicial..."
BALANCE_BEFORE=$(curl -s http://localhost:3001/api/balance | jq -r '.equity')
echo "💰 Balance inicial: $BALANCE_BEFORE USDT"
echo ""

echo "[3] Abriendo posición LARGA (BUY 0.005 BTC)..."
BUY_RESPONSE=$(curl -s -X POST http://localhost:3001/api/force-market \
  -H "Content-Type: application/json" \
  -d '{"symbol": "BTC/USDT", "side": "buy", "size": 0.005}')

echo "📋 Respuesta: $BUY_RESPONSE"
echo "✅ Posición abierta"
echo ""

echo "[4] Esperando 8 segundos para que el mercado se mueva..."
echo "   ⏱️  (Monitoreando precios reales de Binance WebSocket)..."
sleep 8
echo ""

echo "[5] Verificando posiciones y PnL..."
POSITIONS=$(curl -s http://localhost:3001/api/positions)
echo "📊 $POSITIONS"
echo ""

echo "[6] Cerrando posición (SELL 0.005 BTC)..."
SELL_RESPONSE=$(curl -s -X POST http://localhost:3001/api/force-market \
  -H "Content-Type: application/json" \
  -d '{"symbol": "BTC/USDT", "side": "sell", "size": 0.005}')

echo "📋 Respuesta: $SELL_RESPONSE"
echo "✅ Posición cerrada"
echo ""

echo "[7] Obteniendo balance final..."
BALANCE_AFTER=$(curl -s http://localhost:3001/api/balance | jq -r '.equity')
echo "💰 Balance final: $BALANCE_AFTER USDT"
echo ""

echo "=========================================="
echo "  📊 REPORTE FINAL"
echo "=========================================="
echo "   Balance Inicial: $BALANCE_BEFORE USDT"
echo "   Balance Final:   $BALANCE_AFTER USDT"
echo "   PnL:           $(echo "$BALANCE_AFTER - $BALANCE_BEFORE" | bc) USDT"
echo "=========================================="