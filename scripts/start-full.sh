#!/bin/bash

echo "🦅 ETERNAL VIGILANCE V234.0 - FASE 8 MULTI-ASSET + IA"
echo "====================================================="

PROJECT_DIR="$HOME/EtherAI_AgentTrade_OS"

echo ""
echo "🔌 [1/6] Verificando Redis..."
if redis-cli ping >/dev/null 2>&1; then
    echo "   ✅ Redis: ACTIVO"
else
    echo "   🔄 Iniciando Redis..."
    redis-server --daemonize yes --port 6379 --maxmemory 1gb --maxmemory-policy allkeys-lru
    sleep 2
    redis-cli ping >/dev/null 2>&1 && echo "   ✅ Redis: INICIADO" || echo "   ❌ Redis: FALLO"
fi

echo ""
echo "🧹 [2/6] Limpiando procesos anteriores..."
pm2 delete all 2>/dev/null || true
pm2 flush 2>/dev/null || true
echo "   ✅ Memoria limpiada"

echo ""
echo "⚡ [3/9] Iniciando enjambre de agentes (Fase 5+9)..."
cd "$PROJECT_DIR/backend" || { echo "❌ Backend no encontrado"; exit 1; }

pm2 start --name EtherAI-Backend       server.js
pm2 start --name EtherAI-Scout         src/agents/scoutAgent.js
pm2 start --name EtherAI-Orchestrator src/orchestrator/agentOrchestrator.js
pm2 start --name EtherAI-Operator      src/agents/analystAgent.js
pm2 start --name EtherAI-RiskManager  src/agents/riskManager.js
pm2 start --name EtherAI-Executor      src/agents/executorAgent.js
pm2 start --name EtherAI-Sentinel      src/agents/sentinelAgent.js
pm2 start --name EtherAI-Optimizer     src/agents/optimizerAgent.js
pm2 start --name EtherAI-Capital       src/agents/capitalAllocationAgent.js
pm2 start --name EtherAI-Learning     src/agents/selfLearningEngine.js

echo ""
echo "🛡️  [4/8] Iniciando agentes Fase 7..."
pm2 start --name EtherAI-MultiEx      src/engine/multiExchangeEngine.js
pm2 start --name EtherAI-Hedge     src/agents/hedgingAgent.js
pm2 start --name EtherAI-Backtest  src/backtesting/liveBacktester.js

echo ""
echo "🧠 [5/8] Iniciando agente Fase 8 (IA Predictiva)..."
pm2 start --name EtherAI-Predictor src/agents/predictiveIAAgent.js

echo ""
echo "🏦 [6/9] Iniciando agente Fase 9 (Capital Institucional)..."
pm2 start --name EtherAI-CapitalInst src/agents/institutionalCapitalAgent.js

echo ""
echo "🖥️  [7/9] Iniciando Dashboard (Puerto 8080)..."
cd "$PROJECT_DIR/frontend" || { echo "   ⚠️ Frontend no encontrado"; }
pm2 start --name EtherAI-Dashboard npm -- run dev -- --port 8080

echo ""
echo "📡 [8/9] Iniciando Foresight API (Puerto 3005)..."
cd "$PROJECT_DIR/foresight-app" 2>/dev/null && pm2 start --name EtherAI-Foresight "npx next dev -p 3005" || echo "   ⚠️ Foresight no encontrado"

echo ""
echo "💾 [9/9] Guardando estado..."
pm2 save

sleep 3

echo ""
echo "====================================================="
echo "🦅 ETERNAL VIGILANCE V235.0 - FASE 9"
echo "====================================================="
echo ""
echo "📊 MICROSERVICIOS:"
echo "   ▶ EtherAI-Backend:       http://localhost:3001"
echo "   ▶ EtherAI-Dashboard:     http://localhost:8080"
echo "   ▶ EtherAI-Foresight:     http://localhost:3005"
echo ""
echo "📊 ENJAMBRE FASE 5+9 (15 AGENTES):"
echo "   ▶ EtherAI-Scout:         Radar multi-asset (crypto+forex+índices)"
echo "   ▶ EtherAI-Orchestrator:  Cerebro de coordinación"
echo "   ▶ EtherAI-Operator:      Analista de mercado"
echo "   ▶ EtherAI-RiskManager:   Guardián de capital"
echo "   ▶ EtherAI-Executor:      Ejecutor de órdenes"
echo "   ▶ EtherAI-Sentinel:     Monitoreo de salud"
echo "   ▶ EtherAI-Optimizer:    Optimizador de estrategias"
echo "   ▶ EtherAI-Capital:      Asignador de capital"
echo "   ▶ EtherAI-Learning:    Motor de auto-aprendizaje"
echo ""
echo "📊 FASE 7 (MULTI-EXCHANGE):"
echo "   ▶ EtherAI-MultiEx:      Motor multi-exchange (binance/bybit/oanda)"
echo "   ▶ EtherAI-Hedge:        Agente de hedging"
echo "   ▶ EtherAI-Backtest:    Live backtesting"
echo ""
echo "📊 FASE 8 (IA PREDICTIVA):"
echo "   ▶ EtherAI-Predictor:    Grok IA prediciendo cada 5 min"
echo ""
echo "📊 FASE 9 (CAPITAL INSTITUCIONAL):"
echo "   ▶ EtherAI-CapitalInst: Auto-rebalance + Gestión Sharpe"
echo ""
echo "🔥 COMANDOS ÚTILES:"
echo "   pm2 logs orchestrator -f  ← Cerebro en acción"
echo "   pm2 logs scout -f         ← Señales en vivo"
echo "   pm2 list                  ← Estado general"
echo ""
pm2 list

echo ""
echo "¡El enjambre completo está cazando! 🐺🚀💰"