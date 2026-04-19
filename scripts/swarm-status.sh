#!/bin/bash
# OMEGA SHIELD V229.0 - Swarm Status Monitor
# Muestra el estado del enjambre en tiempo real

echo "🛡️ [OMEGA SHIELD] Estado del Enjambre HFT"
echo "=========================================="
echo ""

# Check Redis
if redis-cli ping > /dev/null 2>&1; then
    echo -e "🟢 Redis Streams: ACTIVO"
    redis-cli info stats | grep -E "total_commands_processed|total_connections_received" | head -2
else
    echo -e "🔴 Redis Streams: INACTIVO"
fi

echo ""
echo "--- Procesos PM2 ---"
pm2 list | grep -E "EtherAI" || echo "No hay procesos EtherAI"

echo ""
echo "--- Métricas del Enjambre ---"
pm2 describe EtherAI-Scout > /dev/null 2>&1 && pm2 show EtherAI-Scout | grep -E "status|memory|uptime" || echo "Scout: No desplegado"
pm2 describe EtherAI-Operator > /dev/null 2>&1 && pm2 show EtherAI-Operator | grep -E "status|memory|uptime" || echo "Operator: No desplegado"
pm2 describe EtherAI-RiskManager > /dev/null 2>&1 && pm2 show EtherAI-RiskManager | grep -E "status|memory|uptime" || echo "RiskManager: No desplegado"

echo ""
echo "--- Logs Recientes (últimos 30s) ---"
pm2 logs --lines 10 --nostream 2>/dev/null | grep -E "SCOUT|OPERATOR|RISK|OMEGA" || echo "Sin logs del enjambre"

echo ""
echo "🛡️ [OMEGA SHIELD] Monitoreo completado"