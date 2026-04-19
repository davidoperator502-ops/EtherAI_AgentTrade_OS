#!/bin/bash
# OMEGA SHIELD V229.0 - Pre-flight Check
# Verifica el entorno antes de lanzar el enjambre

echo "🛡️ [OMEGA SHIELD] Verificando entorno..."
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Check Redis
if command -v redis-server &> /dev/null; then
    if redis-cli ping &> /dev/null; then
        echo -e "${GREEN}✅ Redis: ACTIVO${NC}"
    else
        echo -e "${YELLOW}⚠️  Redis: INSTALADO pero no conectado. Iniciando...${NC}"
        redis-server --daemonize yes --maxmemory 256mb --maxmemory-policy allkeys-lru
        sleep 2
        if redis-cli ping &> /dev/null; then
            echo -e "${GREEN}✅ Redis: INICIADO${NC}"
        else
            echo -e "${RED}❌ Redis: ERROR al iniciar${NC}"
        fi
    fi
elif command -v docker &> /dev/null; then
    echo -e "${YELLOW}📦 Redis: No instalado. Usando Docker...${NC}"
    docker run -d --name etherai-redis -p 6379:6379 redis:7.2-alpine --maxmemory 256mb --maxmemory-policy allkeys-lru
else
    echo -e "${RED}❌ Redis: No disponible. Instalar con: apt-get install redis-server${NC}"
    echo "   O descargar desde: https://redis.io/download"
    EXIT_CODE=1
fi

# Check Node modules
if [ -d "backend/node_modules/ioredis" ]; then
    echo -e "${GREEN}✅ ioredis: INSTALADO${NC}"
else
    echo -e "${RED}❌ ioredis: FALTA. Ejecutar: cd backend && npm install ioredis --ignore-scripts${NC}"
    EXIT_CODE=1
fi

# Check agents
for agent in scoutAgent operatorAgent riskManager; do
    if [ -f "backend/src/agents/${agent}.js" ]; then
        echo -e "${GREEN}✅ ${agent}.js: PRESENTE${NC}"
    else
        echo -e "${RED}❌ ${agent}.js: FALTA${NC}"
        EXIT_CODE=1
    fi
done

# Check ecosystem config
if [ -f "ecosystem.config.cjs" ]; then
    echo -e "${GREEN}✅ ecosystem.config.cjs: PRESENTE${NC}"
else
    echo -e "${RED}❌ ecosystem.config.cjs: FALTA${NC}"
    EXIT_CODE=1
fi

echo ""

if [ "$EXIT_CODE" == "1" ]; then
    echo -e "${RED}🛑 Entorno incompleto. Corregir errores antes de continuar.${NC}"
    exit 1
else
    echo -e "${GREEN}🛡️ [OMEGA SHIELD] Entorno VERDE. Listo para despliegue.${NC}"
    echo ""
    echo "Para iniciar el enjambre:"
    echo "  pm2 start ecosystem.config.cjs"
    echo "  pm2 save"
fi