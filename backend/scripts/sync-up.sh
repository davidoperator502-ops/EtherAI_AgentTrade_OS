#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🛡️  ETHERAI v7.1 — SCRIPT DE SINCRONIZACIÓN
# 
# Sube scripts locales al servidor y reinicia el sistema
# 
# USO: ./scripts/sync-up.sh
# ═══════════════════════════════════════════════════════════════════

SERVER="ubuntu@158.180.47.254"
REMOTE_DIR="/home/davicho/EtherAI_AgentTrade_OS/backend"

echo "═══════════════════════════════════════════════════════════════"
echo "🛡️  SYNC-UP v7.1 — Sincronizando sistema..."
echo "═══════════════════════════════════════════════════════════════"

# Scripts críticos a sincronizar
SCRIPTS=(
  "scripts/omni-v7-redis-init.js"
  "scripts/omni-v7-atr-backfill.js"
  "scripts/quantum-oracle-dashboard.js"
  "ecosystem.config.cjs"
  "scripts/wf-health-shield.cjs"
  "scripts/redis-harden.sh"
  ".env.local"
)

echo ""
echo "📤 Subiendo scripts..."

for script in "${SCRIPTS[@]}"; do
  echo "   → $script"
  # Aseguramos que la subcarpeta (ej. 'scripts/') exista de antemano
  DIR=$(dirname "$script")
  if [ "$DIR" != "." ]; then
    ssh "$SERVER" "mkdir -p $REMOTE_DIR/$DIR" 2>/dev/null
  fi
  # Subimos a la ruta exacta preservando la estructura
  scp "$script" "$SERVER:$REMOTE_DIR/$script" 2>/dev/null
done

echo ""
echo "🔄 Reiniciando PM2..."

ssh "$SERVER" "cd $REMOTE_DIR && pm2 delete all && pm2 start ecosystem.config.cjs" 2>/dev/null

echo ""
echo "🔧 Inicializando Redis..."

ssh "$SERVER" "cd $REMOTE_DIR && node scripts/omni-v7-redis-init.js" 2>/dev/null

echo ""
echo "✅ Sincronización completa!"

echo ""
echo "📊 Verificando configuración..."

PAPER_LIMIT=$(ssh "$SERVER" "pm2 env 52 2>/dev/null | grep MAX_CONCURRENT_TRADES | head -1")
LIVE_LIMIT=$(ssh "$SERVER" "pm2 env 53 2>/dev/null | grep MAX_CONCURRENT_TRADES | head -1")

echo "   PAPER: $PAPER_LIMIT"
echo "   LIVE: $LIVE_LIMIT"

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "✅ Sistema sincronizado y operativo!"
echo "═══════════════════════════════════════════════════════════════"