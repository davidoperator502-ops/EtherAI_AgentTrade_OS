#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════╗
# ║  ETHERAI AGENTTRADE OS v10.12 - SCRIPT DE ACTIVACIÓN TOTAL    ║
# ║  Comando: ./start-local.sh                                        ║
# ╚══════════════════════════════════════════════════════════════════════╝

set -e  # Exit on error

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}╔══════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  ETHERAI AGENTTRADE OS - ACTIVANDO SISTEMA COMPLETO    ║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════════════════════════════════════╝${NC}"
echo ""

# Función para verificar si un proceso pm2 está corriendo
check_pm2_process() {
    local name=$1
    if pm2 list | grep -q "$name.*online"; then
        echo -e "${GREEN}✅ $name ya está corriendo${NC}"
        return 0
    else
        return 1
    fi
}

# Función para iniciar proceso pm2
start_pm2_process() {
    local name=$1
    local script=$2
    local cwd=$3
    
    echo -e "${YELLOW}▶ Iniciando $name...${NC}"
    cd "$cwd" && pm2 start "$script" --name "$name" 2>/dev/null || pm2 restart "$name" --update-env
}

# 1. VERIFICAR/INICIAR BACKEND API (Puerto 3001)
echo -e "${BLUE}[1/5] Backend API (Puerto 3001)${NC}"
if ! check_pm2_process "EtherAI-Backend"; then
    start_pm2_process "EtherAI-Backend" "server.js" "/home/davicho/EtherAI_AgentTrade_OS/backend"
fi

# 2. VERIFICAR/INICIAR TELEMETRY API (Puerto 3099)
echo -e "${BLUE}[2/5] Telemetry API (Puerto 3099)${NC}"
if ! check_pm2_process "EtherAI-Telemetry"; then
    start_pm2_process "EtherAI-Telemetry" "telemetry-api.js" "/home/davicho/EtherAI_AgentTrade_OS/backend"
fi

# 3. VERIFICAR/INICIAR FRONTEND (Puerto 3000)
echo -e "${BLUE}[3/5] Frontend Next.js (Puerto 3000)${NC}"
if ! check_pm2_process "EtherAI-Frontend"; then
    echo -e "${YELLOW}▶ Iniciando EtherAI-Frontend...${NC}"
    pm2 start npm --name "EtherAI-Frontend" --cwd /home/davicho/EtherAI_AgentTrade_OS/frontend -- run dev 2>/dev/null || pm2 restart "EtherAI-Frontend" --update-env
fi

# 4. GUARDAR CONFIGURACIÓN PM2
echo -e "${BLUE}[4/5] Guardando configuración pm2...${NC}"
pm2 save > /dev/null 2>&1

# 5. VERIFICAR ENDPOINTS
echo -e "${BLUE}[5/5] Verificando endpoints...${NC}"

# Función de espera para puerto
wait_for_port() {
    local port=$1
    local name=$2
    local max_attempts=30
    local attempt=0
    while [ $attempt -lt $max_attempts ]; do
        if curl -s --connect-timeout 2 http://localhost:$port > /dev/null 2>&1; then
            echo -e "${GREEN}✅ $name (puerto $port) respondiendo${NC}"
            return 0
        fi
        attempt=$((attempt + 1))
        echo -ne "\r${YELLOW}⏳ Esperando $name (puerto $port)... ($attempt/$max_attempts)${NC}"
        sleep 2
    done
    echo -e "\r${RED}❌ $name (puerto $port) no responde tras ${max_attempts} intentos${NC}"
    return 1
}

wait_for_port 3001 "Backend API"
wait_for_port 3099 "Telemetry API"
wait_for_port 3000 "Frontend Next.js"

# MOSTRAR ESTADO FINAL
echo ""
echo -e "${BLUE}╔══════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  ESTADO FINAL DEL SISTEMA LOCAL                            ║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════════════════════════════════════╝${NC}"
pm2 list | grep -E "EtherAI-Backend|EtherAI-Telemetry|EtherAI-Frontend|online|errored"

echo ""
echo -e "${GREEN}═════════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ SISTEMA LOCAL ACTIVO${NC}"
echo -e "${GREEN}═════════════════════════════════════════════════════════════════${NC}"
echo ""
echo "🌐 URL: http://localhost:3000/panopticon"
echo ""
echo "🔍 Monitoreo:"
echo "   pm2 logs EtherAI-Backend --lines 20"
echo "   pm2 logs EtherAI-Telemetry --lines 20"
echo "   pm2 logs EtherAI-Frontend --lines 20"
echo ""
echo "🚀 Executor en Frankfurt:"
echo "   ssh ubuntu@158.180.47.254 \"pm2 logs EtherAI-Executor-LIVE --lines 20\""
echo ""

# Mostrar resumen visual
pm2 status
