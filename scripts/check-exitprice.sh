#!/bin/bash
# scripts/check-exitprice.sh - Verificador de exitPrice
# Verifica cuántos trades tienen exitPrice calculado

TOTAL=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l | tr -d '[:space:]')
CON_EXIT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"exitPrice"' 2>/dev/null || echo 0)

CON_EXIT=$(echo "$CON_EXIT" | tr -d '[:space:]')
TOTAL=$(echo "$TOTAL" | tr -d '[:space:]')

SIN_EXIT=$((TOTAL - CON_EXIT)) 2>/dev/null
SIN_EXIT=${SIN_EXIT:-0}

echo "=== VERIFICACIÓN exitPrice ==="
echo "Total trades: $TOTAL"
echo "Con exitPrice: $CON_EXIT"
echo "Sin exitPrice: $SIN_EXIT"

if [ -n "$TOTAL" ] && [ "$TOTAL" -gt 0 ] 2>/dev/null; then
    PCT=$(echo "scale=1; ($CON_EXIT * 100) / $TOTAL" | bc -l 2>/dev/null || echo 0)
    echo "Porcentaje: ${PCT}%"
fi

# Si hay trades con exitPrice, mostrar resumen
if [ "$CON_EXIT" -gt 0 ]; then
    echo ""
    echo "=== RESUMEN PnL ==="
    ./scripts/pnl-engine.sh
fi