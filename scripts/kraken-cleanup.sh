#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🧹 KRAKEN CLEANUP SCRIPT - Elimina trades huérfanos y reinicia sistema
# ═══════════════════════════════════════════════════════════════════

set -e

REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"

echo "======================================================="
echo "🧹 KRAKEN CLEANUP - Iniciando cirugía de emergencia"
echo "======================================================="

# 1. Contador inicial
echo ""
echo "📊 ESTADO INICIAL:"
TRADES_ABIERTOS=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | wc -l)
TRADES_CERRADOS=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-closed-*" | wc -l)
MEMORIA=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT INFO memory | grep used_memory_human | cut -d: -f2)

echo "  Trades abiertos: $TRADES_ABIERTOS"
echo "  Trades cerrados: $TRADES_CERRADOS"
echo "  Memoria Redis: $MEMORIA"

# 2. Verificar si executor:paper:open_trades existe y está vacío
echo ""
echo "🔍 VERIFICANDO OPEN TRADES SET (PAPER):"
if redis-cli -h $REDIS_HOST -p $REDIS_PORT EXISTS "executor:paper:open_trades" | grep -q "1"; then
  echo "  ✅ Set existe"
else
  echo "  ⚠️ Set NO existe - creando..."
  redis-cli -h $REDIS_HOST -p $REDIS_PORT SADD "executor:paper:open_trades" "cleanup-$(date +%s)"
  redis-cli -h $REDIS_HOST -p $REDIS_PORT SREM "executor:paper:open_trades" "cleanup-$(date +%s)"
fi

OPEN_COUNT=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT SCARD "executor:paper:open_trades")
echo "  Miembros en Set: $OPEN_COUNT"

# 3. Identificar trades huérfanos (sin entryPrice válido o sin timestamp reciente)
echo ""
echo "🔎 ANALIZANDO TRADES HUÉRFANOS..."

# Contar trades con entryPrice > 1000 (probablemente escalados incorrectamente)
PSEUDO_TRADES=0
for key in $(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | head -100); do
  ENTRY=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "$key" | jq -r '.entryPrice // "0"')
  if (( $(echo "$ENTRY > 1000" | bc -l) )); then
    PSEUDO_TRADES=$((PSEUDO_TRADES + 1))
  fi
done

echo "  Trades con entryPrice > 1000 (muestra 100): $PSEUDO_TRADES"

# 4. OPCIÓN 1: Limpiar TODOS los trades huérfanos (opción agresiva)
echo ""
echo "⚠️  OPCIÓN 1: ELIMINAR TODOS LOS order:trade-* (EJECUTAR CON CAUTELA)"
echo "   Esto cerrará todas las posiciones abiertas. Presione ENTER para continuar..."
read -r

# Eliminar todos los trades abiertos
DELETED=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | wc -l)
redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | xargs -r redis-cli -h $REDIS_HOST -p $REDIS_PORT DEL

echo "  ✅ Eliminados $DELETED trades huérfanos"

# 5. Reiniciar contadores de portfolio
echo ""
echo "💰 REINICIANDO CONTADORES DE PORTFOLIO..."
redis-cli -h $REDIS_HOST -p $REDIS_PORT SET "portfolio:balance" "10000"
redis-cli -h $REDIS_HOST -p $REDIS_PORT SET "portfolio:paper_pnl" "0"
redis-cli -h $REDIS_HOST -p $REDIS_PORT SET "portfolio:realized_pnl" "0"
redis-cli -h $REDIS_HOST -p $REDIS_PORT SET "risk:drawdown_current" "0"

echo "  ✅ Balance: $10,000"
echo "  ✅ PnL: $0"
echo "  ✅ Drawdown: 0%"

# 6. Estado final
echo ""
echo "📊 ESTADO FINAL:"
TRADES_ABIERTOS_FINAL=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-*" | wc -l)
MEMORIA_FINAL=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT INFO memory | grep used_memory_human | cut -d: -f2)

echo "  Trades abiertos: $TRADES_ABIERTOS_FINAL"
echo "  Memoria Redis: $MEMORIA_FINAL"

# 7. Opcional: Reiniciar Executor
echo ""
echo "🔄 ¿Reiniciar Executor? (s/n)"
read -r RESP
if [[ "$RESP" == "s" || "$RESP" == "S" ]]; then
  pm2 restart EtherAI-Executor
  echo "  ✅ Executor reiniciado"
fi

echo ""
echo "======================================================="
echo "✅ LIMPIEZA COMPLETADA"
echo "======================================================="