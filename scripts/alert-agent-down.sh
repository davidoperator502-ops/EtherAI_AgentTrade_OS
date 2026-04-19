#!/bin/bash
# scripts/alert-agent-down.sh - Alerta cuando un agente cae
# Uso: ./alert-agent-down.sh

CRITICAL_AGENTS=(
    "EtherAI-Scout"
    "EtherAI-Orchestrator"
    "EtherAI-Executor"
    "EtherAI-RiskManager"
    "EtherAI-Backend"
)

LOG_FILE="/tmp/etherai_alerts.log"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

ALERT_COUNT=0

for agent in "${CRITICAL_AGENTS[@]}"; do
    status=$(pm2 jlist 2>/dev/null | jq -r ".[] | select(.name==\"$agent\") | .pm2_env.status" 2>/dev/null)
    
    if [ "$status" != "online" ] && [ -n "$status" ]; then
        ALERT_COUNT=$((ALERT_COUNT + 1))
        MESSAGE="⚠️ [$TIMESTAMP] ALERTA: $agent CAÍDO - Status: $status"
        echo "$MESSAGE" | tee -a "$LOG_FILE"
    fi
done

if [ $ALERT_COUNT -eq 0 ]; then
    echo "✅ [$TIMESTAMP] Todos los agentes críticos operativos"
else
    echo "⚠️ $ALERT_COUNT agente(s) con problemas"
fi

exit 0