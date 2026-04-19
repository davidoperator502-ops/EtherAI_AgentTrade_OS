#!/bin/bash
# ETHERAI TRADE HISTORY & FEE SIMULATOR - FIXED VERSION

C_CYAN='\033[0;36m'; C_GREN='\033[0;32m'; C_RED='\033[0;31m'; C_WHT='\033[1;37m'; C_GRAY='\033[1;30m'; NC='\033[0m'

BAL=$(redis-cli GET "portfolio:balance" 2>/dev/null || echo "100")
PNL=$(redis-cli GET "portfolio:paper_pnl" 2>/dev/null || echo "0")
TOTAL_TRADES=$(redis-cli KEYS "order:trade-closed-*" 2>/dev/null | wc -l)

WINS=0
LOSSES=0
TOTAL_FEES=0

clear
echo -e "${C_CYAN}╔════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${C_CYAN}║${NC}             ${C_WHT}ETHERAI TRADE HISTORY & FEE SIMULATOR${NC}                  ${C_CYAN}║${NC}"
echo -e "${C_CYAN}╚════════════════════════════════════════════════════════════════════╝${NC}"

echo -e "\n${C_GRAY}■ 1. REPORTE DE TESORERÍA (SIMULACIÓN DE \$100)${NC}"
echo -e "------------------------------------------------------------------"
echo -e "   💵 Balance Actual : ${C_WHT}\$${BAL} USD${NC}"
echo -e "   📈 PnL Bruto      : ${C_WHT}\$${PNL} USD${NC}"

if [ "$TOTAL_TRADES" -eq 0 ]; then
    echo -e "\n${C_RED}⚠️ No hay operaciones cerradas aún. El Kraken está cazando...${NC}"
    exit 0
fi

echo -e "\n${C_GRAY}■ 2. HISTORIAL DE OPERACIONES (DESCONTANDO COMISIONES 0.1%)${NC}"
echo -e "------------------------------------------------------------------"
printf "${C_WHT}%-12s %-12s %-12s %-12s %-12s %-12s %-10s${NC}\n" "Símbolo" "Entrada" "Salida" "PnL Bruto" "Comisión" "PnL Neto" "Resultado"
echo "------------------------------------------------------------------"

for key in $(redis-cli KEYS "order:trade-closed-*" 2>/dev/null); do
    DATA=$(redis-cli GET "$key" 2>/dev/null)
    if [ -z "$DATA" ]; then continue; fi
    
    SYM=$(echo "$DATA" | jq -r '.symbol' 2>/dev/null)
    ENTRY=$(echo "$DATA" | jq -r '.entryPrice' 2>/dev/null)
    EXIT=$(echo "$DATA" | jq -r '.exitPrice' 2>/dev/null)
    RAW_PNL=$(echo "$DATA" | jq -r '.pnl' 2>/dev/null)
    SIDE=$(echo "$DATA" | jq -r '.side' 2>/dev/null)
    SIZE=$(echo "$DATA" | jq -r '.size' 2>/dev/null)
    
    if [ "$SIDE" = "null" ] || [ -z "$SIDE" ]; then continue; fi
    
    # Calculate 0.1% fee (0.05% entry + 0.05% exit)
    FEE=$(awk -v e="$ENTRY" -v s="$SIZE" 'BEGIN { if(e>0 && s>0) printf "%.6f", e * s * 0.001; else print "0" }')
    
    TOTAL_FEES=$(awk -v t="$TOTAL_FEES" -v f="$FEE" 'BEGIN { printf "%.6f", t + f }')
    
    # Net PnL = Gross PnL - Fee
    NET_PNL=$(awk -v r="$RAW_PNL" -v f="$FEE" 'BEGIN { printf "%.6f", r - f }')
    
    # Determine WIN/LOSS
    IS_WIN=$(awk -v n="$NET_PNL" 'BEGIN { if(n > 0) print 1; else print 0 }')
    
    if [ "$IS_WIN" -eq 1 ]; then
        RES="${C_GREN}VICTORIA${NC}"
        COLOR=$C_GREN
        WINS=$((WINS+1))
    else
        RES="${C_RED}DERROTA${NC}"
        COLOR=$C_RED
        LOSSES=$((LOSSES+1))
    fi

    printf "%-12s %-12.6f %-12.6f %-12.2f %-12.6f ${COLOR}%-12.2f${NC} %-10s\n" "$SYM" "$ENTRY" "$EXIT" "$RAW_PNL" "$FEE" "$NET_PNL" "$RES"
done

# Calculate Win Rate
if [ $((WINS + LOSSES)) -gt 0 ]; then
    WIN_RATE=$(awk -v w="$WINS" -v t=$((WINS + LOSSES)) 'BEGIN { printf "%.1f", (w/t)*100 }')
else
    WIN_RATE="0.0"
fi

echo -e "\n${C_GRAY}■ 3. MÉTRICAS DE RENDIMIENTO REAL${NC}"
echo -e "------------------------------------------------------------------"
echo -e "   🎯 Win Rate Total : ${C_WHT}${WIN_RATE}%${NC} (${WINS} Ganadas / ${LOSSES} Perdidas)"
echo -e "   💸 Comisiones (0.1%): ${C_RED}\$${TOTAL_FEES} USD${NC} a Binance"
echo -e "======================================================================"