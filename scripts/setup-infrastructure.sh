#!/bin/bash

# EtherAI Complete Infrastructure Setup
# Phase 3: High-Performance Trading Environment

set -e

echo "🚀 EtherAI Infrastructure Setup"
echo "================================"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Check prerequisites
check_prereq() {
    echo -n "Checking $1... "
    if command -v $1 &> /dev/null; then
        echo -e "${GREEN}✓${NC}"
        return 0
    else
        echo -e "${RED}✗${NC}"
        return 1
    fi
}

echo "📋 Prerequisites Check:"
check_prereq "docker" || { echo "Docker is required"; exit 1; }
check_prereq "docker-compose" || { echo "Docker Compose is required"; exit 1; }
check_prereq "node" || { echo "Node.js is required"; exit 1; }

echo ""
echo "🐳 Starting Infrastructure Services..."

# Start Redis (optimized for performance)
echo "📦 Redis (in-memory mode)..."
docker run -d \
    --name etherai-redis-perf \
    --network host \
    redis:7-alpine \
    redis-server \
    --appendonly no \
    --save "" \
    --maxmemory 256mb \
    --maxmemory-policy allkeys-lru \
    --tcp-keepalive 60 \
    --timeout 0 \
    --hz 100 2>/dev/null || docker start etherai-redis-perf 2>/dev/null || true

# Wait for Redis
sleep 2

# Verify Redis
if docker exec etherai-redis-perf redis-cli ping 2>/dev/null | grep -q PONG; then
    echo -e "${GREEN}✅ Redis optimizado y corriendo${NC}"
else
    echo -e "${YELLOW}⚠️ Redis no disponível, usando modo fallback${NC}"
fi

echo ""
echo "📊 Verificando configuración..."

# Configure Redis for low latency
docker exec etherai-redis-perf redis-cli CONFIG SET latency-monitor-threshold 10 2>/dev/null || true
docker exec etherai-redis-perf redis-cli CONFIG SET slowlog-log-slower-than 100 2>/dev/null || true
docker exec etherai-redis-perf redis-cli CONFIG SET lazyfree-lazy-eviction yes 2>/dev/null || true

echo ""
echo "🧪 Running System Benchmarks..."

# Test Redis latency
echo -n "Redis latency: "
docker exec etherai-redis-perf redis-cli --latency-history -i 1 -n 5 2>/dev/null | grep "latency" | awk '{print $NF}' | head -1 || echo "N/A"

echo ""
echo "📈 Network Status:"
docker ps --filter "name=etherai" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

echo ""
echo -e "${GREEN}✅ Infrastructure Setup Complete${NC}"
echo ""
echo "🎯 Próximos pasos:"
echo "   1. Iniciar backend: cd backend && node server.js"
echo "   2. Ver métricas: curl http://localhost:3001/metrics"
echo "   3. Dashboard Grafana: http://localhost:3000"
echo ""
echo "📝 Configuración de Redis:"
echo "   Host: localhost"
echo "   Puerto: 6379"
echo "   Modo: In-memory (sin persistencia)"
echo "   Política: allkeys-lru"
echo ""

# Show performance tips
echo "💡 Tips de optimización:"
echo "   - Redis sin persistencia: máxima velocidad"
echo "   - WebSocket directo: latencia mínima"
echo "   - Co-location: ejecutar cerca de Binance"
