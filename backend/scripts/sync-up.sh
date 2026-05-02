#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🛡️  ETHERAI v10.13 — SCRIPT DE SINCRONIZACIÓN
#
# Sube agentes locales al servidor, reinicia PM2, y seedea Redis
#
# USO: ./scripts/sync-up.sh [--no-restart] [--agents-only]
# ═══════════════════════════════════════════════════════════════════

SERVER="ubuntu@158.180.47.254"
REMOTE_DIR="/home/ubuntu/home/opc/etherai/backend"
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"

NO_RESTART=false
AGENTS_ONLY=false

for arg in "$@"; do
  case $arg in
    --no-restart) NO_RESTART=true ;;
    --agents-only) AGENTS_ONLY=true ;;
  esac
done

echo "═══════════════════════════════════════════════════════════════"
echo "🛡️  SYNC-UP v10.13 — Sincronizando sistema..."
echo "═══════════════════════════════════════════════════════════════"
echo "   Server: $SERVER"
echo "   Remote:  $REMOTE_DIR"
echo "   Local:   $LOCAL_DIR"

# Agentes criticos a sincronizar (v10.13 data bleed fixes + LEY X compliance)
AGENTS=(
  "src/agents/analystAgent.js"
  "src/agents/riskManager.js"
  "src/agents/executorAgent.js"
  "src/engine/multiExchangeEngine.js"
  "src/engine/riskManager.js"
  "src/engine/executorAgent.js"
)

# Scripts y config
SCRIPTS=(
  "scripts/omni-v7-redis-init.js"
  "scripts/omni-v7-atr-backfill.js"
  "scripts/get-mode-prefix.cjs"
  "ecosystem.config.cjs"
  ".env.local"
)

# Codex arquitectonico (LEY 7 — punto de entrada obligatorio)
CODEX=(
  "../ETHERAI_CODEX.md"
)

echo ""
echo "📤 Subiendo agentes v10.13..."

for agent in "${AGENTS[@]}"; do
  if [ -f "$LOCAL_DIR/$agent" ]; then
    DIR=$(dirname "$agent")
    ssh "$SERVER" "mkdir -p $REMOTE_DIR/$DIR" 2>/dev/null
    echo "   → $agent"
    scp "$LOCAL_DIR/$agent" "$SERVER:$REMOTE_DIR/$agent" 2>/dev/null
  else
    echo "   ⚠️  No encontrado: $agent"
  fi
done

if [ "$AGENTS_ONLY" = false ]; then
  echo ""
  echo "📤 Subiendo scripts y config..."

  for script in "${SCRIPTS[@]}"; do
    if [ -f "$LOCAL_DIR/$script" ]; then
      DIR=$(dirname "$script")
      ssh "$SERVER" "mkdir -p $REMOTE_DIR/$DIR" 2>/dev/null
      echo "   → $script"
      scp "$LOCAL_DIR/$script" "$SERVER:$REMOTE_DIR/$script" 2>/dev/null
    else
      echo "   ⚠️  No encontrado: $script"
    fi
  done

  echo ""
  echo "📜 Subiendo Codex arquitectonico..."

  for codex in "${CODEX[@]}"; do
    CODEX_LOCAL="$LOCAL_DIR/$codex"
    if [ -f "$CODEX_LOCAL" ]; then
      REMOTE_CODEX_DIR="$REMOTE_DIR/.."
      ssh "$SERVER" "mkdir -p $REMOTE_CODEX_DIR" 2>/dev/null
      echo "   → $codex"
      scp "$CODEX_LOCAL" "$SERVER:$REMOTE_CODEX_DIR/$(basename $codex)" 2>/dev/null
    else
      echo "   ⚠️  No encontrado: $codex"
    fi
  done
fi

if [ "$NO_RESTART" = true ]; then
  echo ""
  echo "⏭️  --no-restart: Saltando reinicio PM2"
else
  echo ""
  echo "🔄 Reiniciando agentes modificados..."

  ssh "$SERVER" "cd $REMOTE_DIR && \
    pm2 restart EtherAI-Analyst && \
    pm2 restart EtherAI-RiskManager && \
    pm2 restart EtherAI-Executor-LIVE && \
    pm2 restart EtherAI-Executor-PAPER" 2>/dev/null

fi

echo ""
echo "🔧 Inicializando Redis (sectores + ATR)..."

SECTOR_COUNT=$(ssh "$SERVER" "redis-cli KEYS 'sector:*' | wc -l" 2>/dev/null)
if [ "$SECTOR_COUNT" -lt 10 ] 2>/dev/null; then
  echo "   ⚠️  Sectores Redis vacíos ($SECTOR_COUNT keys). Seedeando..."
  ssh "$SERVER" "cd $REMOTE_DIR && node scripts/omni-v7-redis-init.js" 2>/dev/null
else
  echo "   ✅ Sectores OK: $SECTOR_COUNT keys"
fi

echo ""
echo "🧹 Limpiando cooldowns de sector..."

COOLDOWN_COUNT=$(ssh "$SERVER" "redis-cli KEYS 'analyst:sector_cooldown:*' | wc -l" 2>/dev/null)
if [ "$COOLDOWN_COUNT" -gt 0 ] 2>/dev/null; then
  echo "   Limpiando $COOLDOWN_COUNT cooldowns..."
  ssh "$SERVER" "redis-cli KEYS 'analyst:sector_cooldown:*' | xargs -r redis-cli DEL" 2>/dev/null
else
  echo "   ✅ Sin cooldowns pendientes"
fi

echo ""
echo "📊 Verificando configuración..."

ONLINE=$(ssh "$SERVER" "pm2 list 2>/dev/null | grep -c 'online'" 2>/dev/null)
echo "   PM2 procesos online: $ONLINE"

SECTORS=$(ssh "$SERVER" "redis-cli KEYS 'sector:*' | wc -l" 2>/dev/null)
echo "   Sectores Redis: $SECTORS"

LIVE_TRADES=$(ssh "$SERVER" "redis-cli SCARD executor:live:open_trades" 2>/dev/null)
echo "   Trades LIVE: $LIVE_TRADES"

PAPER_TRADES=$(ssh "$SERVER" "redis-cli SCARD executor:paper:open_trades" 2>/dev/null)
echo "   Trades PAPER: $PAPER_TRADES"

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "✅ Sistema sincronizado y operativo!"
echo "═══════════════════════════════════════════════════════════════"