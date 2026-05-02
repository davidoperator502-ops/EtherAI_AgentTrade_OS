#!/bin/bash
# Auto-reconnect tunnels and frontend if they drop

FRANKFURT="ubuntu@158.180.47.254"
TUNNEL_LOG="/tmp/ssh-tunnels.log"
FRONTEND_LOG="/tmp/frontend-radar.log"

while true; do
  # Check and restart SSH tunnels
  if ! ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
    echo "[$(date)] Tunnels down, reconnecting..." >> /tmp/radar-keepalive.log
    pkill -f "ssh -N.*3001.*$FRANKFURT" 2>/dev/null
    nohup ssh -N -o StrictHostKeyChecking=no -o ServerAliveInterval=60 -o ServerAliveCountMax=3 -L 3001:localhost:3001 -L 3099:localhost:3099 $FRANKFURT >> $TUNNEL_LOG 2>&1 &
    sleep 2
  fi

  # Check and restart Frontend
  if ! ss -tlnp 2>/dev/null | grep -q ':3000'; then
    echo "[$(date)] Frontend down, restarting..." >> /tmp/radar-keepalive.log
    cd /home/davicho/EtherAI_AgentTrade_OS/frontend
    nohup npm run dev >> $FRONTEND_LOG 2>&1 &
    sleep 5
  fi

  sleep 30
done
