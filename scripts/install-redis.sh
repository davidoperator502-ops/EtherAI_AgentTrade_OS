#!/bin/bash
# Install Redis on Debian 13 (Trixie)
# Ejecutar como root o con sudo

set -e

echo "📦 Instalando Redis Server..."

# Add Redis official repository
curl -fsSL https://packages.redis.io/gpg | gpg --dearmor -o /usr/share/keyrings/redis-archive-keyring.gpg 2>/dev/null || true
echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb trixie main" | tee /etc/apt/sources.list.d/redis.list > /dev/null

# Update and install
apt-get update -qq
apt-get install -y redis-server

# Configure for low-latency
redis-server --daemonize yes \
    --maxmemory 256mb \
    --maxmemory-policy allkeys-lru \
    --tcp-keepalive 60 \
    --timeout 0 \
    --save "" \
    --appendonly no

echo "✅ Redis instalado y ejecutado"
redis-cli ping