#!/bin/bash
# scripts/monitor-swarm.sh - Monitor swarm con dashboard visual
# EtherAI AgentTrade OS v3.4 - Operación: Kraken Protocol

VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
AZUL='\033[0;34m'
CYAN='\033[0;36m'
RESET='\033[0m'
NEGRITA='\033[1m'
MAGENTA='\033[0;35m'

MODE="full"
ALERTS="none"

while [[ $# -gt 0 ]]; do
    case $1 in
        --mode=*) MODE="${1#*=}";;
        --alerts=*) ALERTS="${1#*=}";;
        --shorts-only) MODE="shorts";;
    esac
    shift
done

KRAKEN_MODE=false
if [ "$MODE" = "kraken" ]; then
    KRAKEN_MODE=true
    MODE="full"
fi

while true; do
    clear
    
    if [ "$KRAKEN_MODE" = true ]; then
        echo -e "${MAGENTA}${NEGRITA}"
        echo "╔══════════════════════════════════════════════════════════════════════════════════════╗"
        echo "║         🐙 ETHERAI AGENTTRADE OS v3.4 - KRAKEN PROTOCOL 🐙                         ║"
        echo "║              OMNI-SNIPER SWARM | 282 ACTIVOS | MODO CAZA TOTAL                    ║"
        echo "╚══════════════════════════════════════════════════════════════════════════════════════╝${RESET}"
    else
        echo -e "${NEGRITA}${AZUL}"
        echo "╔══════════════════════════════════════════════════════════════════════════════════════╗"
        echo "║         ETHERAI AGENTTRADE OS v3.0 - CAZADOR SILENCIOSO                       ║"
        echo "║              MODO: DUAL SNIPER + SWARM AUTÓNOMO                                 ║"
        echo "╚══════════════════════════════════════════════════════════════════════════════════════╝${RESET}"
    fi
    echo ""
    
    CAPITAL=$(redis-cli GET "capital:allocation" 2>/dev/null || echo "1000")
    MODE_STR=$(redis-cli GET "capital:mode" 2>/dev/null || echo "paper_only")
    MAX_DD=$(redis-cli GET "risk:max_drawdown" 2>/dev/null || echo "8.0")
    REALIZED_PNL=$(redis-cli GET "portfolio:realized_pnl" 2>/dev/null || echo "0")
    KRAKEN_ENABLED=$(redis-cli GET "kraken:enabled" 2>/dev/null || echo "false")
    
    echo -e "${CYAN}┌─────────────────────────────────────────────────────┐${RESET}"
    echo -e "${CYAN}│ ${NEGRITA}ESTADO DE LA BÓVEDA ${RESET}                                                                     │${RESET}"
    echo -e "${CYAN}├─────────────────────────────────────────────────────┤${RESET}"
    echo -e "│ ${VERDE}💰 Capital Simulado${RESET}: \$$CAPITAL USD"
    echo -e "│ ${AMARILLO}📋 Modo${RESET}: $MODE_STR"
    echo -e "│ ${AMARILLO}📉 Max Drawdown${RESET}: ${MAX_DD}%"
    if [ "$KRAKEN_MODE" = true ]; then
        if (( $(echo "$REALIZED_PNL > 0" | bc -l 2>/dev/null || echo 0) )); then
            echo -e "│ ${VERDE}💎 PnL Realizado${RESET}: +\$$REALIZED_PNL"
        else
            echo -e "│ ${ROJO}💎 PnL Realizado${RESET}: \$$REALIZED_PNL"
        fi
        echo -e "│ ${MAGENTA}🐙 Kraken Mode${RESET}: $KRAKEN_ENABLED"
    fi
    echo -e "${CYAN}└─────────────────────────────────────────────────────┘${RESET}"
    echo ""
    
    REDIS_STATUS=$(redis-cli ping 2>/dev/null || echo "OFFLINE")
    AGENT_COUNT=$(pm2 jlist 2>/dev/null | jq '.[] | select(.name | startswith("EtherAI")) | .pm2_env.status' 2>/dev/null | grep -c online || echo "0")
    CONCURRENT_TRADES=$(redis-cli GET "trades:concurrent" 2>/dev/null || echo "0")
    MAX_CONCURRENT=$(redis-cli GET "trades:max_concurrent" 2>/dev/null || echo "15")
    
    echo -e "${VERDE}┌─────────────────────────────────────────────────────┐${RESET}"
    echo -e "${VERDE}│ ${NEGRITA}ESTADO DEL ENJAMBRE ${RESET}                                                                     │${RESET}"
    echo -e "${VERDE}├─────────────────────────────────────────────────────┤${RESET}"
    echo -e "│ ${VERDE}🔗 Redis${RESET}: $REDIS_STATUS"
    echo -e "│ ${VERDE}🐝 Agentes activos${RESET}: $AGENT_COUNT/27"
    echo -e "│ ${VERDE}📅 $(date '+%Y-%m-%d %H:%M:%S')${RESET}"
    if [ "$KRAKEN_MODE" = true ]; then
        echo -e "│ ${MAGENTA}🔥 Trades Concurrentes${RESET}: $CONCURRENT_TRADES / $MAX_CONCURRENT"
    fi
    echo -e "${VERDE}└─────────────────────────────────────────────────────┘${RESET}"
    echo ""
    
    TRADE_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
    LIVE_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"executionMode":"LIVE"' || echo 0)
    PAPER_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"executionMode":"PAPER"' || echo 0)
    SHORTS_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"side":"sell"' || echo 0)
    
    echo -e "${ROJO}┌─────────────────────────────────────────────────────┐${RESET}"
    echo -e "${ROJO}│ ${NEGRITA}DETECCIÓN DE SHORT (LADO OSCURO) ${RESET}                                                          │${RESET}"
    echo -e "${ROJO}├─────────────────────────────────────────────────────┤${RESET}"
    echo -e "│ ${ROJO}📊 Total trades${RESET}: $TRADE_COUNT"
    echo -e "│ ${ROJO}📈 LONG (buy)${RESET}: $((TRADE_COUNT - SHORTS_COUNT))"
    echo -e "│ ${ROJO}📉 SHORT (sell)${RESET}: $SHORTS_COUNT"
    echo -e "│ ${AMARILLO}🔫 Modo LIVE${RESET}: $LIVE_COUNT | ${VERDE}📝 Modo PAPER${RESET}: $PAPER_COUNT"
    echo -e "${ROJO}└─────────────────────────────────────────────────────┘${RESET}"
    echo ""
    
    if [ "$MODE" = "full" ] || [ "$MODE" = "shorts" ]; then
        echo -e "${AMARILLO}┌─────────────────────────────────────────────────────┐${RESET}"
        echo -e "${AMARILLO}│ ${NEGRITA}últimos 5 SEñALES DETECTADAS ${RESET}                                                                  │${RESET}"
        echo -e "${AMARILLO}├─────────────────────────────────────────────────────┤${RESET}"
        
        for key in $(redis-cli KEYS "order:trade-*" 2>/dev/null | sort -t'-' -k2 -n -r | head -5); do
            trade=$(redis-cli GET "$key" 2>/dev/null)
            if [ -n "$trade" ]; then
                symbol=$(echo "$trade" | grep -o '"symbol":"[^"]*"' | head -1 | cut -d'"' -f4)
                side=$(echo "$trade" | grep -o '"side":"[^"]*"' | head -1 | cut -d'"' -f4)
                entry=$(echo "$trade" | grep -o '"entryPrice":[0-9.]*' | head -1 | cut -d':' -f2 | cut -d',' -f1)
                exec=$(echo "$trade" | grep -o '"executionMode":"[^"]*"' | cut -d'"' -f4)
                
                symbol=${symbol:-N/A}
                side=${side:-N/A}
                entry=${entry:-0}
                exec=${exec:-N/A}
                
                if [ "$side" = "sell" ]; then
                    color=$ROJO
                    emoji="📉"
                else
                    color=$VERDE
                    emoji="📈"
                fi
                
                printf "│ ${color}%-10s${RESET} | %-6s | %-12s | %-6s\n" "$symbol" "$emoji" "$entry" "$exec"
            fi
        done
        
        echo -e "${AMARILLO}└────────────────────────��────────────────────────────┘${RESET}"
        echo ""
    fi
    
    FEAR_GREED=$(redis-cli GET "macro:fear_greed_index" 2>/dev/null || echo "N/A")
    REGIME=$(redis-cli GET "volatility:regime:BTCUSDT" 2>/dev/null | grep -o '"regime":"[^"]*"' | cut -d'"' -f4 || echo "N/A")
    
    echo -e "${GRIS:-}┌─────────────────────────────────────────────────────┐${RESET}"
    echo -e "${GRIS:-}│ ${NEGRITA}SITUACIÓN DEL MERCADO ${RESET}                                                                     │${RESET}"
    echo -e "${GRIS:-}├─────────────────────────────────────────────────────┤${RESET}"
    echo -e "│ ${AMARILLO}😱 Fear & Greed Index${RESET}: $FEAR_GREED"
    echo -e "│ ${AMARILLO}🎭 Volatility Regime${RESET}: $REGIME"
    echo -e "${GRIS:-}└─────────────────────────────────────────────────────┘${RESET}"
    echo ""
    
    echo -e "${GRIS:-}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"
    echo -e "${GRIS:-}Comandos: ${CYAN}Ctrl+C${GRIS:-} salir | ${CYAN}./scripts/forensic-audit.sh${GRIS:-} auditoría | ${CYAN}pm2 status${GRIS:-} agentes${RESET}"
    echo -e "${GRIS:-}══════════════════════════════════════════════════════════════════════════════════════════════════════${RESET}"
    
    sleep 3
done