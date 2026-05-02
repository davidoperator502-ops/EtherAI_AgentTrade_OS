#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════════
# DEPLOY QTY FIX v10.3 — INYECCIÓN DE FÓRMULA MATEMÁTICA
# ETHERAI AGENTTRADE OS — Frankfurt Server (158.180.47.254)
# ═══════════════════════════════════════════════════════════════════════════════════

FRANKFURT_USER="ubuntu"
FRANKFURT_HOST="158.180.47.254"
FRANKFURT_BACKEND="/home/davicho/EtherAI_AgentTrade_OS/backend"

echo "╔═══════════════════════════════════════════════════════════════════════╗"
echo "║  🚀 DEPLOY QTY FIX v10.3 — INYECCIÓN DE CALCULADORA MATEMÁTICA      ║"
echo "║  🎯 Servidor: $FRANKFURT_HOST                                       ║"
echo "╚═══════════════════════════════════════════════════════════════════════╝"
echo ""

# Step 1: Verificar conectividad SSH
echo "[PASO 1] Verificando conectividad SSH a Frankfurt..."
if ! ssh -o ConnectTimeout=5 $FRANKFURT_USER@$FRANKFURT_HOST "echo '✅ Conectividad OK'" 2>/dev/null; then
  echo "❌ ERROR: No se puede conectar a $FRANKFURT_HOST. Abortando."
  exit 1
fi
echo "✅ Conectividad SSH confirmada"
echo ""

# Step 2: Copiar archivos modificados
echo "[PASO 2] Copiando archivos modificados a Frankfurt..."
scp -q backend/src/agents/riskManager.js $FRANKFURT_USER@$FRANKFURT_HOST:$FRANKFURT_BACKEND/src/agents/riskManager.js 2>&1 | head -5
if [ $? -ne 0 ]; then echo "❌ Error copiando riskManager.js"; exit 1; fi
echo "  ✅ riskManager.js"

scp -q backend/src/agents/executorAgent.js $FRANKFURT_USER@$FRANKFURT_HOST:$FRANKFURT_BACKEND/src/agents/executorAgent.js 2>&1 | head -5
if [ $? -ne 0 ]; then echo "❌ Error copiando executorAgent.js"; exit 1; fi
echo "  ✅ executorAgent.js"

scp -q backend/src/engine/multiExchangeEngine.js $FRANKFURT_USER@$FRANKFURT_HOST:$FRANKFURT_BACKEND/src/engine/multiExchangeEngine.js 2>&1 | head -5
if [ $? -ne 0 ]; then echo "❌ Error copiando multiExchangeEngine.js"; exit 1; fi
echo "  ✅ multiExchangeEngine.js"
echo ""

# Step 3: Verificar que PM2 está corriendo
echo "[PASO 3] Verificando estado de PM2 en Frankfurt..."
ssh $FRANKFURT_USER@$FRANKFURT_HOST "pm2 list 2>&1 | grep -E 'EtherAI-RiskManager|EtherAI-Executor-LIVE' | head -3"
echo ""

# Step 4: Reiniciar procesos
echo "[PASO 4] Reiniciando procesos en Frankfurt..."
echo "  ⏳ Eliminando procesos PM2 anteriores..."
ssh $FRANKFURT_USER@$FRANKFURT_HOST "cd $FRANKFURT_BACKEND && pm2 delete all 2>&1 | grep -v 'not running' || true" >/dev/null 2>&1

echo "  ⏳ Iniciando nuevos procesos..."
ssh $FRANKFURT_USER@$FRANKFURT_HOST "cd $FRANKFURT_BACKEND && pm2 start ecosystem.config.cjs 2>&1" | grep -E 'EtherAI|started'
echo ""

# Step 5: Esperar a que PM2 se estabilice
echo "[PASO 5] Esperando a que PM2 se estabilice (10 segundos)..."
sleep 10

# Step 6: Verificar que procesos están corriendo
echo "[PASO 6] Verificando procesos después del reinicio..."
ssh $FRANKFURT_USER@$FRANKFURT_HOST "pm2 list 2>&1 | grep -E 'EtherAI|online|errored' || echo 'No processes found'"
echo ""

# Step 7: Ver logs para verificar inicialización
echo "[PASO 7] Mostrando últimos 30 logs del Executor..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
ssh $FRANKFURT_USER@$FRANKFURT_HOST "pm2 logs EtherAI-Executor-LIVE --lines 30 --nostream 2>&1 | tail -15" || \
ssh $FRANKFURT_USER@$FRANKFURT_HOST "pm2 logs --lines 30 2>&1 | tail -15"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Step 8: Verificar variables de entorno
echo "[PASO 8] Verificando POSITION_SIZE_USD en Frankfurt..."
ssh $FRANKFURT_USER@$FRANKFURT_HOST "pm2 env EtherAI-Executor-LIVE 2>&1 | grep -i 'POSITION_SIZE\|MAX_CONCURRENT' || echo 'No env vars encontradas'"
echo ""

echo "╔═══════════════════════════════════════════════════════════════════════╗"
echo "║  ✅ DEPLOY QTY FIX v10.3 COMPLETADO                                 ║"
echo "║  🎯 El RiskManager ahora calcula: qty = positionSizeUSD / entryPrice ║"
echo "║  🔍 El Executor recibe y usa directamente la qty calculada          ║"
echo "║  📊 Los logs muestran telemetría completa (Symbol, Qty, Error)      ║"
echo "╚═══════════════════════════════════════════════════════════════════════╝"
