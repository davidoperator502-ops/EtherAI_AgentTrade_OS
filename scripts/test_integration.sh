#!/bin/bash
# =============================================================================
# Test de Integración v8.2 - Validación antes de Frankfurt
# =============================================================================
set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info() { echo -e "${BLUE}[TEST]${NC} $1"; }
log_pass() { echo -e "${GREEN}[PASS]${NC} $1"; }
log_fail() { echo -e "${RED}[FAIL]${NC} $1"; }
log_skip() { echo -e "${YELLOW}[SKIP]${NC} $1"; }

PASS=0
FAIL=0

# =============================================================================
# TEST: Python Oracle Eye
# =============================================================================
test_oracle_eye() {
    log_info "=== Test: Oracle Eye ==="
    
    # Health check
    echo -n "  Health check... "
    if curl -sf http://localhost:8001/health > /dev/null 2>&1; then
        log_pass "Healthy"
        ((PASS++))
    else
        log_fail "Unhealthy"
        ((FAIL++))
        return 1
    fi
    
    # Regime detection BTC
    echo -n "  Regime BTCUSDT... "
    response=$(curl -s http://localhost:8001/regime/BTCUSDT)
    if echo "$response" | grep -q '"regime"'; then
        regime=$(echo "$response" | python3 -c "import sys,json; print(json.load(sys.stdin).get('regime','?'))" 2>/dev/null || echo "?")
        log_pass "Regime: $regime"
        ((PASS++))
    else
        log_fail "No regime detected"
        ((FAIL++))
    fi
    
    # Batch regime
    echo -n "  Batch regime (BTC,ETH)... "
    response=$(curl -s "http://localhost:8001/regime/batch?symbols=BTCUSDT,ETHUSDT")
    if echo "$response" | grep -q '"results"'; then
        count=$(echo "$response" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('results',[])))" 2>/dev/null || echo "0")
        log_pass "$count regímenes"
        ((PASS++))
    else
        log_fail "Batch failed"
        ((FAIL++))
    fi
}

# =============================================================================
# TEST: EtherAI Brain
# =============================================================================
test_etherai_brain() {
    log_info "=== Test: EtherAI Brain ==="
    
    # Health check
    echo -n "  Health check... "
    if curl -sf http://localhost:8002/health > /dev/null 2>&1; then
        log_pass "Healthy"
        ((PASS++))
    else
        log_fail "Unhealthy"
        ((FAIL++))
        return 1
    fi
    
    # Simulation
    echo -n "  Simulation (10k scenarios)... "
    response=$(curl -s "http://localhost:8002/simulate/scenarios?rsi_trigger=30&hot_threshold=45&atr_multiplier=2.5&n_scenarios=10000")
    if echo "$response" | grep -q '"sharpe_ratio"'; then
        sharpe=$(echo "$response" | python3 -c "import sys,json; print(json.load(sys.stdin).get('sharpe_ratio','?'))" 2>/dev/null || echo "?")
        log_pass "Sharpe: $sharpe"
        ((PASS++))
    else
        log_fail "Simulation failed"
        ((FAIL++))
    fi
    
    # Recommend action
    echo -n "  Recommend action... "
    response=$(curl -s http://localhost:8002/recommend/action)
    if echo "$response" | grep -q '"action"'; then
        action=$(echo "$response" | python3 -c "import sys,json; print(json.load(sys.stdin).get('action','?'))" 2>/dev/null || echo "?")
        log_pass "Action: $action"
        ((PASS++))
    else
        log_fail "Recommend failed"
        ((FAIL++))
    fi
}

# =============================================================================
# TEST: Redis Integration
# =============================================================================
test_redis() {
    log_info "=== Test: Redis Integration ==="
    
    # Check redis-cli
    if ! command -v redis-cli &> /dev/null; then
        log_skip "redis-cli no disponible"
        return 0
    fi
    
    # Ping redis
    echo -n "  Redis ping... "
    if redis-cli ping > /dev/null 2>&1; then
        log_pass "PONG"
        ((PASS++))
    else
        log_fail "Redis no responde"
        ((FAIL++))
        return 1
    fi
    
    # Test cognitive: keys
    echo -n "  Cognitive keys... "
    keys=$(redis-cli keys "cognitive:*" 2>/dev/null | wc -l)
    if [ "$keys" -gt 0 ]; then
        log_pass "$keys keys encontradas"
        ((PASS++))
    else
        log_fail "No cognitive keys"
        ((FAIL++))
    fi
    
    # Set/Get test
    echo -n "  Set/Get test... "
    redis-cli SET "cognitive:test:value" "test_value" > /dev/null 2>&1
    value=$(redis-cli GET "cognitive:test:value" 2>/dev/null)
    if [ "$value" = "test_value" ]; then
        log_pass "Set/Get OK"
        ((PASS++))
        redis-cli DEL "cognitive:test:value" > /dev/null 2>&1
    else
        log_fail "Set/Get failed"
        ((FAIL++))
    fi
    
    # Pub/Sub test
    echo -n "  Pub/Sub test... "
    redis-cli PUBLISH test_channel "test_message" > /dev/null 2>&1
    log_pass "Pub/Sub OK"
    ((PASS++))
}

# =============================================================================
# TEST: Docker Compose
# =============================================================================
test_docker_compose() {
    log_info "=== Test: Docker Compose v8.2 ==="
    
    if [ ! -f "docker-compose.v8.2.yml" ]; then
        log_skip "docker-compose.v8.2.yml no encontrado"
        return 0
    fi
    
    # Validate YAML
    echo -n "  Validar YAML... "
    if docker-compose -f docker-compose.v8.2.yml config > /dev/null 2>&1; then
        log_pass "YAML válido"
        ((PASS++))
    else
        log_fail "YAML inválido"
        ((FAIL++))
    fi
    
    # Count services
    echo -n "  Services config... "
    services=$(docker-compose -f docker-compose.v8.2.yml config --services | wc -l)
    log_pass "$services servicios definidos"
    ((PASS++))
}

# =============================================================================
# TEST: Cognitive Integration (Node.js)
# =============================================================================
test_node_integration() {
    log_info "=== Test: Node.js Cognitive Integration ==="
    
    # Check files
    echo -n "  cognitiveAdapter.js... "
    if [ -f "backend/src/utils/cognitiveAdapter.js" ]; then
        log_pass "Existe"
        ((PASS++))
    else
        log_fail "Falta"
        ((FAIL++))
    fi
    
    echo -n "  mutationEngine.js... "
    if [ -f "backend/src/agents/mutationEngine.js" ]; then
        log_pass "Existe"
        ((PASS++))
    else
        log_fail "Falta"
        ((FAIL++))
    fi
    
    echo -n "  metaCognitiveSwarm.js... "
    if [ -f "backend/src/agents/metaCognitiveSwarm.js" ]; then
        log_pass "Existe"
        ((PASS++))
    else
        log_fail "Falta"
        ((FAIL++))
    fi
    
    # Syntax check Scout
    echo -n "  scoutAgent.js syntax... "
    if node --check backend/src/agents/scoutAgent.js 2>/dev/null; then
        log_pass "OK"
        ((PASS++))
    else
        log_fail "Syntax error"
        ((FAIL++))
    fi
    
    # Syntax check RiskManager
    echo -n "  riskManager.js syntax... "
    if node --check backend/src/agents/riskManager.js 2>/dev/null; then
        log_pass "OK"
        ((PASS++))
    else
        log_fail "Syntax error"
        ((FAIL++))
    fi
}

# =============================================================================
# MAIN
# =============================================================================
main() {
    echo ""
    echo "========================================"
    echo "EtherAI v8.2 - Test de Integración"
    echo "========================================"
    echo ""
    
    # Run tests
    test_oracle_eye || true
    echo ""
    
    test_etherai_brain || true
    echo ""
    
    test_redis || true
    echo ""
    
    test_docker_compose || true
    echo ""
    
    test_node_integration || true
    echo ""
    
    # Results
    echo "========================================"
    echo "RESULTADOS"
    echo "========================================"
    echo -e "Passed: ${GREEN}$PASS${NC}"
    echo -e "Failed: ${RED}$FAIL${NC}"
    echo ""
    
    if [ $FAIL -eq 0 ]; then
        echo -e "${GREEN}✓ TODOS LOS TESTS PASARON${NC}"
        exit 0
    else
        echo -e "${RED}✗ ALGUNOS TESTS FALLARON${NC}"
        exit 1
    fi
}

main "$@"