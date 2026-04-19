#!/bin/bash

# EtherAI Redis Cluster Setup Script

echo "🚀 EtherAI Redis Setup"
echo "===================="

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker no está ejecutándose"
    exit 1
fi

# Start Redis container
echo "📦 Iniciando Redis..."
docker-compose -f docker-compose.redis.yml up -d redis

# Wait for Redis to be ready
echo "⏳ Esperando a que Redis esté listo..."
sleep 3

# Test Redis connection
echo "🔗 Probando conexión..."
if docker exec etherai-redis redis-cli ping | grep -q "PONG"; then
    echo "✅ Redis conectado correctamente"
else
    echo "❌ Error al conectar con Redis"
    exit 1
fi

# Configure Redis for optimal performance
echo "⚙️ Configurando Redis..."
docker exec etherai-redis redis-cli CONFIG SET maxmemory 256mb
docker exec etherai-redis redis-cli CONFIG SET maxmemory-policy allkeys-lru
docker exec etherai-redis redis-cli CONFIG SET save ""

echo "✅ Redis configurado para máximo rendimiento"
echo ""
echo "📊 Estado de Redis:"
docker exec etherai-redis redis-cli INFO memory | grep -E "used_memory_human|maxmemory_human"
docker exec etherai-redis redis-cli INFO stats | grep -E "total_connections_received|total_commands_processed"

echo ""
echo "🎯 Redis listo para usar en:"
echo "   Host: localhost"
echo "   Puerto: 6379"

# Test performance
echo ""
echo "📈 Benchmark de latencia..."
docker exec etherai-redis redis-cli --latency -h localhost -p 6379 | head -5

echo ""
echo "✅ Setup completado"
