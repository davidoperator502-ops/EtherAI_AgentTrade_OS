#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# ETHERAI OMNI DEPLOY SCRIPT
# ═══════════════════════════════════════════════════════════════════════════
# Sube y ejecuta los scripts de auditoría y recuperación en Frankfurt
#
# USO: bash scripts/deploy-omni.sh [opcion]
#
# OPCIONES:
#   audit      - Solo ejecutar auditoría
#   recovery   - Solo ejecutar recuperación
#   full       - Recovery + Audit (default)
#   ssh        - Solo abrir terminal SSH
# ═══════════════════════════════════════════════════════════════════════════

# Configuración
SERVER="ubuntu@158.180.47.254"
REMOTE_PATH="/home/davicho/EtherAI_AgentTrade_OS/backend"
SCRIPTS=(
    "global-omni-audit.cjs"
    "global-omni-recovery.cjs"
)

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

log() {
    echo -e "${CYAN}[ETHERAI]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[✓]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[⚠]${NC} $1"
}

log_error() {
    echo -e "${RED}[✗]${NC} $1"
}

# Verificar conectividad
check_connectivity() {
    log "Verificando conectividad con Frankfurt..."
    if ping -c 1 -W 2 158.180.47.254 > /dev/null 2>&1; then
        log_success "Frankfurt reachable"
        return 0
    else
        log_error "Frankfurt no accesible"
        return 1
    fi
}

# Subir scripts
upload_scripts() {
    log "Subiendo scripts a Frankfurt..."
    
    for script in "${SCRIPTS[@]}"; do
        local_path="$REMOTE_PATH/scripts/$script"
        if [ -f "$local_path" ]; then
            log "  ↳ Subiendo $script..."
            scp -o ConnectTimeout=10 "$local_path" "$SERVER:$REMOTE_PATH/scripts/" 2>/dev/null
            if [ $? -eq 0 ]; then
                log_success "$script subido"
            else
                log_error "Error al subir $script"
                return 1
            fi
        else
            log_error "No encontrado: $local_path"
            return 1
        fi
    done
    
    log_success "Todos los scripts subidos"
    return 0
}

# Ejecutar remotely
exec_remote() {
    local cmd="$1"
    log "Ejecutando en Frankfurt: $cmd"
    ssh -o ConnectTimeout=10 "$SERVER" "cd $REMOTE_PATH && $cmd"
}

# Menú de opciones
case "${1:-full}" in
    audit)
        check_connectivity || exit 1
        upload_scripts || exit 1
        exec_remote "node scripts/global-omni-audit.cjs"
        ;;
    
    recovery)
        check_connectivity || exit 1
        upload_scripts || exit 1
        exec_remote "node scripts/global-omni-recovery.cjs"
        ;;
    
    full)
        check_connectivity || exit 1
        upload_scripts || exit 1
        echo ""
        echo "══════════════════════════════════════════════════════════════════"
        log "EJECUTANDO RECUPERACIÓN..."
        echo "══════════════════════════════════════════════════════════════════"
        exec_remote "node scripts/global-omni-recovery.cjs"
        echo ""
        echo "══════════════════════════════════════════════════════════════════"
        log "EJECUTANDO AUDITORÍA..."
        echo "══════════════════════════════════════════════════════════════════"
        exec_remote "node scripts/global-omni-audit.cjs"
        ;;
    
    ssh)
        log "Abriendo terminal SSH..."
        ssh -o ConnectTimeout=10 "$SERVER"
        ;;
    
    pm2-status)
        check_connectivity || exit 1
        exec_remote "pm2 list"
        ;;
    
    pm2-restart)
        check_connectivity || exit 1
        log_warn "Reiniciando todos los procesos PM2..."
        exec_remote "pm2 delete all && cd $REMOTE_PATH && pm2 start ecosystem.config.cjs && pm2 list"
        ;;
    
    dashboard)
        check_connectivity || exit 1
        log "Iniciando Quantum Oracle Dashboard..."
        exec_remote "cd $REMOTE_PATH && node scripts/quantum-oracle-dashboard.js"
        ;;
    
    help|--help|-h)
        echo ""
        echo "╔══════════════════════════════════════════════════════════════════╗"
        echo "║           ETHERAI OMNI DEPLOY - AYUDA                           ║"
        echo "╚══════════════════════════════════════════════════════════════════╝"
        echo ""
        echo "USO: $0 [opcion]"
        echo ""
        echo "OPCIONES:"
        echo "  audit           - Ejecutar solo auditoría"
        echo "  recovery        - Ejecutar solo recuperación"
        echo "  full            - Recovery + Audit (default)"
        echo "  ssh             - Abrir terminal SSH"
        echo "  pm2-status      - Ver estado de PM2"
        echo "  pm2-restart     - Reiniciar todos los procesos"
        echo "  dashboard       - Iniciar Quantum Oracle Dashboard"
        echo "  help            - Mostrar esta ayuda"
        echo ""
        echo "EJEMPLOS:"
        echo "  $0 full           # Recovery + Audit"
        echo "  $0 audit          # Solo auditoría"
        echo "  $0 pm2-restart    # Reiniciar todo"
        echo ""
        ;;
    
    *)
        log_error "Opción desconocida: $1"
        echo "Usa '$0 help' para ver las opciones disponibles"
        exit 1
        ;;
esac

echo ""
log_success "Operación completada"
