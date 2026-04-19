# 🚀 SCRIPT DE RESISTENCIA - CHAOS TEST
# Ejecutar para probar recuperación automática

#!/bin/bash

echo "🧪 INICIANDO CHAOS TEST - IRON SHIELD V222.0"
echo "============================================"

echo "📊 Estado inicial:"
pm2 show EtherAI-Backend | grep -E "status|uptime|restarts"

echo ""
echo "🛑 Deteniendo EtherAI-Backend..."
pm2 stop EtherAI-Backend
sleep 2

echo "📊 Estado después de stop:"
pm2 show EtherAI-Backend | grep -E "status|uptime|restarts"

echo ""
echo "▶️ Iniciando recuperación..."
pm2 start EtherAI-Backend
sleep 5

echo "📊 Estado después de recovery:"
pm2 show EtherAI-Backend | grep -E "status|uptime|restarts"

echo ""
echo "🧪 Verificando health endpoint..."
curl -s http://localhost:3001/health | jq .

echo ""
echo "✅ CHAOS TEST COMPLETADO"
