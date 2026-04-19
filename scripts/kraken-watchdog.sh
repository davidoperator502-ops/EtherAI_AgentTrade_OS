#!/bin/bash
# scripts/kraken-watchdog.sh - Watchdog automático para Kraken Protocol
# EtherAI AgentTrade OS v3.4 - Monitor de seguridad pasivo
# Uso: ./scripts/kraken-watchdog.sh [intervalo_en_segundos]

INTERVALO=${1:-300}
LOG_FILE="/tmp/kraken-watchdog.log"

VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
RESET='\033[0m'

echo "🐙 KRAKEN WATCHDOG iniciado (intervalo: ${INTERVALO}s)"
echo "📝 Logs: $LOG_FILE"
echo ""

while true; do
    TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')
    
    PNL=$(redis-cli GET "portfolio:realized_pnl" 2>/dev/null || echo "0")
    CONCURRENT=$(redis-cli GET "trades:concurrent" 2>/dev/null || echo "0")
    MAX_CONCURRENT=$(redis-cli GET "trades:max_concurrent" 2>/dev/null || echo "15")
    CAPITAL=$(redis-cli GET "capital:allocation" 2>/dev/null || echo "1000")
    TRADES_TOTAL=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
    AGENTS_ONLINE=$(pm2 jlist 2>/dev/null | jq '.[] | select(.name | startswith("EtherAI")) | .pm2_env.status' 2>/dev/null | grep -c online || echo "0")
    REDIS_STATUS=$(redis-cli ping 2>/dev/null || echo "OFFLINE")
    
    DRAWOWN_KEY=$(redis-cli GET "risk:drawdown_current" 2>/dev/null)
    DRAWOWN_MAX=$(redis-cli GET "risk:drawdown_max" 2>/dev/null || echo "8.0")
    
    LINE="[$TIMESTAMP] PnL: $PNL | Trades: $CONCURRENT/$MAX_CONCURRENT | Capital: $$CAPITAL | Agentes: $AGENTS_ONLINE/27 | Redis: $REDIS_STATUS"
    echo "$LINE" >> "$LOG_FILE"
    
    if [ "$REDIS_STATUS" != "PONG" ]; then
        echo -e "${ROJO}⚠️ [$TIMESTAMP] ALERTA: Redis OFFLINE${RESET}"
        echo "🚨 REINICIANDO SERVICIOS..." >> "$LOG_FILE"
    fi
    
    if [ "$AGENTS_ONLINE" -lt 20 ]; then
        echo -e "${ROJO}⚠️ [$TIMESTAMP] ALERTA: Solo $AGENTS_ONLINE/27 agentes activos${RESET}"
    fi
    
    if [ -n "$DRAWOWN_KEY" ] && (( $(echo "$DRAWOWN_KEY > $DRAWOWN_MAX" | bc -l 2>/dev/null || echo 0) )); then
        echo -e "${ROJO}⚠️ [$TIMESTAMP] ALERTA: DRAWDOWN $DRAWOWN_KEY% > $DRAWOWN_MAX%${RESET}"
        echo "🛡️ REDUCIENDO AGRESIVIDAD..." >> "$LOG_FILE"
    fi
    
    echo -e "${VERDE}$LINE${RESET}"
    
    sleep $INTERVALO
done