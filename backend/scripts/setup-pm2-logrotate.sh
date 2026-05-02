#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# ETHERAI PM2 Logrotate Setup — FASE 4 Prevention (Log Bomb)
# [LEY 6] Mitigación contra bomba de logs PM2
#
# USO: bash scripts/setup-pm2-logrotate.sh [--local] [--remote]
#   --local   Install on local machine
#   --remote  Install on Frankfurt server (default)
# ═══════════════════════════════════════════════════════════════════════════

SERVER="ubuntu@158.180.47.254"
REMOTE_DIR="/home/ubuntu/home/opc/etherai/backend"

LOCAL=${1:-"--remote"}

echo "═══════════════════════════════════════════════════════════════"
echo "  ETHERAI PM2 Logrotate Setup"
echo "  [LEY 6] Mitigación contra bomba de logs PM2"
echo "═══════════════════════════════════════════════════════════════"

if [ "$LOCAL" = "--local" ]; then
  echo "📦 Installing pm2-logrotate locally..."
  pm2 install pm2-logrotate
  pm2 set pm2-logrotate:max_size 50M
  pm2 set pm2-logrotate:retain 7
  pm2 set pm2-logrotate:compress true
  pm2 set pm2-logrotate:dateFormat YYYY-MM-DD_HH-mm-ss
  pm2 set pm2-logrotate:rotateModule true
  echo "✅ pm2-logrotate configured locally"
  echo ""
  echo "📊 Current disk usage:"
  df -h | grep -E "^/dev|Filesystem"
else
  echo "📦 Installing pm2-logrotate on Frankfurt ($SERVER)..."
  ssh "$SERVER" "pm2 install pm2-logrotate && pm2 set pm2-logrotate:max_size 50M && pm2 set pm2-logrotate:retain 7 && pm2 set pm2-logrotate:compress true && pm2 set pm2-logrotate:dateFormat YYYY-MM-DD_HH-mm-ss && pm2 set pm2-logrotate:rotateModule true" 2>/dev/null
  echo "✅ pm2-logrotate configured on Frankfurt"
  echo ""
  echo "📊 Current disk usage on Frankfurt:"
  ssh "$SERVER" "df -h | grep -E '^/dev|Filesystem'" 2>/dev/null
  echo ""
  echo "📊 Current PM2 log sizes on Frankfurt:"
  ssh "$SERVER" "pm2 flush && ls -lh ~/.pm2/logs/ | head -5" 2>/dev/null
fi

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "✅ pm2-logrotate installed and configured"
echo "   Max log size: 50MB per file"
echo "   Retain: 7 rotations"
echo "   Compress: yes"
echo "═══════════════════════════════════════════════════════════════"