#!/bin/bash
# scripts/pnl-engine.sh - Forensic PNL Engine
# Calcula PnL desde trades con exitPrice

VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
CYAN='\033[0;36m'
RESET='\033[0m'

echo -e "${CYAN}╔════════════════════════════════════════════════════════════════════════════════════╗${RESET}"
echo -e "${CYAN}║              ETHERAI AGENTTRADE OS - FORENSIC PNL ENGINE                        ║${RESET}"
echo -e "${CYAN}╚════════════════════════════════════════════════════════════════════════════════════╝${RESET}"
echo ""

TOTAL_PNL=0
WIN_COUNT=0
LOSS_COUNT=0
TRADE_COUNT=0

echo -e "${AMARILLO}🔍 Analizando trades con exitPrice...${RESET}"
echo ""

for key in $(redis-cli KEYS "order:trade-*" 2>/dev/null); do
    trade_data=$(redis-cli GET "$key" 2>/dev/null)
    
    exit_price=$(echo "$trade_data" | grep -o '"exitPrice":[0-9.]*' | head -1 | cut -d':' -f2 | tr -d ',')
    entry_price=$(echo "$trade_data" | grep -o '"entryPrice":[0-9.]*' | head -1 | cut -d':' -f2 | tr -d ',')
    side=$(echo "$trade_data" | grep -o '"side":"[^"]*"' | head -1 | cut -d'"' -f4)
    size=$(echo "$trade_data" | grep -o '"size":[0-9.]*' | head -1 | cut -d':' -f2 | tr -d ',')
    
    if [ -n "$exit_price" ] && [ -n "$entry_price" ]; then
        if [ "$side" = "buy" ]; then
            pnl=$(echo "scale=2; ($exit_price - $entry_price) * $size" | bc 2>/dev/null)
        elif [ "$side" = "sell" ]; then
            pnl=$(echo "scale=2; ($entry_price - $exit_price) * $size" | bc 2>/dev/null)
        else
            pnl="0"
        fi
        
        pnl=$(echo "$pnl" | tr -d '[:space:]')
        
        if [ -n "$pnl" ] && [ "$pnl" != "0" ]; then
            TOTAL_PNL=$(echo "scale=2; $TOTAL_PNL + $pnl" | bc 2>/dev/null)
            TRADE_COUNT=$((TRADE_COUNT + 1))
            
            if (( $(echo "$pnl > 0" | bc -l 2>/dev/null || echo 0) )); then
                WIN_COUNT=$((WIN_COUNT + 1))
            else
                LOSS_COUNT=$((LOSS_COUNT + 1))
            fi
        fi
    fi
done 2>/dev/null

CAPITAL=$(redis-cli GET "capital:allocation" 2>/dev/null || echo "1000")

echo -e "${CYAN}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${CYAN}│ 📊 RESULTADOS FORENSIC PNL ${RESET}                            │${RESET}"
echo -e "${CYAN}├─────────────────────────────────────────────────────┤${RESET}"
echo -e "│ ${AMARILLO}Capital inicial${RESET}: \$$CAPITAL USD"
echo -e "│ ${AMARILLO}Trades cerrados${RESET}: $TRADE_COUNT"
echo -e "│ ${AMARILLO}Victorias${RESET}: $WIN_COUNT"
echo -e "${ROJO}Derrotas${RESET}: $LOSS_COUNT"

if [ -n "$TOTAL_PNL" ] && [ "$TOTAL_PNL" != "0" ] && [ "$TOTAL_PNL" != "." ]; then
    if (( $(echo "$TOTAL_PNL > 0" | bc -l 2>/dev/null || echo 0) )); then
        echo -e "│ ${VERDE}PNL NETO${RESET}: +\$$TOTAL_PNL USD"
        RENDIMIENTO=$(echo "scale=2; ($TOTAL_PNL / $CAPITAL) * 100" | bc -l 2>/dev/null)
        echo -e "│ ${VERDE}Rendimiento${RESET}: +${RENDIMIENTO}%"
    else
        echo -e "│ ${ROJO}PNL NETO${RESET}: \$$TOTAL_PNL USD"
        RENDIMIENTO=$(echo "scale=2; ($TOTAL_PNL / $CAPITAL) * 100" | bc -l 2>/dev/null)
        echo -e "│ ${ROJO}Rendimiento${RESET}: ${RENDIMIENTO}%"
    fi
else
    echo -e "│ ${AMARILLO}PNL NETO${RESET}: \$0.00 (sin trades cerrados)"
    echo -e "│ ${AMARILLO}Rendimiento${RESET}: 0%"
fi

WIN_RATE=0
if [ $TRADE_COUNT -gt 0 ]; then
    WIN_RATE=$(echo "scale=1; ($WIN_COUNT * 100) / $TRADE_COUNT" | bc -l 2>/dev/null)
fi
echo -e "│ ${CYAN}Win Rate${RESET}: ${WIN_RATE}%"
echo -e "${CYAN}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

TRADES_CON_EXIT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"exitPrice"' || echo 0)
TRADES_SIN_EXIT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
TRADES_SIN_EXIT=$((TRADES_SIN_EXIT - TRADES_CON_EXIT))

echo -e "${AMARILLO}📈 Distribución de trades:${RESET}"
echo -e "│ Con exitPrice: $TRADES_CON_EXIT"
echo -e "│ Sin exitPrice: $TRADES_SIN_EXIT"
echo ""

TRADE_KEYS=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
echo -e "${AMARILLO}📋 Estado total:${RESET}"
echo -e "│ Total order:trade-* keys: $TRADE_KEYS"
echo ""

EXIT_PERCENT=0
if [ $TRADE_KEYS -gt 0 ]; then
    EXIT_PERCENT=$(echo "scale=1; ($TRADES_CON_EXIT * 100) / $TRADE_KEYS" | bc -l 2>/dev/null)
fi
echo -e "${CYAN}📊 Porcentaje con exitPrice: ${EXIT_PERCENT}%${RESET}"
echo ""

echo -e "${AMARILLO}⚠️ ACCIÓN REQUERIDA:${RESET}"
echo -e "Para calcular PnL real, los trades necesitan exitPrice."
echo -e "Ejecutar en executorAgent.js:"
echo -e "  await redis.set(orderKey, JSON.stringify({...trade, exitPrice, pnl}))"
echo ""

echo -e "${VERDE}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"