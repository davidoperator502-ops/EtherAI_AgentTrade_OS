#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🛡️ SCRIPT DE MANTENIMIENTO PREVENTIVO - EtherAI AgentTrade OS
# ═══════════════════════════════════════════════════════════════════

set -e

REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"
MAX_STREAM_ENTRIES=1000

echo "======================================================="
echo "🛡️ MANTENIMIENTO PREVENTIVO - EtherAI AgentTrade OS"
echo "======================================================="
echo "Fecha: $(date)"
echo ""

# 1. Verificar estado de trades
echo "1️⃣  VERIFICACIÓN DE TRADES:"
TRADES_OPEN=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT SCARD "executor:paper:open_trades")
TRADES_TOTAL=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | wc -l)
echo "  Trades en Set: $TRADES_OPEN"
echo "  Trades en Redis: $TRADES_TOTAL"

if [ "$TRADES_OPEN" -ne "$TRADES_TOTAL" ]; then
  echo "  ⚠️ ADVERTENCIA: Desincronización entre Set y Redis"
fi

# 2. Verificar memoria
echo ""
echo "2️⃣  VERIFICACIÓN DE MEMORIA:"
MEMORY=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT INFO memory | grep used_memory_human | cut -d: -f2)
echo "  Memoria actual: $MEMORY"

# Convertir a MB para comparar
MEMORY_MB=$(echo "$MEMORY" | sed 's/M//' | sed 's/G/1000/')
if (( $(echo "$MEMORY_MB > 1000" | bc -l) )); then
  echo "  ⚠️ ADVERTENCIA: Memoria > 1GB - considerar purga"
fi

# 3. Verificar streams
echo ""
echo "3️⃣  VERIFICACIÓN DE STREAMS:"
EXECUTOR_STREAM=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT XLEN "executor:executions")
SNIPER_STREAM=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT XLEN "sniper:smc_log" 2>/dev/null || echo "0")

echo "  executor:executions: $EXECUTOR_STREAM entries"
echo "  sniper:smc_log: $SNIPER_STREAM entries"

if [ "$EXECUTOR_STREAM" -gt "$MAX_STREAM_ENTRIES" ]; then
  echo "  ⚠️ executor:executions excede límite - purgando..."
  redis-cli -h $REDIS_HOST -p $REDIS_PORT XTRIM executor:executions MAXLEN $MAX_STREAM_ENTRIES
  echo "  ✅ Purga completada"
fi

# 4. Verificar procesos
echo ""
echo "4️⃣  VERIFICACIÓN DE PROCESOS:"
PM2_ONLINE=$(pm2 jlist | jq '[.[] | select(.pm2_env.status == "online")] | length')
echo "  Procesos PM2 online: $PM2_ONLINE"

if [ "$PM2_ONLINE" -lt 20 ]; then
  echo "  ⚠️ ADVERTENCIA: Menos de 20 procesos online"
fi

# 5. Verificar bóveda
echo ""
echo "5️⃣  VERIFICACIÓN DE BÓVEDA:"
BALANCE=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "portfolio:balance")
PNL=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "portfolio:paper_pnl")
DRAWDOWN=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "risk:drawdown_current")

echo "  Balance: $$BALANCE"
echo "  PnL: $$PNL"
echo "  Drawdown: $$DRAWDOWN%"

# 6. Resumen
echo ""
echo "======================================================="
echo "📊 RESUMEN"
echo "======================================================="
echo "  ✅ Sistema operativo"
echo "  ✅ Trades monitoreados: $TRADES_OPEN"
echo "  ✅ Memoria: $MEMORY"

if [ "$TRADES_OPEN" -eq "$TRADES_OPEN" ] && [ "$TRADES_OPEN" -le 10 ]; then
  echo "  ℹ️  Risk Gate: $(($TRADES_OPEN >= 5 ? 'ACTIVO' : 'DISPONIBLE'))"
fi

echo ""
echo "======================================================="
echo "🕐 Próximo check: $(date -d '+1 hour' '+%H:%M')"
echo "======================================================="