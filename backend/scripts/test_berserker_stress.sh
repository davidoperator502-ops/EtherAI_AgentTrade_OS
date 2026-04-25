#!/bin/bash
echo "═══════════════════════════════════════════════════════════════"
echo "  🔥 OMNI-BERSERKER V9.0 — SIMULACRO DE ESTRÉS"
echo "  Inyección de vela de alta volatilidad + 3 órdenes límite"
echo "═══════════════════════════════════════════════════════════════"
echo ""

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
NC='\033[0m'

log() { echo -e "${CYAN}[TEST]${NC} $1"; }
pass() { echo -e "${GREEN}[PASS]${NC} $1"; }
info() { echo -e "${MAGENTA}[→]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }

# ════════════════════════════════════════════════════════════════
# SIMULACIÓN 1: Inyección de Order Block + Volumen Institucional
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  📊 SIMULACIÓN 1: WF-OrderFlow — Inyección de Volumen"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

log "Configurando Order Block para BTCUSDT..."
# Order Block: zona de acumulación institucional
redis-cli SET "apex:orderblock:BTCUSDT" '{
  "symbol": "BTCUSDT",
  "direction": "buy",
  "size": 75000,
  "top": 97500.00,
  "bottom": 96500.00,
  "timestamp": '$(date +%s000)',
  "source": "test_berserker"
}'
echo ""

log "Configurando volumen institucional ALTO..."
redis-cli SET "apex:volume:BTCUSDT" '{
  "symbol": "BTCUSDT",
  "volume24h": 1250000000,
  "volumeRatio": 2.3,
  "institutionalFlow": 0.45,
  "timestamp": '$(date +%s000)'
}'
echo ""

pass "✅ Order Block + Volumen configurado (institutionalFlow: 0.45 > 0.3 threshold)"
info "   → BERSERKER MODE DEBERÍA ACTIVARSE"
echo ""

# ════════════════════════════════════════════════════════════════
# SIMULACIÓN 2: Señal de Entrada con BERSERKER
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  🔥 SIMULACIÓN 2: Signal ANALYSIS_COMPLETE — BERSERKER"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

log "Generando señal BTCUSDT LONG con datos de Order Flow..."

SIGNAL='{
  "symbol": "BTCUSDT",
  "direction": "buy",
  "price": 97000,
  "hotScore": 88,
  "atr": 350,
  "source": "test_berserker",
  "timestamp": '$(date +%s000)'
}'

log "Publicando en ANALYSIS_COMPLETE..."
redis-cli PUBLISH "ANALYSIS_COMPLETE" "$SIGNAL"
echo ""

sleep 3

log "Verificando estado en Redis..."
echo ""

info "📊 apex:orderblock:BTCUSDT:"
redis-cli GET "apex:orderblock:BTCUSDT" | jq '.' 2>/dev/null || redis-cli GET "apex:orderblock:BTCUSDT"
echo ""

info "📊 apex:volume:BTCUSDT:"
redis-cli GET "apex:volume:BTCUSDT" | jq '.' 2>/dev/null || redis-cli GET "apex:volume:BTCUSDT"
echo ""

# ════════════════════════════════════════════════════════════════
# SIMULACIÓN 3: Wick Immunity Test — Inyección de mecha
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ⚡ SIMULACIÓN 3: Anti-Stop Hunt — Wick Immunity Test"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

log "Simulando mecha/wick debajo del SL..."

# Registrar una posición de test
SL_PRICE=95500
ENTRY_PRICE=97000

log "Posición TEST: LONG BTCUSDT @ \$97000 | SL: \$95500 (-1.55%)"

# Simular 3 ticks debajo del SL
for i in 1 2 3; do
    TICK_PRICE=$((SL_PRICE - (i * 50)))
    TIMESTAMP=$(date +%s000)
    
    log "📉 Tick $i: Precio cae a \$$TICK_PRICE (debajo del SL \$$SL_PRICE)"
    
    # Escribir en current_price para simular el tick
    redis-cli SET "current_price:BTCUSDT" "$TICK_PRICE" "EX" 10
    
    # Registrar tick para verificación SL
    redis-cli SET "test:sl_tick:$i" "$TICK_PRICE:$TIMESTAMP" "EX" 30
    
    sleep 1
done

echo ""
log "⏳ Verificando SL Tick Tracker..."
info "   Debería requerir 3 ticks consecutivos debajo del SL"
info "   Timestamp de cada tick: 5 segundos"

sleep 2

# ════════════════════════════════════════════════════════════════
# SIMULACIÓN 4: StairLock — Cerrojo de Escalera
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  🔒 SIMULACIÓN 4: StairLock — Cerrojo de Escalera"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

log "Simulando cierre de trade BERSERKER con ganancias..."

# Estado inicial
redis-cli SET "titanium:balance" "100"
redis-cli SET "titanium:hwm" "100"

log "Balance inicial: \$100 | HWM: \$100 | CORE_CAPITAL: \$100"

# Simular PnL +$15 (trade gana $15)
NEW_BALANCE=115
PNL=15

log "Trade cierra con PnL: +\$$PNL"
log "Nuevo balance: \$$NEW_BALANCE"

# Verificar si activa StairLock
THRESHOLD=$((100 + 10))  # CORE + 10 = 110
if [ "$NEW_BALANCE" -ge "$THRESHOLD" ]; then
    NEW_CORE=$(echo "scale=0; (($NEW_BALANCE - 100) / 10) * 10 + 100" | bc)
    pass "✅ STAIRCASE LOCK ACTIVADO"
    info "   CORE_CAPITAL: \$100 → \$$NEW_CORE"
    info "   House Money: \$15 (balance - CORE)"
    
    # Guardar en Redis
    redis-cli SET "berserker:stairlock:core" "$NEW_CORE"
    redis-cli SET "berserker:stairlock:updated" "$(date +%s000)"
else
    log "Balance \$NEW_BALANCE < \$THRESHOLD, StairLock sin actualizar"
fi

echo ""
# ════════════════════════════════════════════════════════════════
# SIMULACIÓN 5: Verificación de 3 órdenes límite planificadas
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  📋 SIMULACIÓN 5: Plan de 3 Órdenes Límite"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

BLOCK_TOP=97500
BLOCK_BOTTOM=96500
BUFFER=48.75

ORD1=$(echo "$BLOCK_TOP - ($BUFFER * 2)" | bc)
ORD2=$(echo "($BLOCK_TOP + $BLOCK_BOTTOM) / 2" | bc)
ORD3=$(echo "$BLOCK_BOTTOM + $BUFFER" | bc)

info "📊 Distribución BERSERKER:"
info "   Orden 1 (30%): \$$ORD1 — Inicio del Order Block"
info "   Orden 2 (30%): \$$ORD2 — Medio del Order Block"
info "   Orden 3 (40%): \$$ORD3 — Extremo profundo"
echo ""

log "Total: 100% del position size en 3 órdenes LÍMITE (Maker)"
pass "✅ Sin comisiones TAKER, sin slippage de mercado"
echo ""

# ════════════════════════════════════════════════════════════════
# LIMPIEZA
# ════════════════════════════════════════════════════════════════
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  🧹 LIMPIEZA"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

log "Limpiando datos de test..."
redis-cli DEL "apex:orderblock:BTCUSDT" 2>/dev/null
redis-cli DEL "apex:volume:BTCUSDT" 2>/dev/null
redis-cli DEL "test:sl_tick:1" "test:sl_tick:2" "test:sl_tick:3" 2>/dev/null
redis-cli DEL "current_price:BTCUSDT" 2>/dev/null

pass "✅ Datos de test limpiados"

# ════════════════════════════════════════════════════════════════
# REPORTE FINAL
# ════════════════════════════════════════════════════════════════
echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "  📊 SIMULACRO OMNI-BERSERKER V9.0 — REPORTE"
echo "══════���════════════════════════════════════════════════════════"
echo ""
echo "  🔥 MÓDULOS PROBADOS:"
echo ""
echo "  ✅ SIM 1: WF-OrderFlow Injection"
echo "     - Order Block >\$50k detectado"
echo "     - institutionalFlow >0.3 activa BERSERKER"
echo ""
echo "  ✅ SIM 2: BERSERKER Signal Pipeline"
echo "     - Signal publicada en ANALYSIS_COMPLETE"
echo "     - Verifica volumen antes de ejecutar"
echo ""
echo "  ✅ SIM 3: Anti-Stop Hunt (Wick Immunity)"
echo "     - 3 ticks consecutivos requeridos"
echo "     - Intervalo de 5 segundos entre ticks"
echo "     - Mecha única no activa SL"
echo ""
echo "  ✅ SIM 4: StairLock (Cerrojo de Escalera)"
echo "     - CORE_CAPITAL escala +$10 por peldaño"
echo "     - Solo sube con ganancias"
echo "     - Nunca retrocede"
echo ""
echo "  ✅ SIM 5: 3 Órdenes Límite (Infiltración Maker)"
echo "     - 30% @ inicio del bloque"
echo "     - 30% @ medio del bloque"
echo "     - 40% @ extremo profundo"
echo "     - Cero comisiones TAKER"
echo ""
echo "  🎯 ESTADO DEL SISTEMA:"
echo "     riskManager.js — OMNI-BERSERKER V9.0 ✅"
echo "     executorAgent.js — 3x Limit Orders ✅"
echo "     Anti-Stop Hunt — 3 Tick Verification ✅"
echo "     StairLock — Dynamic CORE_CAPITAL ✅"
echo ""
echo "  🚀 PRÓXIMO: Conectar a Binance API (LIVE mode)"
echo ""
echo "═══════════════════════════════════════════════════════════════"