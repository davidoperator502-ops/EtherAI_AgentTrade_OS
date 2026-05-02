#!/bin/bash

FRANKFURT="ubuntu@158.180.47.254"
TUNNEL_LOG="/tmp/ssh-tunnels.log"
FRONTEND_LOG="/tmp/frontend-radar.log"
RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
NC='\033[0m'

start() {
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo -e "${CYAN}  ETHERAI RADAR REMOTO — INICIANDO SISTEMA COMPLETO${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo ""

    # 1. Limpiar procesos previos
    echo -e "${YELLOW}[1/5]${NC} Limpiando procesos previos..."
    pkill -f "[s]sh -N.*-L 3001:localhost:3001.*$FRANKFURT" 2>/dev/null || true
    pkill -f "[n]ext-server.*3000" 2>/dev/null || true
    pkill -f "[n]ext dev --port 3000" 2>/dev/null || true
    pkill -f "[n]pm run dev" 2>/dev/null || true
    pm2 kill 2>/dev/null || true
    sleep 1

    # 2. Establecer tuneles SSH
    echo -e "${YELLOW}[2/5]${NC} Estableciendo tuneles SSH a Frankfurt..."
    nohup setsid ssh -N -o StrictHostKeyChecking=no \
        -o ServerAliveInterval=60 \
        -o ServerAliveCountMax=3 \
        -L 3001:localhost:3001 \
        -L 3099:localhost:3099 \
        $FRANKFURT > $TUNNEL_LOG 2>&1 &
    TUNNEL_PID=$!
    sleep 3

    if ss -tlnp 2>/dev/null | grep -q ':3001' && ss -tlnp 2>/dev/null | grep -q ':3099'; then
        echo -e "      ${GREEN}✅ Tuneles activos${NC} (PID: $TUNNEL_PID)"
        echo -e "         localhost:3001 → Frankfurt:3001 (Backend/Socket.IO)"
        echo -e "         localhost:3099 → Frankfurt:3099 (Telemetry)"
    else
        echo -e "      ${RED}❌ Tuneles fallaron. Verifica SSH key auth a $FRANKFURT${NC}"
        exit 1
    fi

    # 3. Health check Frankfurt via tunnel
    echo -e "${YELLOW}[3/5]${NC} Verificando salud de Frankfurt..."
    HEALTH=$(curl -s --connect-timeout 5 http://localhost:3001/api/panopticon/health 2>/dev/null)
    if echo "$HEALTH" | grep -q '"online"'; then
        ONLINE=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['online'])" 2>/dev/null)
        TOTAL=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['total'])" 2>/dev/null)
        echo -e "      ${GREEN}✅ Frankfurt OK — $ONLINE/$TOTAL PM2 procesos online${NC}"
    else
        echo -e "      ${RED}⚠️  Sin respuesta de Frankfurt (tunel puede estar caido)${NC}"
    fi

    # 4. Iniciar Frontend
    echo -e "${YELLOW}[4/5]${NC} Iniciando Frontend en :3000..."
    cd "$(dirname "$0")/frontend" || { echo -e "${RED}❌ Directorio frontend no encontrado${NC}"; exit 1; }
    npm install --silent 2>/dev/null
    nohup setsid npm run dev > $FRONTEND_LOG 2>&1 &
    FRONTEND_PID=$!

    echo -e "      Esperando que Next.js arranque..."
    for i in $(seq 1 30); do
        if curl -s --connect-timeout 1 http://localhost:3000 > /dev/null 2>&1; then
            echo -e "      ${GREEN}✅ Frontend listo${NC} (PID: $FRONTEND_PID)"
            break
        fi
        sleep 1
    done

    # 5. Resumen
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo -e "${GREEN}  🛰️  RADAR REMOTO ACTIVO${NC}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
    echo ""
    echo -e "  ${GREEN}➜  Panopticon:${NC}    http://localhost:3000/panopticon"
    echo -e "  ${GREEN}➜  Combat HUD:${NC}     http://localhost:3000/panopticon/combat"
    echo -e "  ${GREEN}➜  Live Audit:${NC}     http://localhost:3000/live-audit"
    echo -e "  ${GREEN}➜  Paper Audit:${NC}    http://localhost:3000/paper-audit"
    echo -e "  ${GREEN}➜  Combat HUD (old):${NC} http://localhost:3000/combat-hud"
    echo ""
    echo -e "  ${YELLOW}Logs:${NC} tail -f $FRONTEND_LOG"
    echo -e "  ${YELLOW}Parar:${NC} ./radar.sh stop"
    echo -e "  ${YELLOW}Status:${NC} ./radar.sh status"
    echo ""
}

stop() {
    echo -e "${RED}🛑 Deteniendo Radar Remoto...${NC}"

    pkill -f "[s]sh -N.*-L 3001:localhost:3001.*$FRANKFURT" && echo -e "   ${GREEN}✅ Tuneles SSH cerrados${NC}" || echo -e "   ${YELLOW}⚠️  No habia tuneles${NC}"
    pkill -f "[n]ext-server.*3000|[n]ext dev --port 3000|[n]pm run dev" && echo -e "   ${GREEN}✅ Frontend detenido${NC}" || echo -e "   ${YELLOW}⚠️  Frontend no estaba corriendo${NC}"
    pm2 kill 2>/dev/null || true

    echo ""
    echo -e "${GREEN}✅ Radar detenido. Todo limpio.${NC}"
}

status() {
    echo -e "${CYAN}🔍 ESTADO DEL RADAR${NC}"
    echo -e "${CYAN}═══════════════════${NC}"

    echo -n "  Tuneles SSH (3001/3099): "
    if ss -tlnp 2>/dev/null | grep -q ':3001' && ss -tlnp 2>/dev/null | grep -q ':3099'; then
        echo -e "${GREEN}✅ ACTIVOS${NC}"
        ss -tlnp 2>/dev/null | grep -E ':3001|:3099' | awk '{print "     "$0}'
    else
        echo -e "${RED}❌ CAIDOS${NC}"
    fi

    echo -n "  Frontend (:3000): "
    if curl -s --connect-timeout 2 http://localhost:3000 > /dev/null 2>&1; then
        echo -e "${GREEN}✅ ACTIVO${NC}"
    else
        echo -e "${RED}❌ CAIDO${NC}"
    fi

    echo -n "  Frankfurt Backend: "
    HEALTH=$(curl -s --connect-timeout 3 http://localhost:3001/api/panopticon/health 2>/dev/null)
    if echo "$HEALTH" | grep -q '"online"'; then
        ONLINE=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['online'])" 2>/dev/null)
        TOTAL=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['total'])" 2>/dev/null)
        echo -e "${GREEN}✅ $ONLINE/$TOTAL online${NC}"
    else
        echo -e "${RED}❌ Sin respuesta${NC}"
    fi

    echo -n "  Anomalias: "
    ANOM=$(curl -s --connect-timeout 3 http://localhost:3001/api/panopticon/anomalies 2>/dev/null)
    if echo "$ANOM" | grep -q '"systemStable":true'; then
        echo -e "${GREEN}✅ SISTEMA ESTABLE${NC}"
    else
        echo -e "${YELLOW}⚠️  Verificar${NC}"
    fi

    echo ""
    echo -e "  Dashboard: ${GREEN}http://localhost:3000/panopticon${NC}"
    echo -e "  Combat:    ${GREEN}http://localhost:3000/panopticon/combat${NC}"
}

case "${1:-}" in
    start)   start ;;
    stop)    stop ;;
    status)  status ;;
    restart) stop; sleep 2; start ;;
    *)
        echo "Uso: ./radar.sh {start|stop|status|restart}"
        echo ""
        echo "  start   - Inicia tuneles SSH + Frontend local"
        echo "  stop    - Detiene todo"
        echo "  status  - Verifica estado del sistema"
        echo "  restart - Detiene y vuelve a iniciar"
        ;;
esac
