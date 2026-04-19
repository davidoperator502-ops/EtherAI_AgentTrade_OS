#!/bin/bash
# scripts/analyze-trades.sh - Análisis de gaps en trades
# Identifica qué falta para calcular PnL

VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
CYAN='\033[0;36m'
RESET='\033[0m'

echo -e "${CYAN}╔════════════════════════════════════════════════════════════════════════════════════╗${RESET}"
echo -e "${CYAN}║                   ANÁLISIS DE GAPS - ETHERAI TRADING                        ║${RESET}"
echo -e "${CYAN}╚════════════════════════════════════════════════════════════════════════════════════╝${RESET}"
echo ""

TOTAL=$(redis-cli --scan --pattern "order:trade*" 2>/dev/null | wc -l | tr -d '[:space:]')
echo -e "${AMARILLO}📊 Total trades${RESET}: $TOTAL"

echo ""
echo -e "${CYAN}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${CYAN}│ 📋 ANÁLISIS DE CAMPOS ${RESET}                            │${RESET}"
echo -e "${CYAN}├─────────────────────────────────────────────────────┤${RESET}"

# Verificar cada campo
SAMPLE=$(redis-cli --scan --pattern "order:trade*" 2>/dev/null | head -1)
[ -z "$SAMPLE" ] && SAMPLE=$(redis-cli KEYS "order:trade-*" 2>/dev/null | head -1)

if [ -n "$SAMPLE" ]; then
    DATA=$(redis-cli GET "$SAMPLE" 2>/dev/null)
    
    HAS_ENTRY=$(echo "$DATA" | grep -c "entryPrice" || echo 0)
    HAS_EXIT=$(echo "$DATA" | grep -c "exitPrice" || echo 0)
    HAS_PNL=$(echo "$DATA" | grep -c '"pnl"' || echo 0)
    HAS_SIDE=$(echo "$DATA" | grep -c "side" || echo 0)
    HAS_SIZE=$(echo "$DATA" | grep -c "size" || echo 0)
    HAS_SMODE=$(echo "$DATA" | grep -c "executionMode" || echo 0)
    
    echo -e "│ Campo entryPrice : ${VERDE}✓${RESET} ($HAS_ENTRY)"
    echo -e "│ Campo exitPrice: $([ "$HAS_EXIT" -gt 0 ] && echo "${VERDE}✓${RESET}" || echo "${ROJO}✗ FALTA${RESET}") ($HAS_EXIT)"
    echo -e "│ Campo pnl      : $([ "$HAS_PNL" -gt 0 ] && echo "${VERDE}✓${RESET}" || echo "${ROJO}✗ FALTA${RESET}") ($HAS_PNL)"
    echo -e "│ Campo side     : ${VERDE}✓${RESET} ($HAS_SIDE)"
    echo -e "│ Campo size    : ${VERDE}✓${RESET} ($HAS_SIZE)"
    echo -e "│ Campo execMode: ${VERDE}✓${RESET} ($HAS_SMODE)"
fi

echo -e "${CYAN}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

echo -e "${ROJO}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${ROJO}│ ⚠️ DIAGNÓSTICO: GAP CRÍTICO                              │${RESET}"
echo -e "${ROJO}├─────────────────────────────────────────────────────┤${RESET}"

if [ "$HAS_EXIT" -eq 0 ] || [ -z "$HAS_EXIT" ]; then
    echo -e "${ROJO}│ Los trades NO tienen exitPrice registrado${RESET}"
    echo -e "${ROJO}│ Impacto: PnL = \$0 (no se puede calcular)${RESET}"
    echo -e "${ROJO}│ causa: No hay lógica de cierre en executorAgent.js${RESET}"
else
    echo -e "${VERDE}│ Los trades tienen exitPrice ✓${RESET}"
fi

echo -e "${ROJO}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

echo -e "${AMARILLO}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${AMARILLO}│ 💡 SOLUCIÓN REQUERIDA                                      │${RESET}"
echo -e "${AMARILLO}├─────────────────────────────────────────────────────┤${RESET}"
echo -e "${AMARILLO}│${RESET}"
echo -e "${AMARILLO}│ 1. Agregar watcher en executorAgent.js:${RESET}"
echo -e "${AMARILLO}│    - Monitorear precio actual del símbolo${RESET}"
echo -e "${AMARILLO}│    - Detectar cuando precio toque TP o SL${RESET}"
echo -e "${AMARILLO}│    - Registrar exitPrice + calcular pnl${RESET}"
echo -e "${AMARILLO}│${RESET}"
echo -e "${AMARILLO}│ 2. Código requerido:${RESET}"
echo -e "${CYAN}│    async function checkExit(trade) {${RESET}"
echo -e "${CYAN}│      const currentPrice = await getPrice(trade.symbol);${RESET}"
echo -e "${CYAN}│      const { stopLoss, takeProfit, entryPrice, size, side } = trade;${RESET}"
echo -e "${CYAN}│      ${RESET}"
echo -e "${CYAN}│      const hitTP = side === 'buy' ? currentPrice >= entryPrice * (1 + takeProfit) : currentPrice <= entryPrice * (1 - takeProfit);${RESET}"
echo -e "${CYAN}│      const hitSL = side === 'buy' ? currentPrice <= entryPrice * (1 - stopLoss) : currentPrice >= entryPrice * (1 + stopLoss);${RESET}"
echo -e "${CYAN}│      ${RESET}"
echo -e "${CYAN}│      if (hitTP || hitSL) {${RESET}"
echo -e "${CYAN}│        const pnl = side === 'buy'${RESET}"
echo -e "${CYAN}│          ? (currentPrice - entryPrice) * size${RESET}"
echo -e "${CYAN}│          : (entryPrice - currentPrice) * size;${RESET}"
echo -e "${CYAN}│        await redis.set(trade.key, JSON.stringify({...trade, exitPrice: currentPrice, pnl}));${RESET}"
echo -e "${CYAN}│      }${RESET}"
echo -e "${CYAN}│    }${RESET}"
echo -e "${AMARILLO}│${RESET}"
echo -e "${AMARILLO}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

# Mostrar un ejemplo de trade
echo -e "${GRIS:-}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${GRIS:-}│ 📝 EJEMPLO DE TRADE ACTUAL                                  │${RESET}"
echo -e "${GRIS:-}├─────────────────────────────────────────────────────┤${RESET}"
echo "$DATA" | head -c 500 | grep -o '"[^"]*":[^,]*' | head -10 | while read field; do
    echo -e "│ ${CYAN}$field${RESET}"
done
echo -e "${GRIS:-}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

echo -e "${VERDE}═════════════════════════════════════════════���════════════════════════════════════════════════════════${RESET}"
echo -e "${VERDE}Comando para verificar: ./scripts/check-exitprice.sh${RESET}"
echo -e "${VERDE}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"