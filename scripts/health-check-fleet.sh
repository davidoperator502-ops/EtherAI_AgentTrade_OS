#!/bin/bash
# ===================================================================
# FLEET COMMAND - Health Check
# EtherAI AgentTrade OS - V89.1
# ===================================================================

set -e

echo "🛰️ FLEET COMMAND - HEALTH CHECK"
echo "================================"

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_ok() { echo -e "${GREEN}[OK]${NC} $1"; }
log_fail() { echo -e "${RED}[FAIL]${NC} $1"; }
log_info() { echo -e "${YELLOW}[INFO]${NC} $1"; }

PASSED=0
FAILED=0

# Test endpoint
test_endpoint() {
    local name=$1
    local url=$2
    
    if curl -s -f "$url" > /dev/null 2>&1; then
        log_ok "$name"
        ((PASSED++))
        return 0
    else
        log_fail "$name"
        ((FAILED++))
        return 1
    fi
}

echo ""
echo "🔍 Testing Endpoints..."
echo ""

# Endpoints
test_endpoint "Fleet Config" "http://localhost:3001/api/admin/fleet/config"
test_endpoint "Fleet Metrics" "http://localhost:3001/api/admin/fleet/metrics"
test_endpoint "Fleet Profiles" "http://localhost:3001/api/admin/fleet/profiles"
test_endpoint "Fleet History" "http://localhost:3001/api/admin/fleet/history"
test_endpoint "Fleet Backtest" "http://localhost:3001/api/admin/fleet/backtest?days=7"
test_endpoint "Fleet Market Alert" "http://localhost:3001/api/admin/fleet/market-alert"
test_endpoint "Public Status" "http://localhost:3001/api/fleet/public/status"
test_endpoint "Public Metrics" "http://localhost:3001/api/fleet/public/metrics"

echo ""
echo "📊 Results: $PASSED passed, $FAILED failed"
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 ALL TESTS PASSED${NC}"
    exit 0
else
    echo -e "${RED}❌ SOME TESTS FAILED${NC}"
    exit 1
fi
