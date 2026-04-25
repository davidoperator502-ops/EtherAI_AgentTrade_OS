#!/bin/bash
# =============================================================================
# EtherAI AgentTrade OS v8.2 - Deploy Script para Frankfurt Server
# =============================================================================
# Este script desplegará el Enjambre Meta-Cognitivo Híbrido v8.2
# 
# Uso: 
#   ./deploy_v8.2.sh [options]
#
# Opciones:
#   --build       Build imágenes Docker
#   --start      Iniciar servicios
#   --stop       Detener servicios
#   --restart    Reiniciar (stop + start)
#   --status     Ver estado
#   --logs       Ver logs
#   --test       Test de integración
#   --full       Deploy completo (build + start + test)
# =============================================================================

set -e

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Config
DOCKER_COMPOSE="docker-compose.v8.2.yml"
SERVER_HOST="158.180.47.254"
SERVER_USER="ubuntu"
SERVER_PORT=22

# Functions
log_info() { echo -e "${BLUE}[INFO]${NC} $1"; }
log_success() { echo -e "${GREEN}[OK]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# =============================================================================
# PRE-CHECKS
# =============================================================================
pre_check() {
    log_info "Ejecutando pre-checks..."
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        log_error "Docker no instalado"
        exit 1
    fi
    
    # Check docker-compose
    if ! command -v docker-compose &> /dev/null; then
        log_error "docker-compose no instalado"
        exit 1
    fi
    
    # Check Redis local (para testing)
    if command -v redis-cli &> /dev/null; then
        if redis-cli ping &> /dev/null; then
            log_success "Redis local disponible"
        else
            log_warn "Redis local no disponible (requerido para test)"
        fi
    fi
    
    # Check archivos necesarios
    files=(
        "docker-compose.v8.2.yml"
        "python/oracle-eye/Dockerfile"
        "python/etherai-brain/Dockerfile"
        "backend/Dockerfile"
    )
    
    for f in "${files[@]}"; do
        if [ -f "$f" ]; then
            log_success "Encontrado: $f"
        else
            log_error "Falta: $f"
            exit 1
        fi
    done
    
    log_success "Pre-checks completados"
}

# =============================================================================
# BUILD DOCKER IMAGES
# =============================================================================
build_images() {
    log_info "Building Docker images..."
    
    # Oracle Eye
    log_info "Building oracle-eye..."
    docker build -t etherai-oracle-eye ./python/oracle-eye/
    
    # EtherAI Brain
    log_info "Building etherai-brain..."
    docker build -t etherai-brain ./python/etherai-brain/
    
    # Backend (reuse existing o build)
    if [ -f "backend/Dockerfile" ]; then
        log_info "Building backend..."
        docker build -t etherai-backend ./backend/
    fi
    
    log_success "Build completado"
}

# =============================================================================
# START SERVICES
# =============================================================================
start_services() {
    log_info "Iniciando servicios v8.2..."
    
    # Start redis first
    docker run -d --name etherai-redis \
        -p 6379:6379 \
        redis:7-alpine \
        --maxmemory 512mb \
        --maxmemory-policy allkeys-lru || log_warn "Redis ya corriendo"
    
    sleep 2
    
    # Start Python services
    docker run -d --name etherai-oracle-eye \
        -p 8001:8001 \
        -e REDIS_HOST=host.docker.internal \
        -e REDIS_PORT=6379 \
        etherai-oracle-eye
    
    docker run -d --name etherai-brain \
        -p 8002:8002 \
        -e REDIS_HOST=host.docker.internal \
        -e REDIS_PORT=6379 \
        etherai-brain
    
    log_success "Servicios iniciados"
}

# =============================================================================
# STOP SERVICES
# =============================================================================
stop_services() {
    log_info "Deteniendo servicios..."
    
    docker stop etherai-oracle-eye etherai-brain 2>/dev/null || true
    docker rm etherai-oracle-eye etherai-brain 2>/dev/null || true
    
    log_success "Servicios detenidos"
}

# =============================================================================
# STATUS
# =============================================================================
status_check() {
    log_info "Estado de servicios..."
    
    echo ""
    echo "=== PYTHON SERVICES ==="
    docker ps --filter "name=etherai-" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null || echo "Docker no disponible"
    
    echo ""
    echo "=== HEALTH CHECKS ==="
    
    # Oracle Eye
    if curl -s http://localhost:8001/health > /dev/null 2>&1; then
        log_success "Oracle Eye (8001): OK"
    else
        log_error "Oracle Eye (8001): FAIL"
    fi
    
    # EtherAI Brain
    if curl -s http://localhost:8002/health > /dev/null 2>&1; then
        log_success "EtherAI Brain (8002): OK"
    else
        log_error "EtherAI Brain (8002): FAIL"
    fi
    
    # Redis
    if command -v redis-cli &> /dev/null && redis-cli ping > /dev/null 2>&1; then
        log_success "Redis: OK"
    else
        log_warn "Redis: No-local"
    fi
}

# =============================================================================
# TEST INTEGRATION
# =============================================================================
test_integration() {
    log_info "Ejecutando tests de integración..."
    
    passed=0
    failed=0
    
    # Test 1: Oracle Eye health
    echo -n "Test 1: Oracle Eye health... "
    if curl -s http://localhost:8001/health | grep -q "healthy"; then
        echo -e "${GREEN}PASS${NC}"
        ((passed++))
    else
        echo -e "${RED}FAIL${NC}"
        ((failed++))
    fi
    
    # Test 2: Regime detection
    echo -n "Test 2: Regime detection (BTCUSDT)... "
    response=$(curl -s http://localhost:8001/regime/BTCUSDT 2>/dev/null)
    if echo "$response" | grep -q "regime"; then
        echo -e "${GREEN}PASS${NC}"
        ((passed++))
    else
        echo -e "${RED}FAIL${NC}"
        ((failed++))
    fi
    
    # Test 3: EtherAI Brain health
    echo -n "Test 3: EtherAI Brain health... "
    if curl -s http://localhost:8002/health | grep -q "healthy"; then
        echo -e "${GREEN}PASS${NC}"
        ((passed++))
    else
        echo -e "${RED}FAIL${NC}"
        ((failed++))
    fi
    
    # Test 4: Simulation endpoint
    echo -n "Test 4: Simulation (scenarios)... "
    response=$(curl -s "http://localhost:8002/simulate/scenarios?rsi_trigger=30&hot_threshold=45" 2>/dev/null)
    if echo "$response" | grep -q "sharpe_ratio"; then
        echo -e "${GREEN}PASS${NC}"
        ((passed++))
    else
        echo -e "${RED}FAIL${NC}"
        ((failed++))
    fi
    
    # Test 5: Redis integration
    echo -n "Test 5: Redis weigths... "
    if command -v redis-cli &> /dev/null; then
        weights=$(redis-cli get cognitive:hot_threshold 2>/dev/null)
        if [ -n "$weights" ]; then
            echo -e "${GREEN}PASS${NC}"
            ((passed++))
        else
            echo -e "${YELLOW}SKIP${NC}"
        fi
    else
        echo -e "${YELLOW}SKIP${NC}"
    fi
    
    echo ""
    echo "=== RESULTS ==="
    echo "Passed: $passed"
    echo "Failed: $failed"
    
    if [ $failed -eq 0 ]; then
        log_success "Todos los tests passed"
        return 0
    else
        log_error "Algunos tests failed"
        return 1
    fi
}

# =============================================================================
# DEPLOY REMOTO (Frankfurt)
# =============================================================================
deploy_remote() {
    log_info "Deploy a Frankfurt server: $SERVER_HOST"
    
    # Sync files
    log_info "Sincronizando archivos..."
    rsync -avz --progress \
        -e "ssh -p $SERVER_PORT" \
        --exclude 'node_modules' \
        --exclude '.git' \
        --exclude '*.log' \
        ./ $SERVER_USER@$SERVER_HOST:/home/davicho/EtherAI_AgentTrade_OS/
    
    # Build en servidor
    log_info "Building en servidor..."
    ssh $SERVER_USER@$SERVER_HOST -p $SERVER_PORT << 'EOF'
        cd /home/davicho/EtherAI_AgentTrade_OS
        docker build -t etherai-oracle-eye ./python/oracle-eye/
        docker build -t etherai-brain ./python/etherai-brain/
    EOF
    
    log_success "Deploy completado"
}

# =============================================================================
# MAIN
# =============================================================================
case "${1:-}" in
    --build)
        pre_check
        build_images
        ;;
    --start)
        start_services
        ;;
    --stop)
        stop_services
        ;;
    --restart)
        stop_services
        sleep 2
        start_services
        ;;
    --status)
        status_check
        ;;
    --test)
        test_integration
        ;;
    --logs)
        docker logs etherai-oracle-eye --tail 50
        docker logs etherai-brain --tail 50
        ;;
    --deploy)
        deploy_remote
        ;;
    --full)
        pre_check
        build_images
        start_services
        sleep 5
        test_integration
        ;;
    *)
        echo "EtherAI v8.2 Deploy Script"
        echo ""
        echo "Uso: $0 [option]"
        echo ""
        echo "Opciones:"
        echo "  --build     Build Docker images"
        echo "  --start     Iniciar servicios"
        echo "  --stop      Detener servicios"
        echo "  --restart   Reiniciar servicios"
        echo "  --status    Ver estado"
        echo "  --test      Test de integración"
        echo "  --logs      Ver logs"
        echo "  --deploy    Deploy a Frankfurt"
        echo "  --full      Deploy completo (build + start + test)"
        echo ""
        echo "Ejemplos:"
        echo "  $0 --build                    # Build solo"
        echo "  $0 --full                     # Deploy completo local"
        echo "  $0 --deploy                   # Deploy a Frankfurt"
        exit 1
        ;;
esac