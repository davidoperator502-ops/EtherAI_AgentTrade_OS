#!/bin/bash
# ETHERAI ADVANCED AUDIT v4.5 - DEEP DATA & HISTORY

# Colores
C_CYAN='\033[0;36m'; C_PURP='\033[0;35m'; C_GREN='\033[0;32m'; C_RED='\033[0;31m'
C_WHT='\033[1;37m'; C_GRAY='\033[1;30m'; C_GOLD='\033[0;33m'; NC='\033[0m'

# Recuperación de Datos
BAL=$(redis-cli GET "portfolio:balance")
INITIAL=$(redis-cli GET "portfolio:initial_balance")
PNL=$(redis-cli GET "portfolio:paper_pnl")
TRADES_OPEN=$(redis-cli SCARD "executor:paper:open_trades")
CLOSED_KEYS=$(redis-cli KEYS "order:trade-closed-*" | wc -l)

clear
echo -e "${C_GOLD}╔════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${C_GOLD}║${NC}               ${C_WHT}ETHERAI AGENTTRADE OS - DEEP MATRIX${NC}                  ${C_GOLD}║${NC}"
echo -e "${C_GOLD}╚════════════════════════════════════════════════════════════════════╝${NC}"

echo -e "\n${C_GRAY}■ 1. MÉTRICAS DE CAPITAL (BÓVEDA: \$${INITIAL})${NC}"
echo -e "------------------------------------------------------------------"
echo -e "   ${C_CYAN}💵${NC} Balance Neto  : ${C_WHT}\$${BAL}${NC}"
echo -e "   ${C_CYAN}📊${NC} PnL Acumulado : ${C_GREN}\$${PNL}${NC}"
echo -e "   ${C_CYAN}🔄${NC} Trades Abiertos: ${C_WHT}${TRADES_OPEN}${NC}"

echo -e "\n${C_GRAY}■ 2. HISTORIAL DE OPERACIONES CERRADAS (${CLOSED_KEYS})${NC}"
echo -e "------------------------------------------------------------------"
echo -e "${C_WHT}Símbolo    Lado    Entrada    Salida     PnL        Razón${NC}"

# Extraer y formatear los últimos 10 trades cerrados
redis-cli KEYS "order:trade-closed-*" | head -n 10 | while read key; do
    DATA=$(redis-cli GET "$key")
    SYM=$(echo $DATA | jq -r '.symbol')
    SIDE=$(echo $DATA | jq -r '.side')
    ENTRY=$(echo $DATA | jq -r '.entryPrice')
    EXIT=$(echo $DATA | jq -r '.exitPrice')
    TPNL=$(echo $DATA | jq -r '.pnl')
    REASON=$(echo $DATA | jq -r '.exitReason')
    
    COLOR=$C_GREN; [ $(echo "$TPNL < 0" | bc -l) -eq 1 ] && COLOR=$C_RED
    
    printf " %-10s %-7s %-10.4f %-10.4f ${COLOR}%-10.2f${NC} %-12s\n" \
           "$SYM" "$SIDE" "$ENTRY" "$EXIT" "$TPNL" "$REASON"
done

echo -e "\n${C_GRAY}------------------------------------------------------------------${NC}"
echo -e " ${C_PURP}⚡${NC} Frankfurt Node Status: ${C_GREN}ACTIVO${NC} | ${C_CYAN}$(date '+%H:%M:%S')${NC}"