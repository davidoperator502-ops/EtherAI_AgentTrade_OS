#!/bin/bash
# scripts/forensic-pnl.sh - Dashboard PnL en tiempo real
# Muestra PnL desde Redis

VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
CYAN='\033[0;36m'
RESET='\033[0m'

clear

echo -e "${CYAN}╔════════════════════════════════════════════════════════════════════════════════════╗${RESET}"
echo -e "${CYAN}║         ETHERAI AGENTTRADE OS - FORENSIC PNL DASHBOARD                         ║${RESET}"
echo -e "${CYAN}║                      EXIT ORACLE ACTIVO                                   ║${RESET}"
echo -e "${CYAN}╚════════════════════════════════════════════════════════════════════════════════════╝${RESET}"
echo ""

PAPER_PNL=$(redis-cli GET "portfolio:paper_pnl" 2>/dev/null || echo "0")
LIVE_PNL=$(redis-cli GET "portfolio:realized_pnl" 2>/dev/null || echo "0")
CAPITAL=$(redis-cli GET "capital:allocation" 2>/dev/null || echo "1000")

echo -e "${VERDE}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${VERDE}│ 💰 RESUMEN DE PnL ${RESET}                                                                     │${RESET}"
echo -e "${VERDE}├─────────────────────────────────────────────────────┤${RESET}"
echo -e "│ ${AMARILLO}Capital${RESET}: \$$CAPITAL USD"
echo -e "│ ${CYAN}Paper PnL${RESET}: \$$PAPER_PNL USD"
echo -e "│ ${ROJO}Live PnL${RESET}: \$$LIVE_PNL USD"

TOTAL_PNL=$(echo "$PAPER_PNL + $LIVE_PNL" | bc 2>/dev/null || echo "0")

if (( $(echo "$TOTAL_PNL > 0" | bc -l 2>/dev/null || echo 0) )); then
    echo -e "│ ${VERDE}TOTAL${RESET}: +\$$TOTAL_PNL USD"
    PCT=$(echo "scale=2; ($TOTAL_PNL / $CAPITAL) * 100" | bc -l 2>/dev/null || echo 0)
    echo -e "│ ${VERDE}Rendimiento${RESET}: +${PCT}%"
elif (( $(echo "$TOTAL_PNL < 0" | bc -l 2>/dev/null || echo 0) )); then
    echo -e "│ ${ROJO}TOTAL${RESET}: \$$TOTAL_PNL USD"
    PCT=$(echo "scale=2; ($TOTAL_PNL / $CAPITAL) * 100" | bc -l 2>/dev/null || echo 0)
    echo -e "│ ${ROJO}Rendimiento${RESET}: ${PCT}%"
else
    echo -e "│ Total: \$0.00 (sin trades cerrados)"
fi

echo -e "${VERDE}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

TRADES_CERRADOS=$(redis-cli KEYS "order:trade-closed-*" 2>/dev/null | wc -l | tr -d '[:space:]')
TRADES_ABIERTOS=$(redis-cli KEYS "order:trade-*" 2>/dev/null | grep -v "closed" | wc -l | tr -d '[:space:]')

echo -e "${AMARILLO}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${AMARILLO}│ 📊 ESTADO DE TRADES ${RESET}                                                                     │${RESET}"
echo -e "${AMARILLO}├─────────────────────────────────────────────────────┤${RESET}"
echo -e "│ Trades abiertos: ${TRADES_ABIERTOS:-0}"
echo -e "│ Trades cerrados: ${TRADES_CERRADOS:-0}"
echo -e "${AMARILLO}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

echo -e "${CYAN}┌─────────────────────────────────────────────────────┐${RESET}"
echo -e "${CYAN}│ 📈 ÚLTIMOS 5 TRADES CERRADOS ${RESET}                                                              │${RESET}"
echo -e "${CYAN}├─────────────────────────────────────────────────────┤${RESET}"

for key in $(redis-cli KEYS "order:trade-closed-*" 2>/dev/null | sort -t'-' -k3 -n -r | head -5); do
    trade=$(redis-cli GET "$key" 2>/dev/null)
    if [ -n "$trade" ]; then
        symbol=$(echo "$trade" | grep -o '"symbol":"[^"]*"' | head -1 | cut -d'"' -f4)
        pnl=$(echo "$trade" | grep -o '"pnl":[0-9.-]*' | head -1 | cut -d':' -f2)
        reason=$(echo "$trade" | grep -o '"exitReason":"[^"]*"' | head -1 | cut -d'"' -f4)
        
        pnl=${pnl:-0}
        reason=${reason:-N/A}
        
        if (( $(echo "$pnl > 0" | bc -l 2>/dev/null || echo 0) )); then
            pnl_color=$VERDE
            pnl_str="+\$$pnl"
        elif (( $(echo "$pnl < 0" | bc -l 2>/dev/null || echo 0) )); then
            pnl_color=$ROJO
            pnl_str="-\$${pnl#-}"
        else
            pnl_color=$AMARILLO
            pnl_str="$0"
        fi
        
        printf "│ %-10s | ${pnl_color}%-12s${RESET} | %-12s\n" "$symbol" "$pnl_str" "$reason"
    fi
done

echo -e "${CYAN}└─────────────────────────────────────────────────────┘${RESET}"
echo ""

echo -e "${GRIS:-}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"
echo -e "${GRIS:-}Comandos: ${CYAN}./scripts/forensic-pnl.sh${GRIS:-} (refresca) | ${CYAN}Ctrl+C${GRIS:-} salir${RESET}"
echo -e "${GRIS:-}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"