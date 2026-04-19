#!/bin/bash
# ETHERAI OMNI-RADAR v5.0 - SURVEILLANCE & ASSET DEPTH

C_CYAN='\033[0;36m'; C_PURP='\033[0;35m'; C_GREN='\033[0;32m'; C_RED='\033[0;31m'
C_WHT='\033[1;37m'; C_GRAY='\033[1;30m'; C_GOLD='\033[0;33m'; NC='\033[0m'

# Extracción de profundidad del mercado (El Universo de Activos)
TOTAL_PRICES=$(redis-cli KEYS "current_price:*" 2>/dev/null | wc -l)
TOTAL_SIGNALS=$(redis-cli KEYS "signal_direction:*" 2>/dev/null | wc -l)
TOTAL_HOTSCORE=$(redis-cli KEYS "hotscore:*" 2>/dev/null | wc -l)

# Tesorería
BAL=$(redis-cli GET "portfolio:balance" 2>/dev/null || echo "1000")
TRADES_OPEN=$(redis-cli SCARD "executor:paper:open_trades" 2>/dev/null || echo "0")

clear
echo -e "${C_CYAN}╔════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${C_CYAN}║${NC}             ${C_WHT}ETHERAI OMNI-RADAR v5.0 - DEEP SURVEILLANCE${NC}            ${C_CYAN}║${NC}"
echo -e "${C_CYAN}╚════════════════════════════════════════════════════════════════════╝${NC}"

echo -e "\n${C_GRAY}■ 1. PROFUNDIDAD DEL ENJAMBRE (COBERTURA DE MERCADO)${NC}"
echo -e "------------------------------------------------------------------"
echo -e "   ${C_PURP}👁️${NC} Tickers en Radar Vivo : ${C_WHT}${TOTAL_PRICES} activos actualizándose por ms${NC}"
echo -e "   ${C_PURP}🎯${NC} Señales Calculadas    : ${C_WHT}${TOTAL_SIGNALS} direcciones mapeadas${NC}"
echo -e "   ${C_PURP}🔥${NC} Hotscores Activos     : ${C_WHT}${TOTAL_HOTSCORE} métricas de volatilidad${NC}"

if [ "$TOTAL_PRICES" -ge 200 ]; then
    echo -e "   ${C_GREN}✅ VERIFICADO: El Scout está devorando >200 activos simultáneos.${NC}"
else
    echo -e "   ${C_RED}⚠️ ALERTA: Cobertura parcial del mercado detectada.${NC}"
fi

echo -e "\n${C_GRAY}■ 2. RADIOGRAFÍA DE TRADES ACTIVOS (PNL NO REALIZADO)${NC}"
echo -e "------------------------------------------------------------------"
echo -e "${C_WHT}Símbolo      Lado   Entrada       Actual        Gap %${NC}"
redis-cli KEYS "order:trade-*" 2>/dev/null | grep -v "closed" | head -n 5 | while read key; do
    DATA=$(redis-cli GET "$key")
    SYM=$(echo $DATA | jq -r '.symbol')
    SIDE=$(echo $DATA | jq -r '.side')
    ENTRY=$(echo $DATA | jq -r '.entryPrice')
    CURR=$(redis-cli GET "current_price:$SYM" 2>/dev/null || echo "$ENTRY")

    # Calcular diferencia porcentual real
    DIFF_PCT=$(awk -v e="$ENTRY" -v c="$CURR" 'BEGIN { if(e>0) printf "%.3f", ((c-e)/e)*100; else print "0.00" }')
    
    COLOR=$C_GREN
    # Si es SHORT (sell), una caída de precio (negativo) es ganancia
    if [ "$SIDE" = "sell" ]; then
        [ $(echo "$DIFF_PCT > 0" | bc -l) -eq 1 ] && COLOR=$C_RED
    else
        [ $(echo "$DIFF_PCT < 0" | bc -l) -eq 1 ] && COLOR=$C_RED
    fi

    printf " %-12s %-6s %-13.6f %-13.6f ${COLOR}%+7.3f%%${NC}\n" "$SYM" "$SIDE" "$ENTRY" "$CURR" "$DIFF_PCT"
done

echo -e "\n${C_GRAY}■ 3. TOP 3 ACTIVOS MÁS VOLÁTILES (PRÓXIMAS VÍCTIMAS)${NC}"
echo -e "------------------------------------------------------------------"
redis-cli KEYS "hotscore:*" | head -n 3 | while read key; do
     SCORE=$(redis-cli GET "$key")
     SYM=${key#*:}
     printf "   🔥 %-12s : Cuantificación de Riesgo -> ${C_GOLD}%s${NC}\n" "$SYM" "$SCORE"
done

echo -e "\n${C_GRAY}------------------------------------------------------------------${NC}"
echo -e " ${C_CYAN}📡${NC} Bóveda: \$${BAL} | Operaciones: ${TRADES_OPEN}/5 | $(date '+%H:%M:%S')"