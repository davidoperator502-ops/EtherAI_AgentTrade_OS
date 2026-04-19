#!/bin/bash
# ===================================================================
# FLEET COMMAND - Script de Despliegue
# EtherAI AgentTrade OS - V89.1
# ===================================================================

set -e

echo "🚀 INICIANDO DESPLIEGUE - FLEET COMMAND V89.1"
echo "==============================================="

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Funciones
log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Verificar Node.js
log_info "Verificando Node.js..."
node --version || { log_error "Node.js no está instalado"; exit 1; }

# Verificar Puerto 3001
log_info "Verificando puerto 3001..."
if lsof -i :3001 > /dev/null 2>&1; then
    log_warn "Puerto 3001 en uso. Deteniendo proceso anterior..."
    lsof -i :3001 | grep LISTEN | awk '{print $2}' | xargs -r kill -9 2>/dev/null || true
    sleep 2
fi

# Instalar dependencias si es necesario
if [ ! -d "node_modules" ]; then
    log_info "Instalando dependencias..."
    npm install
fi

# Verificar configuración
log_info "Verificando configuración de Fleet..."
if [ -f "data/fleetConfig.json" ]; then
    log_info "Configuración existente encontrada"
    cat data/fleetConfig.json
else
    log_warn "No hay configuración previa. Usando valores por defecto."
fi

# Iniciar Backend
log_info "Iniciando Backend..."
cd backend
PORT=3001 node --env-file=.env.local server.js &
BACKEND_PID=$!
cd ..

# Esperar a que inicie
log_info "Esperando a que el servidor inicie..."
sleep 5

# Verificar que el servidor esté corriendo
if curl -s http://localhost:3001/api/admin/fleet/config > /dev/null; then
    log_info "✅ Backend iniciado correctamente"
else
    log_error "❌ Error al iniciar backend"
    exit 1
fi

# Iniciar Frontend (solo desarrollo)
if [ "$1" == "dev" ]; then
    log_info "Iniciando Frontend..."
    cd frontend
    npm run dev &
    FRONTEND_PID=$!
    cd ..
    log_info "Frontend iniciado en puerto 8080"
fi

echo ""
echo "==============================================="
echo "🎉 DESPLIEGUE COMPLETADO"
echo "==============================================="
echo "Backend API: http://localhost:3001"
echo "Fleet Config: http://localhost:3001/api/admin/fleet/config"
if [ "$1" == "dev" ]; then
    echo "Frontend: http://localhost:8080"
fi
echo ""
echo "Endpoints disponibles:"
echo "  - GET  /api/admin/fleet/config"
echo "  - POST /api/admin/fleet/config"
echo "  - GET  /api/admin/fleet/metrics"
echo "  - GET  /api/admin/fleet/profiles"
echo "  - GET  /api/admin/fleet/history"
echo "  - GET  /api/admin/fleet/backtest"
echo "  - GET  /api/fleet/public/status"
echo ""
echo "PIDs: Backend=$BACKEND_PID"
echo "==============================================="
