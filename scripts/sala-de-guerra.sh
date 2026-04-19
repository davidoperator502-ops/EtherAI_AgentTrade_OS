#!/bin/bash

# ==============================================================================
# ETHERAI AGENTTRADE OS v5.0 - MIRROR INTELLIGENCE (DUELO CUÁNTICO)
# Modo continuo: ./sala-de-guerra.sh --live
# ==============================================================================

CYAN='\033[0;36m'
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
GRAY='\033[1;30m'
WHITE='\033[1;37m'
MAGENTA='\033[0;35m'
BLINK='\033[5m'
NC='\033[0m'

LIVE_MODE=false
if [ "$1" = "--live" ] || [ "$1" = "-l" ]; then
    LIVE_MODE=true
fi

get_paper_stats() {
    CAPITAL=$(redis-cli get "executor:paper:capital" 2>/dev/null | tr -d '"')
    [ -z "$CAPITAL" ] && CAPITAL="100.00"
    
    PNL=$(redis-cli get "executor:paper:pnl_today" 2>/dev/null | tr -d '"')
    [ -z "$PNL" ] && PNL="0.00"
    
    TRADES_PAPER=$(redis-cli scard "executor:paper:open_trades" 2>/dev/null)
    [ -z "$TRADES_PAPER" ] && TRADES_PAPER=0
    
    DRAWDOWN=$(redis-cli get "executor:paper:max_drawdown_24h" 2>/dev/null | tr -d '"')
    [ -z "$DRAWDOWN" ] && DRAWDOWN="0.0"
    
    echo "$CAPITAL|$PNL|$TRADES_PAPER|$DRAWDOWN"
}

get_live_stats() {
    CAPITAL=$(redis-cli get "executor:live:capital" 2>/dev/null | tr -d '"')
    [ -z "$CAPITAL" ] && CAPITAL="100.00"
    
    PNL=$(redis-cli get "executor:live:pnl_today" 2>/dev/null | tr -d '"')
    [ -z "$PNL" ] && PNL="0.00"
    
    TRADES_LIVE=$(redis-cli scard "executor:live:open_trades" 2>/dev/null)
    [ -z "$TRADES_LIVE" ] && TRADES_LIVE=0
    
    DRAWDOWN=$(redis-cli get "executor:live:max_drawdown_24h" 2>/dev/null | tr -d '"')
    [ -z "$DRAWDOWN" ] && DRAWDOWN="0.0"
    
    SLIPPAGE=$(redis-cli get "executor:live:slippage_today" 2>/dev/null | tr -d '"')
    [ -z "$SLIPPAGE" ] && SLIPPAGE="0.00"
    
    echo "$CAPITAL|$PNL|$TRADES_LIVE|$DRAWDOWN|$SLIPPAGE"
}

get_mirror_health() {
    HEALTH=$(redis-cli get "mirror_intelligence:health_score" 2>/dev/null | tr -d '"')
    [ -z "$HEALTH" ] && HEALTH="100"
    LAST_SYNC=$(redis-cli get "mirror_intelligence:last_sync" 2>/dev/null | tr -d '"')
    [ -z "$LAST_SYNC" ] && LAST_SYNC="0"
    
    NOW=$(date +%s)
    DIFF=$((NOW - LAST_SYNC))
    if [ "$DIFF" -lt 60 ]; then
        SYNC_STATUS="SYNCED"
    else
        SYNC_STATUS="⚠️ DESYNC"
    fi
    
    echo "$HEALTH|$SYNC_STATUS"
}

render() {
    clear
    
    paper_stats=$(get_paper_stats)
    live_stats=$(get_live_stats)
    mirror_health=$(get_mirror_health)
    
    IFS='|' read -r P_CAPITAL P_PNL P_TRADES P_DRAWDOWN <<< "$paper_stats"
    IFS='|' read -r L_CAPITAL L_PNL L_TRADES L_DRAWDOWN L_SLIPPAGE <<< "$live_stats"
    IFS='|' read -r HEALTH SCORE <<< "$mirror_health"
    
    # Calcular diferencia
    DIFF=$(echo "scale=2; $P_CAPITAL - $L_CAPITAL" | bc 2>/dev/null)
    DIFF_PCT=$(echo "scale=2; ($DIFF / $P_CAPITAL) * 100" | bc 2>/dev/null)
    [ -z "$DIFF_PCT" ] && DIFF_PCT="0.00"
    
    # Estado de alerta
    if (( $(echo "$DIFF_PCT > 0.5" | bc -l 2>/dev/null || echo 0) )); then
        ALERT="🔴"
        ALERT_MSG="ALERTA: Diferencia >0.5%"
    elif (( $(echo "$DIFF_PCT < -0.5" | bc -l 2>/dev/null || echo 0) )); then
        ALERT="🔴"
        ALERT_MSG="ALERTA: Diferencia >0.5%"
    else
        ALERT="🟢"
        ALERT_MSG="OK"
    fi
    
    echo -e "${CYAN}╔═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║                         🧬 MIRROR INTELLIGENCE v5.0 - DUELO CUÁNTICO                                        ║${NC}"
    echo -e "${CYAN}╚═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    printf "${WHITE}╔═══════════════════════════════════════════════╦═══════════════════════════════════════════════╦═══════════╗\n"
    printf "${WHITE}║              🟢 PAPEL (Simulación)            ║              🔴 FUEGO REAL (LIVE)               ║           ║\n"
    printf "${WHITE}╠═══════════════════════════════════════════════╬═══════════════════════════════════════════════╬═══════════╣\n"
    printf "${WHITE}║ 💰 Capital:        \$%-14s USD    ║ 💰 Capital:        \$%-14s USD    ║           ║\n" "$P_CAPITAL" "$L_CAPITAL"
    printf "${WHITE}║ 📈 PnL Hoy:        %-14s%%    ║ 📈 PnL Hoy:        %-14s%%    ║           ║\n" "$P_PNL" "$L_PNL"
    printf "${WHITE}║ 🛡️  Trades:         %-3s/3               ║ 🛡️  Trades:         %-3s/3               ║           ║\n" "$P_TRADES" "$L_TRADES"
    printf "${WHITE}║ 📉 Drawdown 24h:   %-14s%%    ║ 📉 Drawdown 24h:   %-14s%%    ║           ║\n" "$P_DRAWDOWN" "$L_DRAWDOWN"
    printf "${WHITE}╚═══════════════════════════════════════════════╩═══════════════════════════════════════════════╩═══════════╝${NC}"
    echo ""
    
    echo -e "${WHITE}════════════════════════════════════════════════════════════════════════════════════════════════════════════════════${NC}"
    printf "${WHITE}%-20s | %-12s | %-12s | %-8s | %-6s\n" "MÉTRICA" "PAPER" "LIVE" "Δ" "ESTADO"
    echo -e "${WHITE}──────────────────────┼──────────────┼──────────────┼─────────┼────────${NC}"
    printf "${WHITE}%-20s | \$%-11s | \$%-11s | %-7s | ${ALERT} %s\n" "Capital Actual" "$P_CAPITAL" "$L_CAPITAL" "${DIFF_PCT}%" "$ALERT_MSG"
    printf "${WHITE}%-20s | %-12s | %-12s | %-8s | ${GREEN}%s\n" "Trades Abiertos" "$P_TRADES/3" "$L_TRADES/3" "0" "OK"
    printf "${WHITE}%-20s | %-14s%% | %-14s%% | %-8s | ${GREEN}%s\n" "PnL Hoy" "$P_PNL" "$L_PNL" "$DIFF_PCT%" "OK"
    printf "${WHITE}%-20s | %-14s%% | %-14s%% | %-8s | ${GREEN}%s\n" "Slippage Hoy" "0.00%" "${L_SLIPPAGE}%" "-" "📉"
    printf "${WHITE}%-20s | %-14s%% | %-14s%% | %-8s | ${GREEN}%s\n" "Drawdown Max" "$P_DRAWDOWN%" "$L_DRAWDOWN%" "0.0%" "🟢"
    printf "${WHITE}%-20s | %-14s | %-14s | %-8s | ${CYAN}%s\n" "Mirror Health" "${HEALTH}%" "${HEALTH}%" "-" "$SCORE"
    echo -e "${WHITE}════════════════════════════════════════════════════════════════════════════════════════════════════════════════════${NC}"
    echo ""
    
    # Alerta de diferencia
    if [ "$ALERT" = "🔴" ]; then
        echo -e "${RED}🚨 ALERTA: Diferencia >0.5% → Recomendación: Reducir leverage temporalmente${NC}"
    fi
    
    echo ""
    echo -e "${WHITE}🎯 SEÑALES EN COLA (Hotscore):${NC}"
    echo -e "${GRAY}───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────${NC}"
    
    HOTSCORES=$(redis-cli keys "hotscore:*" 2>/dev/null | head -5)
    if [ -n "$HOTSCORES" ]; then
        printf "${WHITE}%-10s %-6s %-10s %-10s %-8s${NC}\n" "SÍMBOLO" "SEÑAL" "ENTRY" "SL" "SCORE"
        echo -e "${GRAY}───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────${NC}"
        
        for key in $HOTSCORES; do
            symbol=$(echo "$key" | cut -d':' -f2)
            score=$(redis-cli get "$key" 2>/dev/null | tr -d '"')
            direction=$(redis-cli get "signal_direction:$symbol" 2>/dev/null | tr -d '"')
            entry=$(redis-cli get "signal_entry:$symbol" 2>/dev/null | tr -d '"')
            sl=$(redis-cli get "signal_sl:$symbol" 2>/dev/null | tr -d '"')
            
            [ -z "$direction" ] && direction="UNKNOWN"
            [ -z "$entry" ] && entry="--"
            [ -z "$sl" ] && sl="--"
            
            if [ "$direction" = "sell" ]; then
                dir_color=$RED
                dir_text="SHORT"
            else
                dir_color=$GREEN
                dir_text="LONG"
            fi
            
            printf "  ${CYAN}%-10s${NC} %s%-6s${NC} %-10s %-10s %-8s\n" \
                "$symbol" "$dir_color" "$dir_text" "$entry" "$sl" "${score:-N/A}"
        done
    else
        echo -e "${GRAY}  Sin señales en cola.${NC}"
    fi
    echo ""
    
    echo -e "${WHITE}📊 ÚLTIMAS OPERACIONES CERRADAS:${NC}"
    echo -e "${GRAY}────────────────────────────────────────────────────────────────────────────────────────────────────────���─���────────────${NC}"
    CLOSED=$(redis-cli keys "order:trade-closed-*" 2>/dev/null | head -5)
    for key in $CLOSED; do
        data=$(redis-cli get "$key" 2>/dev/null)
        symbol=$(echo "$data" | grep -o '"symbol":"[^"]*"' | head -1 | cut -d'"' -f4)
        side=$(echo "$data" | grep -o '"side":"[^"]*"' | head -1 | cut -d'"' -f4)
        exit_price=$(echo "$data" | grep -o '"exitPrice":"[^"]*"' | head -1 | cut -d'"' -f4)
        [ -z "$exit_price" ] && exit_price=$(echo "$data" | grep -o '"exitPrice":[0-9.]*' | head -1 | cut -d':' -f2)
        pnl=$(echo "$data" | grep -o '"pnl":"[^"]*"' | head -1 | cut -d'"' -f4)
        [ -z "$pnl" ] && pnl="0"
        
        if [ "$side" = "sell" ]; then
            dir_color=$RED
        else
            dir_color=$GREEN
        fi
        
        printf "  ${CYAN}%-10s${NC} | %s%-6s${NC} | Exit: %s | PnL: %s%s USD${NC}\n" \
            "$symbol" "$dir_color" "$side" "${exit_price:-0}" "$dir_color" "$pnl"
    done

    echo ""
    echo -e "${GRAY}════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}📡 Actualizando cada 3s | Presiona Ctrl+C para salir | ${GREEN}MIRROR INTELLIGENCE v5.0 ACTIVADO${NC}"
}

if [ "$LIVE_MODE" = true ]; then
    while true; do
        render
        sleep 3
    done
else
    render
    echo ""
    echo "💡 Modo continuo: $0 --live"
fi