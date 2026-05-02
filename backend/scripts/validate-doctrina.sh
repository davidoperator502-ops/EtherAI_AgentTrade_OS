#!/bin/bash
# validate-doctrina.sh — Pre-deploy validation for Doctrina Maestra
# Verifies: .env vars match ecosystem.config.cjs, no fallbacks, no duplicates, correct cwd

set -e

echo "════════════════════════════════════════════════════════════"
echo "🔍 DOCTRINA MAESTRA — PRE-DEPLOY VALIDATOR"
echo "════════════════════════════════════════════════════════════"
echo

# 1. Check for duplicates in .env files
echo "1️⃣  Checking .env files for duplicates..."
for envfile in .env .env.local .env.production; do
  if [ -f "$envfile" ]; then
    duplicates=$(sort "$envfile" | grep -E '^[A-Z_]+=' | cut -d= -f1 | uniq -d)
    if [ -n "$duplicates" ]; then
      echo "   ❌ DUPLICATES in $envfile:"
      echo "$duplicates" | while read line; do echo "      - $line"; done
      exit 1
    else
      echo "   ✅ $envfile: No duplicates"
    fi
  fi
done
echo

# 2. Check that .env.local and .env.production DON'T contain Doctrina vars
echo "2️⃣  Checking Doctrina vars NOT in .env.local / .env.production..."
DOCTRINA_VARS="POSITION_SIZE_USD MAX_CONCURRENT_TRADES MAX_LEVERAGE STOP_LOSS_PCT TAKE_PROFIT_PCT CONFIDENCE_THRESHOLD SHORT_BIAS TRADE_FEE_TAKER TRADE_FEE_MAKER TRADE_SLIPPAGE RISK_PER_TRADE VAULT_CAPITAL LIVE_TRADING LIVE_TRADING_ENABLED"

for envfile in .env.local .env.production; do
  if [ -f "$envfile" ]; then
    found=""
    for var in $DOCTRINA_VARS; do
      if grep -q "^$var=" "$envfile" 2>/dev/null; then
        found="$found $var"
      fi
    done
    if [ -n "$found" ]; then
      echo "   ❌ $envfile contains Doctrina vars:$found"
      exit 1
    else
      echo "   ✅ $envfile: No Doctrina vars"
    fi
  fi
done
echo

# 3. Check for || fallbacks in critical source files (exclude infra vars)
echo "3️⃣  Checking for || fallback patterns in source code..."
CRITICAL_FILES="src/agents/riskManager.js src/services/riskManager.js src/engine/riskManager.js src/services/reaperEngine.js src/agents/scoutAgent.js src/agents/analystAgent.js src/agents/selfLearningEngine.js src/agents/capitalAllocationAgent.js"

for f in $CRITICAL_FILES; do
  if [ -f "$f" ]; then
    fallbacks=$(grep -n "process\.env\.\w\+ ||" "$f" 2>/dev/null | grep -v "REDIS_\|PROP_\|POLL_\|SCAN_\|INTERVAL\|PORT\|HOST\|BASE_CAPITAL\|EXECUTOR_MODE\|BINANCE_\|SYMBOLS_\|TRADFI_\|TWELVE_\|FINNHUB_\|POLYGON_" || true)
    if [ -n "$fallbacks" ]; then
      echo "   ❌ $f has fallbacks:"
      echo "$fallbacks" | head -5 | while read line; do echo "      $line"; done
      exit 1
    else
      echo "   ✅ $f: No fallbacks"
    fi
  fi
done
echo

# 4. Check ecosystem.config.cjs cwd paths
echo "4️⃣  Checking ecosystem.config.cjs cwd paths..."
# Should NOT contain /home/davicho/... (local path)
if grep -q "/home/davicho/" ecosystem.config.cjs 2>/dev/null; then
  echo "   ❌ Found /home/davicho/ paths in ecosystem.config.cjs"
  echo "      These should be /home/ubuntu/home/opc/etherai/backend for Frankfurt"
  exit 1
else
  echo "   ✅ No local /home/davicho/ paths"
fi

# For local dev, cwd should be /home/davicho/...
if grep -q "cwd:" ecosystem.config.cjs; then
  echo "   ℹ️  cwd paths found (should match deployment target)"
fi
echo

# 5. Syntax check all modified JS files (exclude server.js - has infra fallbacks)
echo "5️⃣  Syntax checking all modified JS files..."
JS_FILES="src/agents/riskManager.js src/services/riskManager.js src/engine/riskManager.js src/services/reaperEngine.js src/agents/scoutAgent.js src/agents/analystAgent.js src/agents/selfLearningEngine.js src/agents/capitalAllocationAgent.js src/agents/portfolioRebalancer.js"

for f in $JS_FILES; do
  if [ -f "$f" ]; then
    if node --check "$f" 2>/dev/null; then
      echo "   ✅ $f: Syntax OK"
    else
      echo "   ❌ $f: Syntax ERROR"
      node --check "$f"
      exit 1
    fi
  fi
done
echo

# 6. Check that ecosystem.config.cjs has all Doctrina vars in critical agent blocks
echo "6️⃣  Checking Doctrina vars in ecosystem.config.cjs agent blocks..."
CRITICAL_AGENTS="EtherAI-Backend EtherAI-Scout EtherAI-Analyst EtherAI-Executor-PAPER EtherAI-Executor-LIVE EtherAI-RiskManager"

for agent in $CRITICAL_AGENTS; do
  if grep -q "name: '$agent'" ecosystem.config.cjs; then
    # Check if agent block has VAULT_CAPITAL and RISK_PER_TRADE
    block=$(awk "/name: '$agent'/,/^[[:space:]]*},?$/" ecosystem.config.cjs)
    missing=""
    for var in VAULT_CAPITAL RISK_PER_TRADE; do
      if ! echo "$block" | grep -q "$var:"; then
        missing="$missing $var"
      fi
    done
    if [ -n "$missing" ]; then
      echo "   ❌ $agent missing:$missing"
      exit 1
    else
      echo "   ✅ $agent: Has VAULT_CAPITAL + RISK_PER_TRADE"
    fi
  fi
done
echo

# 7. Verify .env values match expected Doctrina
echo "7️⃣  Verifying .env Doctrina values..."
source .env 2>/dev/null || true

check_value() {
  local var=$1
  local expected=$2
  local actual=$(grep "^$var=" .env | cut -d= -f2)
  if [ "$actual" != "$expected" ]; then
    echo "   ❌ $var: expected=$expected, got=$actual"
    exit 1
  else
    echo "   ✅ $var=$actual"
  fi
}

check_value "POSITION_SIZE_USD" "50"
check_value "MAX_CONCURRENT_TRADES" "8"
check_value "MAX_LEVERAGE" "10"
check_value "STOP_LOSS_PCT" "0.015"
check_value "TAKE_PROFIT_PCT" "0.035"
check_value "CONFIDENCE_THRESHOLD" "73"
check_value "SHORT_BIAS" "0.70"
check_value "TRADE_FEE_TAKER" "0.00055"
check_value "TRADE_FEE_MAKER" "0.0002"
check_value "RISK_PER_TRADE" "0.02"
check_value "VAULT_CAPITAL" "438.00"
check_value "KELLY_FRACTION" "0.5"
echo

echo "════════════════════════════════════════════════════════════"
echo "✅ ALL CHECKS PASSED — Safe to deploy!"
echo "════════════════════════════════════════════════════════════"
