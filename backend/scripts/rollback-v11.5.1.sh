#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# ETHERAI v11.5.1 — ROLLBACK SCRIPT
# Reverts to the previous commit and cleans up new Redis keys.
# Usage: ./rollback-v11.5.1.sh [--dry-run]
#
# WARNING: This will PM2 restart all processes. Active trades may be affected.
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

DRY_RUN=false
for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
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

REMOTE_HOST="ubuntu@158.180.47.254"
REMOTE_DIR="/home/ubuntu/EtherAI_AgentTrade_OS/backend"

echo "╔══════════════════════════════════════════════════════════╗"
echo "║  ETHERAI v11.5.1 ROLLBACK                               ║"
echo "║  WARNING: This will stop all PM2 processes and revert   ║"
echo "║  to the previous commit. Active trades may be affected ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""

# ═══ STEP 1: Find previous commit ═══
echo "━━━ STEP 1: Find Previous Commit ━━━"

CURRENT_COMMIT=$(git rev-parse HEAD)
PREV_COMMIT=$(git rev-parse HEAD~1 2>/dev/null || echo "")

if [ -z "$PREV_COMMIT" ]; then
  echo "❌ Cannot find previous commit. Manual rollback required."
  echo "   Run: git log --oneline -10 and find the commit before v11.5.1"
  exit 1
fi

echo "Current commit: $CURRENT_COMMIT"
echo "Previous commit: $PREV_COMMIT"
echo ""
read -p "Continue with rollback to $PREV_COMMIT? [y/N] " -n 1 -r
echo ""
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "Rollback cancelled."
  exit 0
fi

# ═══ STEP 2: Local git revert ═══
echo "━━━ STEP 2: Local Git Revert ━━━"

run_cmd "git checkout $PREV_COMMIT"

echo ""

# ═══ STEP 3: Remote revert and restart ═══
echo "━━━ STEP 3: Remote Revert ━━━"

echo "Reverting remote code..."
run_cmd "ssh $REMOTE_HOST 'cd /home/ubuntu/EtherAI_AgentTrade_OS && git checkout $PREV_COMMIT'"

echo "Verifying remote syntax..."
run_cmd "ssh $REMOTE_HOST 'cd $REMOTE_DIR && node -c src/agents/riskManager.js && node -c src/agents/executorAgent.js && echo REMOTE SYNTAX OK'"

echo ""

# ═══ STEP 4: Clean up Redis keys ═══
echo "━━━ STEP 4: Clean Up v11.5.1 Redis Keys ━━━"

echo "Removing Fee Intelligence keys..."
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL selflearning:fee_threshold'"
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL selflearning:fee_weights'"
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL blacklist:dynamic:fee_trap'"
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL metrics:fee_intel_veto_count'"
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL metrics:fee_trap_rejected_intel'"
run_cmd "ssh $REMOTE_HOST 'redis-cli DEL metrics:vol_floor_veto_count'"

echo ""

# ═══ STEP 5: PM2 restart ═══
echo "━━━ STEP 5: PM2 Restart ━━━"

echo "Stopping all processes..."
run_cmd "ssh $REMOTE_HOST 'cd $REMOTE_DIR && pm2 delete all'"

echo "Starting previous version..."
run_cmd "ssh $REMOTE_HOST 'cd $REMOTE_DIR && pm2 start ecosystem.config.cjs'"

echo "Waiting 10s for stabilization..."
run_cmd "sleep 10"

echo ""

# ═══ STEP 6: Verify rollback ═══
echo "━━━ STEP 6: Verify Rollback ━━━"

echo "Checking PM2 status..."
run_cmd "ssh $REMOTE_HOST 'pm2 list'"

echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║  ROLLBACK COMPLETE — Reverted to commit:               ║"
echo "║  $PREV_COMMIT"
echo "║                                                         ║"
echo "║  To return to v11.5.1:                                  ║"
echo "║    git checkout $CURRENT_COMMIT                          ║"
echo "║    ./deploy-v11.5.1.sh --no-pull                         ║"
echo "╚══════════════════════════════════════════════════════════╝"