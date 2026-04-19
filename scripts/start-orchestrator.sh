#!/bin/bash

# ═══════════════════════════════════════════════════════════════════════════
#  🚀 ETHERAI ORQUESTADOR SUPREMO v12.0 - Ghost Node Real Demo Trading
#  ═══════════════════════════════════════════════════════════════════════════

# Colores para el output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# Función para imprimir con color
print_status() {
    echo -e "${GREEN}✅${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠️${NC} $1"
}

print_error() {
    echo -e "${RED}❌${NC} $1"
}

print_info() {
    echo -e "${CYAN}ℹ️${NC} $1"
}

# Banner de inicio
echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════════════════════════════════╗"
echo "║          🚀 ETHERAI ORQUESTADOR SUPREMO v12.0                         ║"
echo "║          📡 Ghost Node Real Demo Trading - Binance Demo Trading       ║"
echo -e "╚══════════════════════════════════════════════════════════════════════════╝${NC}"
echo ""

# ─────────────────────────────────────────────────────────────────────────────
#  1. KILL SWITCH - Limpiar procesos anteriores
# ─────────────────────────────────────────────────────────────────────────────
echo -e "${YELLOW}🧹 KILL SWITCH: Limpiando procesos anteriores...${NC}"
pkill -f "node server.js" 2>/dev/null || true
pkill -f "bun run server.js" 2>/dev/null || true  
pkill -f "vite" 2>/dev/null || true
pkill -f "npm run dev" 2>/dev/null || true
pkill -f "npm run dev:" 2>/dev/null || true
sleep 1
print_status "Puertos liberados (3001, 5173)"

# ─────────────────────────────────────────────────────────────────────────────
#  2. VALIDACIÓN DE ENTORNO
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🔍 VALIDACIÓN DE ENTORNO${NC}"
echo "─────────────────────────────────────────────────────"

# Get the project root directory
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT" || exit

if [ -f "backend/.env.local" ]; then
    print_status "backend/.env.local encontrado"
    
    # Verificar variables críticas
    if grep -q "BINANCE_API_KEY" backend/.env.local && grep -q "BINANCE_SECRET" backend/.env.local; then
        print_status "Credenciales de Binance configuradas"
    else
        print_warning "Credenciales de Binance no encontradas en backend/.env.local"
    fi
else
    print_error "backend/.env.local NO ENCONTRADO"
    echo "   Crea el archivo backend/.env.local con tus credenciales de Binance"
    echo "   Copia el ejemplo: cp backend/.env.example backend/.env.local"
fi

# ─────────────────────────────────────────────────────────────────────────────
#  3. CONFIGURAR VARIABLES DE ENTORNO
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}⚙️ CONFIGURANDO ENTORNO${NC}"
echo "─────────────────────────────────────────────────────"
export STREAM_MODE=true
export USE_TESTNET=true
export PORT=3001
print_status "STREAM_MODE=true"
print_status "USE_TESTNET=true"
print_status "PORT=3001"

# ─────────────────────────────────────────────────────────────────────────────
#  4. INICIO DEL GHOST NODE (Backend)
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🚀 INICIANDO GHOST NODE (Backend)${NC}"
echo "─────────────────────────────────────────────────────"
cd backend && node server.js > /tmp/etherai-server.log 2>&1 &
SERVER_PID=$!
cd ..
echo "   PID: $SERVER_PID | Logs: /tmp/etherai-server.log"
sleep 3

# Verificar que el servidor esté corriendo
if ps -p $SERVER_PID > /dev/null 2>&1; then
    print_status "Ghost Node ONLINE en puerto 3001"
else
    print_error "Error al iniciar Ghost Node. Verifica los logs:"
    echo "   tail -f /tmp/etherai-server.log"
    exit 1
fi

# ─────────────────────────────────────────────────────────────────────────────
#  5. INICIO DE LA UI (Frontend)
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🎨 INICIANDO ETHERAI UI (Frontend)${NC}"
echo "─────────────────────────────────────────────────────"

# Usar bun si está disponible, si no npm
if command -v bun &> /dev/null; then
    echo "   Usando Bun runtime..."
    cd frontend && bun run dev > /tmp/etherai-frontend.log 2>&1 &
    VITE_PID=$!
    cd ..
else
    echo "   Usando NPM runtime..."
    cd frontend && npm run dev > /tmp/etherai-frontend.log 2>&1 &
    VITE_PID=$!
    cd ..
fi

echo "   PID: $VITE_PID | Logs: /tmp/etherai-frontend.log"
sleep 5

# Verificar que Vite esté corriendo
if ps -p $VITE_PID > /dev/null 2>&1; then
    print_status "Frontend Vite ONLINE en puerto 5173"
else
    print_error "Error al iniciar Frontend. Verifica los logs:"
    echo "   tail -f /tmp/etherai-frontend.log"
    exit 1
fi

# ─────────────────────────────────────────────────────────────────────────────
#  6. APERTURA DE NAVEGADOR
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🌐 ABIENDO NAVEGADOR${NC}"
echo "─────────────────────────────────────────────────────"

# Verificar si xdg-open está disponible
if command -v xdg-open &> /dev/null; then
    xdg-open http://localhost:5173/admin 2>/dev/null &
    print_status "Navegador abierto automáticamente"
else
    print_warning "xdg-open no disponible. Abre manualmente:"
    echo "   http://localhost:5173/admin"
fi

# ─────────────────────────────────────────────────────────────────────────────
#  7. OBS STUDIO (OPCIONAL - Comentado)
# ─────────────────────────────────────────────────────────────────────────────
# Descomenta la siguiente línea si quieres abrir OBS automáticamente:
# obs &

# ─────────────────────────────────────────────────────────────────────────────
#  8. DASHBOARD DE ESTADO
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}═══════════════════════════════════════════════════════════════════════════${NC}"
echo -e "${BOLD}                       ✅ ETHERAI DESPLOYMENT COMPLETADO                     ${NC}"
echo -e "${BOLD}═══════════════════════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "${GREEN}🟢 ESTADO DE SERVICIOS${NC}"
echo "   • Ghost Node (Backend):    🟢 ONLINE  (PID: $SERVER_PID)"
echo -e "   • EtherAI UI (Frontend):  🟢 ONLINE  (PID: $VITE_PID)"
echo ""
echo -e "${CYAN}🔗 URLs DE ACCESO DIRECTO${NC}"
echo -e "   • Admin Panel:    ${BLUE}http://localhost:5173/admin${NC}"
echo -e "   • Landing Page:   ${BLUE}http://localhost:5173/${NC}"
echo -e "   • Stream HUD:     ${BLUE}http://localhost:5173/stream-hud${NC}"
echo -e "   • WebSocket:      ${BLUE}ws://localhost:3001${NC}"
echo ""
echo -e "${YELLOW}📡 COMANDOS ÚTILES${NC}"
echo "   • Ver logs del servidor:   tail -f /tmp/etherai-server.log"
echo "   • Ver logs del frontend:    tail -f /tmp/etherai-frontend.log"
echo "   • Ver todos los procesos:   ps aux | grep -E 'node|vite'"
echo "   • Detener todo:             pkill -f 'node server.js' && pkill -f 'vite'"
echo ""
echo -e "${BOLD}═══════════════════════════════════════════════════════════════════════════${NC}"
echo "   🎬 Presiona [Ctrl+C] para detener todos los procesos y salir"
echo -e "═══════════════════════════════════════════════════════════════════════════${NC}"
echo ""

# Mantener el script corriendo y mostrar logs en tiempo real
tail -f /tmp/etherai-server.log 2>/dev/null &
TAIL_PID=$!

# Esperar y capturar Ctrl+C
trap "kill $TAIL_PID $SERVER_PID $VITE_PID 2>/dev/null; echo ''; echo '🛑 Sistema detenido. ¡Hasta pronto!'; exit 0" INT TERM

wait