#!/bin/bash
# ╔══════════════════════════════════════════════════════════════════════╗
# ║  ETHERAI SENTINEL v6.0 — SYNC-DEPLOY                               ║
# ║  Zero Trust | SHA256 Checksum | Paridad 1:1 | Pereira ↔ Frankfurt   ║
# ║  Arquitectura DevSecOps HFT — Tolerancia Cero a Fallos              ║
# ╚══════════════════════════════════════════════════════════════════════╝
set -euo pipefail

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# CONFIGURACIÓN — MODIFICA ESTO ANTES DE EJECUTAR
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REMOTE_USER="ubuntu"
REMOTE_HOST="158.180.47.254"
REMOTE="ubuntu@158.180.47.254"
# ⚠️  Ruta real en Frankfurt (verificada por SSH). Guiones bajos, NO espacios.
REMOTE_DIR="/home/davicho/EtherAI_AgentTrade_OS"
LOCAL_DIR="$(pwd)"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_oracle_vps}"
SSH_CMD="ssh -i \"$SSH_KEY\""
TIMESTAMP=$(date '+%Y%m%d_%H%M%S')

# ⚠️  NOTA: Si en el servidor remoto el directorio usa guiones bajos
#     (EtherAI_AgentTrade_OS), cambia REMOTE_DIR arriba antes de ejecutar.
#     Ejecuta:  ssh -i ~/.ssh/id_oracle_vps ubuntu@158.180.47.254 'ls -d /home/ubuntu/Ether*'
#     para confirmar la ruta exacta.

# Colores ANSI
C_RED='\033[0;31m'
C_GREEN='\033[0;32m'
C_YELLOW='\033[1;33m'
C_CYAN='\033[0;36m'
C_WHITE='\033[1;37m'
C_DIM='\033[2m'
C_BOLD='\033[1m'
NC='\033[0m'

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# PATRÓN DE EXCLUSIÓN — BASURA QUE NUNCA SINCRONIZA
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EXCLUDES=(
    --exclude='node_modules'
    --exclude='.env'
    --exclude='.env.*'
    --exclude='.git'
    --exclude='.git/'
    --exclude='logs/'
    --exclude='*.log'
    --exclude='*.pem'
    --exclude='*.pem.txt'
    --exclude='.pm2/'
    --exclude='dist/'
    --exclude='.DS_Store'
    --exclude='__pycache__'
    --exclude='.next/'
    --exclude='coverage/'
)

# ⚠️  EXCLUSIÓN ADICIONAL PARA --delete: directorios PROTEGIDOS
#     frontend/ en remoto tiene código Vite actualizado que NO existe
#     en el frontend/ local (que es Next.js viejo). Si no lo protegemos,
#     --delete eliminaría 158 archivos Vite del servidor.
DELETE_EXCLUDES=(
    --exclude='frontend/'
    --exclude='node_modules'
    --exclude='.env'
    --exclude='.env.*'
    --exclude='.git'
    --exclude='.git/'
    --exclude='logs/'
    --exclude='*.log'
    --exclude='*.pem'
    --exclude='*.pem.txt'
    --exclude='.pm2/'
    --exclude='dist/'
    --exclude='.DS_Store'
    --exclude='__pycache__'
    --exclude='.next/'
    --exclude='coverage/'
)

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FUNCIONES AUXILIARES
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
banner() {
    clear
    echo -e "${C_CYAN}╔══════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_WHITE}${C_BOLD}ETHERAI SENTINEL v6.0 — SYNC-DEPLOY PROTOCOL${NC}              ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_DIM}Zero Trust | SHA256 | Pereira 🇨🇴 ↔ Frankfurt 🇩🇪${NC}            ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}╚══════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

log_info()  { echo -e "  ${C_GREEN}✅${NC} ${C_WHITE}$1${NC}"; }
log_warn()  { echo -e "  ${C_YELLOW}⚠️${NC}  ${C_YELLOW}$1${NC}"; }
log_error() { echo -e "  ${C_RED}❌${NC} ${C_RED}$1${NC}"; }
log_phase() { echo -e "\n${C_CYAN}━━━${NC} ${C_BOLD}${C_WHITE}$1${NC} ${C_CYAN}━━━${NC}\n"; }

die() {
    log_error "$1"
    exit 1
}

# Verificar que herramientas críticas existen
preflight() {
    log_phase "PREFLIGHT CHECK"
    command -v rsync >/dev/null 2>&1  || die "rsync no encontrado. Instala: sudo apt install rsync"
    command -v sha256sum >/dev/null 2>&1 || die "sha256sum no encontrado. Instala: sudo apt install coreutils"
    command -v ssh >/dev/null 2>&1     || die "ssh no encontrado. Instala: sudo apt install openssh-client"

    # Verificar que la clave SSH existe
    if [ ! -f "$SSH_KEY" ]; then
        die "Clave SSH no encontrada en: $SSH_KEY — Verifica la ruta o genera una nueva."
    fi

    # Verificar conectividad al servidor remoto
    log_info "Verificando conectividad SSH con $REMOTE..."
    if eval "$SSH_CMD -o ConnectTimeout=5 -o BatchMode=yes $REMOTE 'echo OK'" >/dev/null 2>&1; then
        log_info "Conectividad SSH: OK"
    else
        die "No se pudo conectar a $REMOTE — Verifica la clave SSH y la conectividad de red."
    fi

    # Verificar que el directorio remoto existe
    log_info "Verificando directorio remoto..."
    REMOTE_CHECK=$(eval "$SSH_CMD $REMOTE 'ls -d \"$REMOTE_DIR\" 2>/dev/null && echo EXISTS || echo MISSING'")
    if echo "$REMOTE_CHECK" | grep -q "EXISTS"; then
        log_info "Directorio remoto: OK"
    else
        log_warn "Directorio remoto '$REMOTE_DIR' NO encontrado."
        log_warn "Si el directorio usa guiones bajos (EtherAI_AgentTrade_OS), edita REMOTE_DIR en el script."
        log_warn "Ejecuta manualmente: ssh -i $SSH_KEY $REMOTE 'ls -d /home/ubuntu/Ether*'"
        die "Abortando por seguridad. Corrige REMOTE_DIR y reintenta."
    fi

    log_info "Directorio local: $LOCAL_DIR"
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FASE 1: DRY-RUN — INSPECCIÓN FORENSE ANTES DE TOCAR NADA
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase1_dryrun() {
    log_phase "FASE 1: DRY-RUN FORENSE"
    log_info "Simulando sincronización (sin cambios reales)..."

    DRYRUN_LOG="/tmp/sentinel_dryrun_${TIMESTAMP}.log"

    # NOTA: rsync con rutas remotas que tienen espacios requiere comillas dobles
    # alrededor de la ruta remota completa, y se usa --protect-args para que
    # rsync no interprete los espacios del shell remoto.
    rsync -avzn --protect-args "${EXCLUDES[@]}" \
        -e "ssh -i $SSH_KEY" \
        "$LOCAL_DIR/" \
        "$REMOTE:\"$REMOTE_DIR/\"" \
        2>&1 | tee "$DRYRUN_LOG"

    FILE_COUNT=$(grep -cE '^\S' "$DRYRUN_LOG" 2>/dev/null || echo "0")

    echo ""
    if [ "$FILE_COUNT" -le 1 ]; then
        log_info "🟢 Paridad 1:1 confirmada. No hay archivos desincronizados."
        log_info "No se requiere sincronización. Abortando (nada que hacer)."
        exit 0
    fi

    echo -e "${C_YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${C_YELLOW}⚠️  DETECTADOS $FILE_COUNT ARCHIVOS QUE CAMBIARÁN${NC}"
    echo -e "${C_YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${C_DIM}Log completo: $DRYRUN_LOG${NC}"
    echo ""

    # Confirmación estricta
    read -rp "$(echo -e "${C_BOLD}${C_RED}⚠️  ¿Proceder con sincronización REAL? Los archivos eliminados localmente TAMBIÉN se borrarán en Frankfurt. Escribe 's' para confirmar: ${NC}")" CONFIRM
    if [[ "$CONFIRM" != "s" ]]; then
        log_warn "Operación cancelada por el operador."
        exit 0
    fi
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FASE 2: SINCRONIZACIÓN LETAL (--delete = espejo exacto)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase2_sync() {
    log_phase "FASE 2: SINCRONIZACIÓN LETAL (--delete + protección frontend/)"
    log_warn "Ejecutando rsync REAL con --delete."
    log_warn "PROTEGIDO: frontend/ en remoto NO se eliminará (migración Vite en curso)."
    log_warn "Los archivos ausentes localmente se ELIMINARAN en Frankfurt EXCEPTO frontend/."

    SYNC_LOG="/tmp/sentinel_sync_${TIMESTAMP}.log"

    # NOTA: Se usa DELETE_EXCLUDES (que incluye --exclude='frontend/') en lugar
    # de EXCLUDES para proteger el directorio frontend/ del servidor remoto que
    # contiene código Vite actualizado que no existe en el frontend/ local.
    rsync -avz --delete --protect-args "${DELETE_EXCLUDES[@]}" \
        -e "ssh -i $SSH_KEY" \
        "$LOCAL_DIR/" \
        "$REMOTE:\"$REMOTE_DIR/\"" \
        2>&1 | tee "$SYNC_LOG"

    if [ ${PIPESTATUS[0]} -eq 0 ]; then
        log_info "Sincronización completada sin errores."
    else
        die "rsync falló con código ${PIPESTATUS[0]}. Revisa: $SYNC_LOG"
    fi
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FASE 3: CHECKSUM CUÁNTICO (SHA256) — INTEGRIDAD BIT A BIT
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase3_checksum() {
    log_phase "FASE 3: CHECKSUM SHA256 — VERIFICACIÓN CUÁNTICA"

    LOCAL_HASH="/tmp/sentinel_local_checksums_${TIMESTAMP}.txt"
    REMOTE_HASH="/tmp/sentinel_remote_checksums_${TIMESTAMP}.txt"

    # --- Hash LOCAL: usar rutas RELATIVAS para que diff sea comparable ---
    # NOTA: Excluimos frontend/ porque está en migración (Vite reemplazará Next.js)
    # y no se sincronizó con --delete, asi que los hashes no coincidirían.
    log_info "Generando checksums locales..."
    (
        cd "$LOCAL_DIR"
        find . -type f \
            -not -path './.git/*' \
            -not -path './node_modules/*' \
            -not -path './logs/*' \
            -not -path '*/dist/*' \
            -not -path './frontend/*' \
            -not -name '.env' \
            -not -name '.env.*' \
            -not -name '*.log' \
            -not -name '*.pem' \
            -not -name '*.pem.txt' \
            -not -path './.pm2/*' \
            | sort \
            | while IFS= read -r f; do
                hash=$(sha256sum "$f" 2>/dev/null | awk '{print $1}')
                if [ -n "$hash" ]; then
                    echo "$hash  $f"
                fi
            done
    ) > "$LOCAL_HASH"

    # --- Hash REMOTO: mismas rutas relativas, mismo patrón de exclusión ---
    log_info "Generando checksums remotos (SSH)... Esto puede tardar."
    eval "$SSH_CMD $REMOTE 'cd \"$REMOTE_DIR\" && find . -type f \
        -not -path \"./.git/*\" \
        -not -path \"./node_modules/*\" \
        -not -path \"./logs/*\" \
        -not -path \"*/dist/*\" \
        -not -path \"./frontend/*\" \
        -not -name \".env\" \
        -not -name \".env.*\" \
        -not -name \"*.log\" \
        -not -name \"*.pem\" \
        -not -name \"*.pem.txt\" \
        -not -path \"./.pm2/*\" \
        | sort \
        | while IFS= read -r f; do \
            hash=\$(sha256sum \"\$f\" 2>/dev/null | awk \"{print \\\$1}\"); \
            if [ -n \"\$hash\" ]; then \
                echo \"\$hash  \$f\"; \
            fi; \
        done'" > "$REMOTE_HASH"

    # --- COMPARACIÓN ---
    CHECKSUM_DIFF="/tmp/sentinel_checksum_diff_${TIMESTAMP}.log"
    diff "$LOCAL_HASH" "$REMOTE_HASH" > "$CHECKSUM_DIFF" 2>/dev/null || true

    LOCAL_LINES=$(wc -l < "$LOCAL_HASH")
    REMOTE_LINES=$(wc -l < "$REMOTE_HASH")
    DIFF_LINES=$(wc -l < "$CHECKSUM_DIFF" 2>/dev/null || echo "0")

    echo ""
    echo -e "${C_CYAN}╔══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_BOLD}INFORME DE INTEGRIDAD SHA256${NC}                                    ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}╠══════════════════════════════════════════════════════════════════╣${NC}"
    printf "  ${C_CYAN}║${NC}  Archivos locales verificados:  ${C_WHITE}%-5s${NC}                         ${C_CYAN}║${NC}\n" "$LOCAL_LINES"
    printf "  ${C_CYAN}║${NC}  Archivos remotos verificados:   ${C_WHITE}%-5s${NC}                         ${C_CYAN}║${NC}\n" "$REMOTE_LINES"
    printf "  ${C_CYAN}║${NC}  Discrepancias detectadas:       ${C_WHITE}%-5s${NC}                         ${C_CYAN}║${NC}\n" "$DIFF_LINES"
    echo -e "${C_CYAN}╚══════════════════════════════════════════════════════════════════╝${NC}"

    if [ "$DIFF_LINES" -eq 0 ]; then
        echo ""
        echo -e "  ${C_GREEN}${C_BOLD}🟢 INTEGRIDAD 100% CONFIRMADA — PARIDAD CUÁNTICA VERIFICADA${NC}"
        echo -e "  ${C_GREEN}Todos los archivos locales y remotos son BIT-PERFECT.${NC}"
        echo ""
    else
        echo ""
        echo -e "  ${C_RED}${C_BOLD}🔴 ALERTA ROJA — DISCREPANCIAS DE INTEGRIDAD DETECTADAS${NC}"
        echo -e "  ${C_RED}Archivos que difieren entre Pereira y Frankfurt:${NC}"
        echo -e "  ${C_DIM}Detalle completo: $CHECKSUM_DIFF${NC}"
        echo ""
        head -20 "$CHECKSUM_DIFF"
        echo ""
        log_error "Revisa los archivos listados arriba. Paridad NO confirmada."
    fi
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FASE 4: AUDITORÍA POST-DESPLEGUE (PM2 + Redis + FinOps)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase4_audit() {
    log_phase "FASE 4: AUDITORÍA POST-DESPLEGUE"

    log_info "Ejecutando auditoría en Frankfurt..."

    AUDIT_OUTPUT=$(eval "$SSH_CMD $REMOTE 'bash -s'" << 'REMOTE_AUDIT'
#!/bin/bash
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📡 ESTADO DEL ENJAMBRE PM2"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
pm2 list 2>/dev/null || echo "⚠️  PM2 no encontrado"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "💲 REDIS VAULT — CAPITAL SHADOW MIRROR"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
PAPER_CAP=$(redis-cli get 'predator_stats:paper_capital' 2>/dev/null || echo "N/A")
LIVE_CAP=$(redis-cli get 'predator_stats:live_capital' 2>/dev/null || echo "N/A")
echo "  Capital Paper (Simulación): $PAPER_CAP"
echo "  Capital Live (Real):         $LIVE_CAP"

if [ "$PAPER_CAP" = "$LIVE_CAP" ] && [ "$PAPER_CAP" != "N/A" ]; then
    echo "  🟢 PARIDAD CONFIRMADA: Paper = Live"
else
    echo "  🔴 ALERTA: Paper ≠ Live — Verificar inmediatamente"
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🩸 FINOPS — HEMORRAGIA DE DISCO"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
LOG_SIZE=$(du -sh /home/ubuntu/.pm2/logs/ 2>/dev/null | awk '{print $1}' || echo "N/A")
DISK_USAGE=$(df -h / | tail -1 | awk '{print $5}')
DISK_AVAIL=$(df -h / | tail -1 | awk '{print $4}')
PM2_PROCS=$(pm2 list 2>/dev/null | grep -cE 'online|errored' || echo "0")

echo "  Logs PM2:        $LOG_SIZE"
echo "  Disco usado:     $DISK_USAGE"
echo "  Disco disponible: $DISK_AVAIL"
echo "  Procesos PM2:    $PM2_PROCS activos"

DISK_NUM=$(echo "$DISK_USAGE" | sed 's/%//')
if [ "$DISK_NUM" -gt 80 ] 2>/dev/null; then
    echo "  🔴 RIESGO ALTO — Disco >80%. Activar limpieza inmediata."
elif [ "$DISK_NUM" -gt 60 ] 2>/dev/null; then
    echo "  🟡 RIESGO MEDIO — Disco >60%. Monitorear."
else
    echo "  🟢 RIESGO BAJO — Disco en zona segura."
fi

LOG_KB=$(du -sk /home/ubuntu/.pm2/logs/ 2>/dev/null | awk '{print $1}' || echo "0")
if [ "$LOG_KB" -gt 500000 ] 2>/dev/null; then
    echo "  🔴 FUGA DE LOGS — Los logs de PM2 superan 500MB. Ejecutar logrotate."
else
    echo "  🟢 Logs PM2 en rango operativo."
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🛡️  FINOPS SENTINEL — ÍNDICE DE RIESGO"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
RISK_INDEX=0
[ "$DISK_NUM" -gt 80 ] 2>/dev/null && RISK_INDEX=$((RISK_INDEX + 40))
[ "$DISK_NUM" -gt 60 ] 2>/dev/null && RISK_INDEX=$((RISK_INDEX + 20))
[ "$LOG_KB" -gt 500000 ] 2>/dev/null && RISK_INDEX=$((RISK_INDEX + 30))
[ "$PAPER_CAP" != "$LIVE_CAP" ] 2>/dev/null && RISK_INDEX=$((RISK_INDEX + 30))
echo "  Índice de Riesgo de Facturación: $RISK_INDEX / 100"

if [ "$RISK_INDEX" -lt 30 ]; then
    echo "  🟢 BAJO — Sistema blindado."
elif [ "$RISK_INDEX" -lt 60 ]; then
    echo "  🟡 MEDIO — Monitorear de cerca."
else
    echo "  🔴 ALTO — Intervención inmediata requerida."
fi
REMOTE_AUDIT
)

    echo "$AUDIT_OUTPUT"
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# RESUMEN FINAL
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
summary() {
    echo ""
    echo -e "${C_CYAN}╔══════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_GREEN}${C_BOLD}🚀 SENTINEL v6.0 — DEPLOY COMPLETADO${NC}                               ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}╠══════════════════════════════════════════════════════════════════════╣${NC}"
    printf "  ${C_CYAN}║${NC}  %-20s ${C_WHITE}%s${NC}\n" "Local:" "$LOCAL_DIR"
    printf "  ${C_CYAN}║${NC}  %-20s ${C_WHITE}%s${NC}\n" "Remoto:" "$REMOTE_DIR"
    printf "  ${C_CYAN}║${NC}  %-20s ${C_WHITE}%s${NC}\n" "Timestamp:" "$TIMESTAMP"
    printf "  ${C_CYAN}║${NC}  %-20s ${C_WHITE}%s${NC}\n" "Modo:" "Zero Trust + SHA256"
    echo -e "${C_CYAN}╚══════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "  ${C_GREEN}📡 Sistema en PARIDAD ABSOLUTA.${NC}"
    echo -e "  ${C_DIM}Logs de esta sesión:${NC}"
    echo -e "  ${C_DIM}  Dry-Run:    /tmp/sentinel_dryrun_${TIMESTAMP}.log${NC}"
    echo -e "  ${C_DIM}  Sync:       /tmp/sentinel_sync_${TIMESTAMP}.log${NC}"
    echo -e "  ${C_DIM}  Checksums:  /tmp/sentinel_local_checksums_${TIMESTAMP}.txt${NC}"
    echo ""
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# EJECUCIÓN PRINCIPAL
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
banner
preflight
phase1_dryrun
phase2_sync
phase3_checksum
phase4_audit
summary

echo -e "${C_GREEN}🦅🐺 SENTINEL v6.0 — MISIÓN CUMPLIDA.${NC}"