#!/bin/bash
echo "=========================================="
echo "  🧹 SWARM CLEANUP - Stale Trades"
echo "=========================================="
echo ""

# 1. Contar trades actuales
CURRENT=$(redis-cli SCARD "executor:open_trades")
echo "📊 Trades actuales en Redis: $CURRENT"

# 2. Trades stale (>24h = 86400000ms)
STALE_THRESHOLD=86400000
NOW=$(date +%s000)
CUTOFF=$((NOW - STALE_THRESHOLD))

echo ""
echo "⏰ Threshold stale: >24h (>$CUTOFF ms)"
echo "   Ahora: $NOW ms"

# 3. Identificar trades stale
echo ""
echo "📋 Analizando trades..."
STALE_SYMBOLS=""
STALE_COUNT=0

while read LINE; do
    if [[ "$LINE" == *"tradeId"* ]]; then
        OPENTED=$(echo "$LINE" | grep -o '"openedAt":[0-9]*' | head -1 | cut -d: -f2)
        if [ -n "$OPENTED" ] && [ "$OPENTED" -lt "$CUTOFF" ]; then
            SYMBOL=$(echo "$LINE" | grep -o '"symbol":"[^"]*"' | cut -d'"' -f4)
            STALE_SYMBOLS="$STALE_SYMBOLS $SYMBOL"
            STALE_COUNT=$((STALE_COUNT + 1))
            AGE_HOURS=$(( (NOW - OPENTED) / 3600000 ))
            echo "   🗑️  $SYMBOL (openedAt: $OPENTED, ~${AGE_HOURS}h old)"
        fi
    fi
done < <(redis-cli SMEMBERS "executor:open_trades")

echo ""
echo "🗑️  Trades STALE detectados: $STALE_COUNT"

if [ "$STALE_COUNT" -gt 0 ]; then
    echo ""
    echo "📊 Por símbolo:"
    echo "$STALE_SYMBOLS" | tr ' ' '\n' | grep -v '^$' | sort | uniq -c | while read COUNT SYM; do
        echo "   $SYM: $COUNT"
    done
fi

# 4. Limpiar si hay stale trades
if [ "$STALE_COUNT" -gt 0 ]; then
    echo ""
    echo "🧹 Limpiando stale trades..."

    # Guardar backup
    TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    redis-cli SMEMBERS "executor:open_trades" > "/tmp/stale_trades_backup_$TIMESTAMP.txt"
    echo "✅ Backup guardado: /tmp/stale_trades_backup_$TIMESTAMP.txt"

    # Remover stale trades del set
    while read LINE; do
        if [[ "$LINE" == *"tradeId"* ]]; then
            OPENTED=$(echo "$LINE" | grep -o '"openedAt":[0-9]*' | head -1 | cut -d: -f2)
            if [ -n "$OPENTED" ] && [ "$OPENTED" -lt "$CUTOFF" ]; then
                redis-cli SREM "executor:open_trades" "$LINE" 2>/dev/null
            fi
        fi
    done < <(redis-cli SMEMBERS "executor:open_trades")

    REMAINING=$(redis-cli SCARD "executor:open_trades")
    echo ""
    echo "✅ Limpieza completada"
    echo "   Antes: $CURRENT trades"
    echo "   Después: $REMAINING trades"
else
    echo ""
    echo "✅ No hay trades stale (>24h)"
    echo "   Todos los trades son recientes"
fi