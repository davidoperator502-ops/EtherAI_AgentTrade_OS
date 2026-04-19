#!/bin/bash
# OMEGA SHIELD V229.0 - Swarm Launcher
# Inicia el enjambre de micro-agentes con PM2

set -e

echo "🛡️ [OMEGA SHIELD] Iniciando despliegue del enjambre HFT..."

# Verificar que Redis esté disponible
if ! redis-cli ping > /dev/null 2>&1; then
    echo "⚠️ [OMEGA SHIELD] Redis no está activo. Iniciando con Docker..."
    docker-compose up -d redis
    sleep 3
fi

echo "✅ [OMEGA SHIELD] Redis verificado"

# Verificar que el backend tenga las dependencias
cd "$(dirname "$0")/backend"

if [ ! -d "node_modules/ioredis" ]; then
    echo "📦 [OMEGA SHIELD] Instalando ioredis..."
    npm install ioredis --ignore-scripts --silent
fi

# Volver al directorio raíz
cd "$(dirname "$0")"

# Cargar configuración con PM2
echo "🚀 [OMEGA SHIELD] Desplegando enjambre con PM2..."
pm2 delete all > /dev/null 2>&1 || true

pm2 start ecosystem.config.cjs

pm2 save

echo ""
echo "🛡️🐺 OMEGA SHIELD V229.0 DESPLEGADO. Código fuente del enjambre HFT generado. Los depredadores están codificados, aislados en microprocesos y conectados por la espina dorsal de Redis. El ecosistema EtherAI está listo para ejecutar PM2 y comenzar la caza autónoma de Alta Frecuencia."
echo ""
echo "📊 Estado del enjambre:"
pm2 status