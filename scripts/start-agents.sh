#!/bin/bash

# EtherAI AgentTrade OS - Script de inicio Multi-Agente
# Uso: bash scripts/start-agents.sh [start|stop|restart|status]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKEND_DIR="$PROJECT_DIR/backend"
PM2_CONFIG="$BACKEND_DIR/pm2/agents.config.js"

REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"

echo "🦅 EtherAI AgentTrade OS - Sistema Multi-Agente"
echo "========================================"
echo "Backend: $BACKEND_DIR"
echo "Redis: $REDIS_HOST:$REDIS_PORT"

# Verificar Redis
check_redis() {
    if ! command -v redis-cli &> /dev/null; then
        echo "❌ redis-cli no encontrado"
        exit 1
    fi
    
    if ! redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" ping &> /dev/null; then
        echo "❌ Redis no disponible en $REDIS_HOST:$REDIS_PORT"
        exit 1
    fi
    
    echo "✅ Redis disponible"
}

# Verificar Bun/Node
check_runtime() {
    if command -v bun &> /dev/null; then
        RUNTIME="bun"
        echo "✅ Runtime: Bun"
    elif command -v node &> /dev/null; then
        RUNTIME="node"
        VERSION=$(node -v)
        echo "✅ Runtime: Node $VERSION"
    else
        echo "❌ Bun o Node no encontrado"
        exit 1
    fi
}

# Iniciar agentes
start_agents() {
    echo "🚀 Iniciando agentes..."
    
    cd "$BACKEND_DIR"
    
    if [ ! -f "$PM2_CONFIG" ]; then
        echo "❌ Config no encontrada: $PM2_CONFIG"
        exit 1
    fi
    
    # Verificar que la configuración de PM2 existe
    if command -v pm2 &> /dev/null; then
        pm2 start "$PM2_CONFIG"
        echo "✅ Agentes iniciados con PM2"
        sleep 2
        pm2 list
    else
        echo "⚠️ PM2 no disponible, iniciando manualmente..."
        
        # Iniciar en orden
        node ./src/orchestrator/agentOrchestrator.js &
        sleep 2
        
        node ./src/agents/scoutAgent.js &
        sleep 1
        
        node ./src/agents/analystAgent.js &
        sleep 1
        
        node ./src/agents/riskManager.js &
        sleep 1
        
        node ./src/agents/executorAgent.js &
        sleep 1
        
        node ./src/agents/optimizerAgent.js &
        sleep 1
        
        node ./src/agents/sentinelAgent.js &
        
        echo "✅ Agentes iniciados manualmente"
    fi
}

# Detener agentes
stop_agents() {
    echo "🛑 Deteniendo agentes..."
    
    if command -v pm2 &> /dev/null; then
        pm2 delete all 2>/dev/null || true
        pm2 kill
        echo "✅ PM2 limpiado"
    else
        pkill -f "agentOrchestrator" 2>/dev/null || true
        pkill -f "scoutAgent" 2>/dev/null || true
        pkill -f "analystAgent" 2>/dev/null || true
        pkill -f "riskManager" 2>/dev/null || true
        pkill -f "executorAgent" 2>/dev/null || true
        pkill -f "optimizerAgent" 2>/dev/null || true
        pkill -f "sentinelAgent" 2>/dev/null || true
        echo "✅ Procesos eliminados"
    fi
}

# Estado
status_agents() {
    if command -v pm2 &> /dev/null; then
        pm2 list
    else
        ps aux | grep -E "(agentOrchestrator|scoutAgent|analystAgent|riskManager|executorAgent|optimizerAgent|sentinelAgent)" | grep -v grep || echo "No hay agentes ejecutándose"
    fi
}

# Reiniciar
restart_agents() {
    stop_agents
    sleep 2
    start_agents
}

# Verificar dependencias
check_deps() {
    cd "$BACKEND_DIR"
    
    if [ ! -d "node_modules" ]; then
        echo "📦 Instalando dependencias..."
        npm install
    fi
}

# Main
case "${1:-start}" in
    start)
        check_runtime
        check_redis
        check_deps
        start_agents
        ;;
    stop)
        stop_agents
        ;;
    restart)
        restart_agents
        ;;
    status)
        status_agents
        ;;
    check)
        check_runtime
        check_redis
        ;;
    *)
        echo "Uso: $0 {start|stop|restart|status|check}"
        exit 1
        ;;
esac

echo "🎯 Completado"