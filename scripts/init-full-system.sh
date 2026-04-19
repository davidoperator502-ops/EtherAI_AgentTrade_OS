#!/bin/bash
# scripts/init-full-system.sh - Versión CORREGIDA 15/04/2026
# GLOBAL SWARM MODE - 12 Agentes Core

echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
echo "║ 🦅 ETHERAI AGENTTRADE OS - GLOBAL SWARM MODE V10.0 CORREGIDO                        ║"
echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S') - Inicialización de 12 Agentes Core                      ║"
echo "╚════════════════════════════════════════════════════════════════════════════════════════════╝"

# Limpieza
echo "🧹 Limpiando procesos PM2 anteriores..."
pm2 delete all 2>/dev/null || true
sleep 1

# Redis
if ! pgrep -x "redis-server" > /dev/null; then
  echo "🔌 Iniciando Redis..."
  redis-server --daemonize yes --port 6379 --maxmemory 1gb --maxmemory-policy allkeys-lru
  sleep 2
fi
echo "✅ Redis ONLINE"

cd backend || { echo "❌ Carpeta backend no encontrada"; exit 1; }
export $(grep -v '^#' .env.local | xargs)
echo "✅ Variables de entorno cargadas"

mkdir -p logs
echo "✅ Logs preparados"

echo "🚀 Iniciando 12 agentes core..."

# Core agents - verified to exist
pm2 start server.js --name EtherAI-Backend
pm2 start src/agents/scoutAgent.js --name EtherAI-Scout
pm2 start src/orchestrator/agentOrchestrator.js --name EtherAI-Orchestrator
pm2 start src/agents/analystAgent.js --name EtherAI-Analyst
pm2 start src/agents/riskManager.js --name EtherAI-RiskManager
pm2 start src/agents/executorAgent.js --name EtherAI-Executor
pm2 start src/agents/sentinelAgent.js --name EtherAI-Sentinel
pm2 start src/agents/optimizerAgent.js --name EtherAI-Optimizer
pm2 start src/agents/capitalAllocationAgent.js --name EtherAI-Capital
pm2 start src/agents/operatorAgent.js --name EtherAI-Operator
pm2 start src/agents/predictiveIAAgent.js --name EtherAI-Predictive
pm2 start src/agents/institutionalCapitalAgent.js --name EtherAI-Institutional

pm2 save

echo ""
echo "✅ SISTEMA GLOBAL SWARM CORREGIDO - 12 AGENTES ACTIVOS"
echo "======================================================"
pm2 list
echo ""
echo "🔥 Para ver el dashboard simplificado:"
echo "   ./scripts/dashboard-live.sh"
echo ""
echo "🐺 GLOBAL SWARM MODE V10.0 ACTIVADO - 282 ACTIVOS CONFIGURADOS"