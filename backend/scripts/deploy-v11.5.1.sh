#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# ETHERAI v11.5.1 — SAFE DEPLOYMENT SCRIPT
# Usage: ./deploy-v11.5.1.sh [--dry-run] [--no-pull]
#
# --dry-run:  Show what would happen without executing
# --no-pull:  Skip git pull (use local changes only)
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

DRY_RUN=false
NO_PULL=false
REMOTE_HOST="ubuntu@158.180.47.254"
REMOTE_DIR="/home/ubuntu/EtherAI_AgentTrade_OS/backend"

for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
    --no-pull) NO_PULL=true ;;
    *) echo "Unknown argument: $arg"; exit 1 ;;
  esac
done

run_cmd() {
  if [ "$DRY_RUN" = true ]; then
    echo "[DRY-RUN] $@"
  else
    echo "[EXEC] $@"
    eval "$@"
  fi
}

remote_cmd() {
  if [ "$DRRY_RUN" = true ]; then
    echo "[DRY-RUN][REMOTE] ssh $REMOTE_HOST \"$@\""
  else
    echo "[EXEC][REMOTE] ssh $REMOTE_HOST \"$@\""
    ssh "$REMOTE_HOST" "$@"
  fi
}

echo "╔══════════════════════════════════════════════════════════╗"
echo "║  ETHERAI v11.5.1 FRANCOTIRADOR INTELIGENTE DEPLOY      ║"
echo "║  Fee Intelligence Engine v11.4.0 + Vol Floor v11.5.1     ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""

# ═══ STEP 1: Pre-deploy verification ═══
echo "━━━ STEP 1: Pre-Deploy Syntax Verification ━━━"

SYNTAX_FILES=(
  "src/utils/feeIntelligence.js"
  "src/agents/riskManager.js"
  "src/engine/riskManager.js"
  "src/services/riskManager.js"
  "src/agents/executorAgent.js"
  "src/engine/executorAgent.js"
  "src/agents/selfLearningEngine.js"
  "src/agents/analystAgent.js"
  "ecosystem.config.cjs"
)

ALL_OK=true
for f in "${SYNTAX_FILES[@]}"; do
  if node -c "$f" 2>/dev/null; then
    echo "  ✅ $f"
  else
    echo "  ❌ $f — SYNTAX ERROR"
    ALL_OK=false
  fi
done

if [ "$ALL_OK" = false ]; then
  echo ""
  echo "❌ Syntax errors detected. Aborting deployment."
  exit 1
fi

echo ""

# ═══ STEP 2: LEY compliance ═══
echo "━━━ STEP 2: LEY Compliance Check ━━━"

run_cmd "cd $REMOTE_DIR && node scripts/ley-compliance-lint.cjs"
run_cmd "cd $REMOTE_DIR && node scripts/test-data-bleed.cjs"
run_cmd "cd $REMOTE_DIR && node scripts/verify-v11.5.1.cjs"

echo ""

# ═══ STEP 3: Git operations ═══
echo "━━━ STEP 3: Git Operations ━━━"

if [ "$NO_PULL" = false ]; then
  echo "Pulling latest from remote..."
  run_cmd "git pull origin main"
fi

echo ""

# ═══ STEP 4: Backup and deploy ═══
echo "━━━ STEP 4: Deploy to Frankfurt ━━━"

echo "Backing up ecosystem.config.cjs..."
remote_cmd "cp $REMOTE_DIR/ecosystem.config.cjs $REMOTE_DIR/ecosystem.config.cjs.bak.\$(date +%Y%m%d%H%M%S)"

echo "Pulling code on remote..."
remote_cmd "cd /home/ubuntu/EtherAI_AgentTrade_OS && git pull origin main"

echo "Verifying syntax on remote..."
remote_cmd "cd $REMOTE_DIR && node -c src/utils/feeIntelligence.js && node -c src/agents/riskManager.js && node -c src/agents/executorAgent.js && node -c src/agents/selfLearningEngine.js && echo 'REMOTE SYNTAX OK'"

echo ""

# ═══ STEP 5: Initialize Redis keys ═══
echo "━━━ STEP 5: Initialize Redis Keys ━━━"

remote_cmd "redis-cli SET selflearning:fee_threshold 3.0"
remote_cmd "redis-cli SET metrics:fee_intel_veto_count 0"
remote_cmd "redis-cli SET metrics:vol_floor_veto_count 0"
remote_cmd "redis-cli SET metrics:fee_trap_rejected_intel 0"

echo ""

# ═══ STEP 6: PM2 restart ═══
echo "━━━ STEP 6: PM2 Restart (delete + start for cached value reset) ━━━"

echo "Stopping all processes..."
remote_cmd "cd $REMOTE_DIR && pm2 delete all"

echo "Starting all processes..."
remote_cmd "cd $REMOTE_DIR && pm2 start ecosystem.config.cjs"

echo "Waiting 10s for processes to stabilize..."
run_cmd "sleep 10"

echo ""

# ═══ STEP 7: Post-deploy verification ═══
echo "━━━ STEP 7: Post-Deploy Verification ━━━"

echo "Checking PM2 process count..."
remote_cmd "pm2 list | grep -c online"

echo "Checking RiskManager logs for FEE-INTEL..."
remote_cmd "pm2 logs EtherAI-RiskManager --lines 5 --nostream 2>&1 | tail -3"

echo "Checking SelfLearning logs for Fee Evolution..."
remote_cmd "pm2 logs EtherAI-SelfLearning --lines 5 --nostream 2>&1 | tail -3"

echo "Checking Redis keys..."
remote_cmd "redis-cli GET selflearning:fee_threshold"
remote_cmd "redis-cli GET metrics:fee_intel_veto_count"
remote_cmd "redis-cli GET metrics:vol_floor_veto_count"

echo ""

# ═══ STEP 8: Panopticon check ═══
echo "━━━ STEP 8: Panopticon Health Check ━━━"

remote_cmd "curl -s http://localhost:3099/api/health | python3 -m json.tool 2>/dev/null | head -10 || echo 'Panopticon not responding (may need manual start)'"

echo ""

echo "╔══════════════════════════════════════════════════════════╗"
echo "║  DEPLOY COMPLETE — v11.5.1                              ║"
echo "║                                                         ║"
echo "║  Monitor these metrics for the next 24-48h:            ║"
echo "║    redis-cli GET metrics:fee_intel_veto_count           ║"
echo "║    redis-cli GET metrics:vol_floor_veto_count           ║"
echo "║    redis-cli GET selflearning:fee_threshold             ║"
echo "║    redis-cli ZRANGE blacklist:dynamic:fee_trap 0 -1    ║"
echo "║                                                         ║"
echo "║  Rollback: ./rollback-v11.5.1.sh                        ║"
echo "╚══════════════════════════════════════════════════════════╝"