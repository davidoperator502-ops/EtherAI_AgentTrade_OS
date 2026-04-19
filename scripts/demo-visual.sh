#!/bin/bash
echo "🎬 MODO CEO: DEMO MULTI-SÍMBOLO MICRO-CUENTA ($100 USD)"
echo "=========================================================="

cat > data/shadow-state.json << EOF
{
  "bank": {"balance": 100, "equity": 100},
  "positions": [],
  "tradesHistory": [],
  "currentPrices": {"BTCUSDT": 0, "ETHUSDT": 0, "SOLUSDT": 0},
  "totalRealizedPnL": 0
}
EOF
echo "✅ Bóveda formateada. Capital inicial: $100.00 USD."

pkill -f "node server.js" 2>/dev/null || true
./start-orchestrator.sh > /dev/null 2>&1 &
echo "🔄 Servidor reiniciado. Esperando conexión a Binance..."
sleep 6

echo "=========================================================="
echo "⚠️  ABRE AHORA: http://localhost:5173/admin"
echo "=========================================================="
sleep 5

echo "🚀 [Ghost User] Comprando 0.0005 BTC (~\$35)..."
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "BTCUSDT", "side": "buy", "size": 0.0005}' > /dev/null

echo "🚀 [Ghost User] Comprando 0.01 ETH (~\$35)..."
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "ETHUSDT", "side": "buy", "size": 0.01}' > /dev/null

echo "🚀 [Ghost User] Comprando 0.1 SOL (~\$15)..."
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "SOLUSDT", "side": "buy", "size": 0.1}' > /dev/null

echo "⏳ Tormenta en progreso. Esperando volatilidad (12s)..."
for i in {1..12}; do echo -n "📈 "; sleep 1; done
echo ""

echo "🩸 [Ghost User] Cerrando todas las posiciones..."
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "BTCUSDT", "side": "sell", "size": 0.0005}' > /dev/null
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "ETHUSDT", "side": "sell", "size": 0.01}' > /dev/null
curl -s -X POST http://localhost:3001/api/force-market -H "Content-Type: application/json" -d '{"symbol": "SOLUSDT", "side": "sell", "size": 0.1}' > /dev/null

echo "✅ ¡Operación masiva completada!"
echo "Mira tu Dashboard: Las 3 comisiones fueron cobradas y el PnL Neto es definitivo."