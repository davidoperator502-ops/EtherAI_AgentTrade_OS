#!/bin/bash
# EtherAI Radar - Servicio Persistente para Debian
# Se reconecta automaticamente si el tunel cae

FRANKFURT="ubuntu@158.180.47.254"
LOG_FILE="/tmp/radar-persistent.log"

while true; do
    # Verificar si el tunel esta activo
    if ! ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
        echo "[$(date)] Tunnel down, reconnecting..." >> "$LOG_FILE"
        pkill -f "ssh -N.*3001.*$FRANKFURT" 2>/dev/null
        sleep 1
        
        # Crear nuevo tunel en background
        ssh -N -o StrictHostKeyChecking=no \
            -o ServerAliveInterval=60 \
            -o ServerAliveCountMax=3 \
            -o ExitOnForwardFailure=yes \
            -L 3001:localhost:3001 \
            -L 3099:localhost:3099 \
            $FRANKFURT >> "$LOG_FILE" 2>&1 &
        
        sleep 5
        
        if ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
            echo "[$(date)] Tunnel established" >> "$LOG_FILE"
        fi
    fi
    
    # Verificar si el frontend local esta corriendo
    if ! ss -tlnp 2>/dev/null | grep -q ':3000'; then
        echo "[$(date)] Frontend down, restarting..." >> "$LOG_FILE"
        cd /home/davicho/EtherAI_AgentTrade_OS/frontend
        nohup npm run dev > /tmp/frontend-radar.log 2>&1 &
        sleep 5
    fi
    
    sleep 30
done
