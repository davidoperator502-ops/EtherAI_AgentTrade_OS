#!/bin/bash

# ==============================================================================
# REDIS MIGRATION SCRIPT - SHADOW TRADING v4.0
# Ejecutar ANTES de iniciar los nuevos ejecutores bifurcados
# ==============================================================================

REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"

echo "╔══════════════════════════════════════════════════════════════════╗"
echo "║     🔄 REDIS MIGRATION - SHADOW TRADING v4.0                        ║"
echo "╚══════════════════════════════════════════════════════════════════╝"
echo ""

echo "[1/5] Verificando conexión Redis..."
if redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" PING | grep -q "PONG"; then
    echo "  ✅ Redis responde"
else
    echo "  ❌ Redis no disponible"
    exit 1
fi

echo ""
echo "[2/5] Migrando executor:open_trades → executor:paper:open_trades..."
LEGACY_COUNT=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SCARD "executor:open_trades" 2>/dev/null || echo "0")
if [ "$LEGACY_COUNT" -gt 0 ]; then
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SMEMBERS "executor:open_trades" | while read -r member; do
        redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SADD "executor:paper:open_trades" "$member"
    done
    echo "  ✅ Migrados $LEGACY_COUNT trades a executor:paper:open_trades"
    
    echo "  🗑️  Eliminando clave legacy (backup)..."
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" RENAME "executor:open_trades" "executor:open_trades.LEGACY.bak.$(date +%s)"
    echo "  ✅ Renombrada a executor:open_trades.LEGACY.bak"
else
    echo "  ℹ️  No hay trades legacy para migrar"
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SADD "executor:paper:open_trades" "__init__"
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SREM "executor:paper:open_trades" "__init__"
fi

echo ""
echo "[3/5] Creando executor:live:open_trades..."
redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SADD "executor:live:open_trades" "__init__" >/dev/null
redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SREM "executor:live:open_trades" "__init__" >/dev/null
echo "  ✅ Set creado y vacío"

echo ""
echo "[4/5] Configurando capitales en Redis..."
PAPER_CAPITAL=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" GET "predator_stats:capital" 2>/dev/null | tr -d '"')
[ -z "$PAPER_CAPITAL" ] && PAPER_CAPITAL=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" GET "capital:allocation" 2>/dev/null | tr -d '"')
[ -z "$PAPER_CAPITAL" ] && PAPER_CAPITAL="86000"

redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SET "executor:paper:capital" "$PAPER_CAPITAL" >/dev/null
redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SET "executor:live:capital" "100" >/dev/null
echo "  ✅ Paper: \$$PAPER_CAPITAL USD"
echo "  ✅ Live:  \$100 USD"

echo ""
echo "[5/5] Migrando claves relacionadas..."
for key in $(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" KEYS "order:trade-*" 2>/dev/null); do
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" RENAME "$key" "executor:paper:$key" >/dev/null 2>&1
done
echo "  ✅ Órdenes migradas a prefijo executor:paper"

echo ""
echo "══════════════════════════════════════════════════════════════════"
echo "  📊 RESUMEN DE MIGRACIÓN"
echo "══════════════════════════════════════════════════════════════════"
PAPER_TRADES=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SCARD "executor:paper:open_trades" 2>/dev/null || echo "0")
LIVE_TRADES=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SCARD "executor:live:open_trades" 2>/dev/null || echo "0")
echo ""
echo "  🟢 executor:paper:open_trades  : $PAPER_TRADES trades"
echo "  🔴 executor:live:open_trades  : $LIVE_TRADES trades"
echo ""
echo "  ⚠️  Keys legacy backupadas con sufijo .LEGACY.bak"
echo ""
echo "  ✅ Migración completada. Ahora puedes iniciar los ejecutores bifurcados."
echo ""
echo "  💡 Para verificar: redis-cli KEYS 'executor:*'"

exit 0