#!/bin/bash

set -e

echo "========================================="
echo "  MIGRACIÓN ETHERAI v7.1 → v8.2"
echo "========================================="

echo ""
echo "[1/6] 📦 Backup de Redis..."
redis-cli BGSAVE
redis-cli GET '*' > /tmp/redis_backup_$(date +%Y%m%d).txt 2>/dev/null || true
echo "✅ Backup completado"

echo ""
echo "[2/6] 🔑 Migrando constantes a cognitive:* keys..."
redis-cli SET cognitive:hot_threshold 45
redis-cli SET cognitive:rsi_trigger 30
redis-cli SET cognitive:atr_multiplier_sl 1.5
redis-cli SET cognitive:atr_multiplier_tp 3.0
redis-cli SET cognitive:max_positions 10
redis-cli SET cognitive:last_good_params '{"hot_threshold":45,"rsi_trigger":30,"atr_multiplier_sl":1.5,"atr_multiplier_tp":3.0}'
echo "✅ Keys cognitivas creadas"

echo ""
echo "[3/6] 🛑 Deteniendo agentes v7.1..."
pm2 delete all || true
echo "✅ Agentes detenidos"

echo ""
echo "[4/6] 🐳 Compilando imágenes Docker..."
cd /home/davicho/EtherAI_AgentTrade_OS/backend/python/oracle-eye
docker build -t etherai-oracle-eye .

cd /home/davicho/EtherAI_AgentTrade_OS/backend/python/etherai-brain
docker build -t etherai-brain .
echo "✅ Imágenes compiladas"

echo ""
echo "[5/6] 🚀 Levantando servicios Python..."
cd /home/davicho/EtherAI_AgentTrade_OS/backend
docker-compose -f docker-compose.v8.2.yml up -d oracle-eye etherai-brain
echo "✅ Servicios Python activos"

echo ""
echo "[6/6] ✅ Verificando health checks..."
sleep 5
curl -f http://localhost:8001/health || { echo "❌ Oracle Eye health failed"; exit 1; }
curl -f http://localhost:8002/health || { echo "❌ EtherAI Brain health failed"; exit 1; }
echo "✅ Health checks passed"

echo ""
echo "========================================="
echo "  MIGRACIÓN COMPLETA v8.2"
echo "========================================="
echo ""
echo "📊 Dashboard: http://localhost:3000"
echo "📈 Prometheus: http://localhost:9090"
echo ""
echo "⚠️ NOTAS:"
echo "  - Monitorea métricas por 24h en SHADOW"
echo "  - Dead Man's Switch activo"
echo "  - Esperar 7 días antes de LIVE"
echo "========================================="