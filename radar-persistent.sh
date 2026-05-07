#!/bin/bash
# RADAR PERSISTENTE - EtherAI Panopticon
# Auto-reconnect SSH tunnels + Frontend nativo en Debian
# Se reinicia solo si el túnel o el frontend caen

FRANKFURT="ubuntu@158.180.47.254"
TUNNEL_LOG="/tmp/radar-tunnel.log"
FRONTEND_LOG="/tmp/radar-frontend.log"
CHECK_INTERVAL=30

echo "🛰️  ETHERAI RADAR PERSISTENTE - INICIANDO..."

# Función: Verificar túnel
check_tunnel() {
    if ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
        return 0
    else
        return 1
    fi
}

# Función: Verificar frontend
check_frontend() {
    if ss -tlnp 2>/dev/null | grep -q ':3000'; then
        return 0
    else
        return 1
    fi
}

# Función: Crear túnel
create_tunnel() {
    echo "[$(date)] Creating SSH tunnel..." >> "$TUNNEL_LOG"
    pkill -f "ssh -i ~/.ssh/oracle_vps -N.*3001.*$FRANKFURT" 2>/dev/null
    sleep 1
    nohup ssh -i ~/.ssh/oracle_vps -N \
        -o StrictHostKeyChecking=no \
        -o ServerAliveInterval=60 \
        -o ServerAliveCountMax=3 \
        -o ExitOnForwardFailure=yes \
        -L 3001:localhost:3001 \
        -L 3099:localhost:3099 \
        $FRANKFURT >> "$TUNNEL_LOG" 2>&1 &
    sleep 3
    
    if check_tunnel; then
        echo "[$(date)] Tunnel OK" >> "$TUNNEL_LOG"
        return 0
    else
        echo "[$(date)] Tunnel FAILED" >> "$TUNNEL_LOG"
        return 1
    fi
}

# Función: Iniciar frontend
start_frontend() {
    echo "[$(date)] Starting frontend..." >> "$FRONTEND_LOG"
    cd /home/davicho/EtherAI_AgentTrade_OS/frontend || exit 1
    
    # Asegurar que .env.local use localhost (para el túnel)
    cat > .env.local << 'EOF'
NEXT_PUBLIC_SOCKET_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_TELEMETRY_URL=http://localhost:3099
NEXTAUTH_URL=http://localhost:3000
EOF
    
    npm run build 2>&1 | tail -5
    nohup npm run start >> "$FRONTEND_LOG" 2>&1 &
    sleep 5
    
    if check_frontend; then
        echo "[$(date)] Frontend OK" >> "$FRONTEND_LOG"
        return 0
    else
        echo "[$(date)] Frontend FAILED" >> "$FRONTEND_LOG"
        return 1
    fi
}

# Inicio
create_tunnel
start_frontend

# Bucle de supervisión
echo "✅ Radar activo - Supervisando cada ${CHECK_INTERVAL}s..."
while true; do
    if ! check_tunnel; then
        echo "[$(date)] Tunnel DOWN - reconnecting..." | tee -a "$TUNNEL_LOG"
        create_tunnel
    fi
    
    if ! check_frontend; then
        echo "[$(date)] Frontend DOWN - restarting..." | tee -a "$FRONTEND_LOG"
        start_frontend
    fi
    
    sleep $CHECK_INTERVAL
done
