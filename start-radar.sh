#!/bin/bash

FRANKFURT="ubuntu@158.180.47.254"
TUNNEL_LOG="/tmp/ssh-tunnels.log"

# Check if tunnels already exist
if ss -tlnp 2>/dev/null | grep -q ':3001.*ssh\|:3099.*ssh'; then
  echo "✅ Tunnels already active, skipping creation."
else
  echo "🔌 Establishing SSH tunnels to Frankfurt..."
  nohup ssh -N -o StrictHostKeyChecking=no \
    -o ServerAliveInterval=60 \
    -o ServerAliveCountMax=3 \
    -L 3001:localhost:3001 \
    -L 3099:localhost:3099 \
    $FRANKFURT > $TUNNEL_LOG 2>&1 &
  sleep 2
fi

# Verify tunnels
if ss -tlnp 2>/dev/null | grep -q ':3001' && ss -tlnp 2>/dev/null | grep -q ':3099'; then
  echo "✅ Tunnels active: localhost:3001 → Frankfurt:3001, localhost:3099 → Frankfurt:3099"
else
  echo "❌ Failed to establish tunnels. Check SSH key auth to $FRANKFURT"
  exit 1
fi

# Kill any existing local PM2 processes to free RAM
pm2 kill 2>/dev/null || true

# Start Frontend in background
echo "🚀 Starting Frontend on :3000..."
cd frontend
nohup npm run dev > /tmp/frontend-radar.log 2>&1 &
sleep 5

if ss -tlnp 2>/dev/null | grep -q ':3000'; then
  echo "✅ Frontend ready at http://localhost:3000"
  echo "📊 Panopticon: http://localhost:3000/panopticon"
else
  echo "❌ Frontend failed to start. Check /tmp/frontend-radar.log"
fi
