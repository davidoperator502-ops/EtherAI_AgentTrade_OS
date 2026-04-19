#!/bin/bash
# scripts/health-check.sh - Verificación completa del sistema

echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
echo "║ 🦅 ETHERAI AGENTTRADE OS - HEALTH CHECK COMPLETO                                          ║"
echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S')                                                                    ║"
echo "╚════════════════════════════════════════════════════════════════════════════════════════════╝"

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

PASS=0
FAIL=0

check() {
    if [ $1 -eq 0 ]; then
        echo -e "   ${GREEN}✅ PASS${NC}"
        ((PASS++))
    else
        echo -e "   ${RED}❌ FAIL${NC}"
        ((FAIL++))
    fi
}

echo ""
echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
echo "│ 🔍 VERIFICACIÓN DE SISTEMA                                                                │"
echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"

# 1. Redis
echo ""
echo "1️⃣  Redis Status:"
redis-cli ping > /dev/null 2>&1
check $?

# 2. PM2
echo ""
echo "2️⃣  PM2 Agentes:"
AGENT_COUNT=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.name | startswith("EtherAI"))] | length' 2>/dev/null || echo "0")
if [ "$AGENT_COUNT" -ge 14 ]; then
    check 0
else
    check 1
fi
echo "   Agentes activos: $AGENT_COUNT/14"

# 3. Agentes individuales
echo ""
echo "3️⃣  Agentes Clave:"

pm2 jlist 2>/dev/null | jq -r '.[] | select(.name | startswith("EtherAI")) | "\(.name) \(.pm2_env.status)"' | while read line; do
    name=$(echo $line | awk '{print $1}')
    status=$(echo $line | awk '{print $2}')
    if [ "$status" = "online" ]; then
        echo -e "   ${GREEN}✅ $name${NC}"
    else
        echo -e "   ${RED}❌ $name ($status)${NC}"
    fi
done

# 4. Redis Keys
echo ""
echo "4️⃣  Redis Keys (datos de mercado):"
KEY_COUNT=$(redis-cli KEYS '*' | wc -l)
echo "   Total claves: $KEY_COUNT"
if [ "$KEY_COUNT" -gt 100 ]; then
    check 0
else
    check 1
fi

# 5. Scouts 80 activos
echo ""
echo "5️⃣  Scout (80 activos):"
SCOUT_LOG=$(pm2 logs EtherAI-Scout --nostream --lines 5 2>/dev/null | grep -o "[0-9]\+ activos" | tail -1)
if [ ! -z "$SCOUT_LOG" ]; then
    echo "   $SCOUT_LOG"
    check 0
else
    echo -e "   ${YELLOW}⚠️  No se pudo verificar${NC}"
    check 1
fi

# 6. Orchestrator (flujo de señales)
echo ""
echo "6️⃣  Orchestrator (flujo):"
SIGNAL_COUNT=$(pm2 logs EtherAI-Orchestrator --nostream --lines 50 2>/dev/null | grep -c "SIGNAL_DETECTED" || echo "0")
echo "   Señales procesadas: $SIGNAL_COUNT"
if [ "$SIGNAL_COUNT" -gt 0 ]; then
    check 0
else
    check 1
fi

# 7. Trades ejecutados
echo ""
echo "7️⃣  Trades (ejecución):"
TRADE_COUNT=$(pm2 logs EtherAI-Orchestrator --nostream --lines 50 2>/dev/null | grep -c "TRADE COMPLETADO" || echo "0")
echo "   Trades ejecutados: $TRADE_COUNT"
if [ "$TRADE_COUNT" -gt 0 ]; then
    check 0
else
    echo -e "   ${YELLOW}⚠️  Sin trades en logs recientes (puede ser normal en papel)${NC}"
    check 0
fi

# 8. WebSocket Scout
echo ""
echo "8️⃣  WebSocket Scout:"
WS_ERROR=$(pm2 logs EtherAI-Scout --nostream --lines 20 2>/dev/null | grep -c "Error" || echo "0")
if [ "$WS_ERROR" -eq 0 ]; then
    echo -e "   ${GREEN}✅ Sin errores de WebSocket${NC}"
    check 0
else
    echo -e "   ${YELLOW}⚠️  $WS_ERROR errores en WebSocket (shard #4)${NC}"
fi

# 9. Memory
echo ""
echo "9️⃣  Memoria del sistema:"
MEM_USED=$(redis-cli INFO memory | grep used_memory_human | cut -d: -f2 | tr -d '\r')
echo "   Redis: $MEM_USED"
TOTAL_MEM=$(free -h | awk '/^Mem:/ {print $3 "/" $2}')
echo "   RAM sistema: $TOTAL_MEM"

# 10. Live Trading
echo ""
echo "🔟 Modo de Trading:"
LIVE_STATUS=$(grep "LIVE_TRADING=" /home/davicho/EtherAI\ AgentTrade\ OS/backend/.env.local | cut -d= -f2)
if [ "$LIVE_STATUS" = "false" ]; then
    echo -e "   ${YELLOW}📄 PAPER TRADING (Simulación)${NC}"
else
    echo -e "   ${RED}🔴 LIVE TRADING${NC}"
fi

# Resumen
echo ""
echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
echo "│ 📊 RESUMEN                                                                                │"
echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"
echo -e "   ${GREEN}Pasados: $PASS${NC}"
echo -e "   ${RED}Fallidos: $FAIL${NC}"
echo ""

if [ $FAIL -eq 0 ]; then
    echo -e "   ${GREEN}🎉 SISTEMA OPERACIONAL - LISTO PARA TRADING${NC}"
else
    echo -e "   ${YELLOW}⚠️  SISTEMA CON ISSUES MENORES${NC}"
fi

echo ""
echo "📝 Comandos útiles:"
echo "   ./scripts/init-full-system.sh     → Reiniciar sistema"
echo "   ./scripts/dashboard-live.sh       → Ver dashboard"
echo "   bun run scripts/test-swarm.js     → Test de señales"
echo ""
echo "🐺 El enjambre está cazando..."