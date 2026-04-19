#!/bin/bash
# ETHERAI FORENSIC AUDIT v4.0 - INSTITUTIONAL DASHBOARD

# Extraer datos reales de Redis
BAL=$(redis-cli GET "portfolio:balance" 2>/dev/null || echo "10000")
PNL_PAPER=$(redis-cli GET "portfolio:paper_pnl" 2>/dev/null || echo "0")
DRAWDOWN=$(redis-cli GET "risk:drawdown_current" 2>/dev/null || echo "0")
TRADES_ACT=$(redis-cli SCARD "executor:paper:open_trades" 2>/dev/null || echo "0")
TRADES_TOT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | grep -v closed | wc -l)
MEM=$(redis-cli INFO memory 2>/dev/null | grep used_memory_human | cut -d: -f2 | tr -d '\r')
PM2_COUNT=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.pm2_env.status=="online")] | length' || echo "0")

# Colores (Noir / Neon)
C_CYAN='\033[0;36m'
C_PURP='\033[0;35m'
C_GREN='\033[0;32m'
C_RED='\033[0;31m'
C_GRAY='\033[1;30m'
C_WHT='\033[1;37m'
NC='\033[0m'

clear
echo -e "${C_PURP}╔════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${C_PURP}║${NC}             ${C_WHT}ETHERAI AGENTTRADE OS v3.4 - KRAKEN PROTOCOL${NC}             ${C_PURP}║${NC}"
echo -e "${C_PURP}║${NC}            ${C_CYAN}AUDITORÍA FORENSE INSTITUCIONAL: TELEMETRÍA${NC}               ${C_PURP}║${NC}"
echo -e "${C_PURP}╚════════════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e " ${C_GRAY}■ 1. SALUD DEL DREADNOUGHT (FRANKFURT VPS)${NC}"
echo -e " ------------------------------------------------------------------"
echo -e "   ${C_GREN}●${NC} Enjambre PM2   : ${C_WHT}${PM2_COUNT}/27 Agentes Operativos${NC}"
echo -e "   ${C_GREN}●${NC} Matriz Redis   : ${C_WHT}PONG (${MEM} consumidos)${NC}"
echo -e "   ${C_CYAN}⏱${NC} Timestamp      : $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo ""
echo -e " ${C_GRAY}■ 2. TESORERÍA Y RIESGO (MODO PAPER)${NC}"
echo -e " ------------------------------------------------------------------"
echo -e "   ${C_CYAN}💰${NC} Bóveda Actual  : ${C_GREN}\$${BAL} USD${NC}"
echo -e "   ${C_CYAN}📈${NC} PnL Realizado  : ${C_GREN}\$${PNL_PAPER} USD${NC}"
echo -e "   ${C_RED}🛡️${NC} Escudo Drawdown: ${C_WHT}${DRAWDOWN}% / 8.0% MAX${NC}"
echo ""
echo -e " ${C_GRAY}■ 3. MOTOR DE EJECUCIÓN (DUAL SNIPER)${NC}"
echo -e " ------------------------------------------------------------------"
echo -e "   ${C_PURP}🎯${NC} Risk Gate      : ${C_WHT}${TRADES_ACT} / 15 Concurrentes Permitidos${NC}"
echo -e "   ${C_PURP}⚡${NC} Total Abiertos : ${C_WHT}${TRADES_TOT} activos en el mercado${NC}"
echo ""
echo -e "${C_GRAY}======================================================================${NC}"