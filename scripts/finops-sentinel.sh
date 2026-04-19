#!/bin/bash
# ╔══════════════════════════════════════════════════════════════════════╗
# ║  ETHERAI FINOPS SENTINEL v1.0 — MODO ULTRA-DEFENSIVO               ║
# ║  Auto-Logrotate | Kill Zombies | Disk Parity | Redis Health         ║
# ║  Ejecutar desde Pereira via SSH o en crontab remoto                 ║
# ╚══════════════════════════════════════════════════════════════════════╝
set -euo pipefail

# ━━━ CONFIGURACIÓN ━━━
REMOTE="ubuntu@158.180.47.254"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_oracle_vps}"
SSH_CMD="ssh -i \"$SSH_KEY\" -o ConnectTimeout=10"
PM2_LOG_DIR="/home/ubuntu/.pm2/logs"
LOG_MAX_MB=400            # Umbral rojo: si logs > 400MB, acción inmediata
LOG_WARN_MB=200           # Umbral amarillo: si logs > 200MB, logrotate
DISK_CRITICAL_PCT=85     # Disco crítico
DISK_WARN_PCT=65         # Disco advertencia

# Colores
C_RED='\033[0;31m'; C_GREEN='\033[0;32m'; C_YELLOW='\033[1;33m'
C_CYAN='\033[0;36m'; C_WHITE='\033[1;37m'; C_BOLD='\033[1m'; NC='\033[0m'

banner() {
    clear
    echo -e "${C_CYAN}╔══════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_BOLD}${C_WHITE}FINOPS SENTINEL v1.0 — MODO ULTRA-DEFENSIVO${NC}                        ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_YELLOW}Auto-Logrotate | Kill Zombies | Disk Parity | Redis${NC}               ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}╚══════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

log_info()  { echo -e "  ${C_GREEN}✅${NC} $1"; }
log_warn()  { echo -e "  ${C_YELLOW}⚠️${NC}  $1"; }
log_crit()  { echo -e "  ${C_RED}🔴${NC} $1"; }

# ━━━ FASE 1: LOGROTATE AUTOMÁTICO ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase1_logrotate() {
    echo -e "${C_CYAN}━━━ FASE 1: LOGROTATE PM2 ━━━${NC}\n"

    LOG_SIZE_KB=$(eval "$SSH_CMD $REMOTE 'du -sk $PM2_LOG_DIR 2>/dev/null | cut -f1'" 2>/dev/null || echo "0")
    LOG_SIZE_MB=$((LOG_SIZE_KB / 1024))

    echo -e "  Tamaño actual de logs PM2: ${C_WHITE}${LOG_SIZE_MB} MB${NC}"

    if [ "$LOG_SIZE_MB" -gt "$LOG_MAX_MB" ]; then
        log_crit "🚨 HEMORRAGIA DETECTADA — Logs superan ${LOG_MAX_MB}MB"
        log_crit "Activando PURGA INMEDIATA..."
        eval "$SSH_CMD $REMOTE 'pm2 flush && pm2 reloadLogs'" 2>/dev/null
        log_info "Logs PM2 purgados (pm2 flush + reloadLogs)."

        # Verificar que la purga funcionó
        NEW_SIZE_MB=$(eval "$SSH_CMD $REMOTE 'du -sk $PM2_LOG_DIR 2>/dev/null | cut -f1'" 2>/dev/null || echo "0")
        NEW_SIZE_MB=$((NEW_SIZE_MB / 1024))
        echo -e "  Nuevo tamaño: ${C_WHITE}${NEW_SIZE_MB} MB${NC}"

    elif [ "$LOG_SIZE_MB" -gt "$LOG_WARN_MB" ]; then
        log_warn "Logs PM2 superan ${LOG_WARN_MB}MB. Ejecutando flush preventivo..."
        eval "$SSH_CMD $REMOTE 'pm2 flush && pm2 reloadLogs'" 2>/dev/null
        log_info "Flush preventivo completado."

    else
        log_info "Logs PM2 en rango operativo (${LOG_SIZE_MB}MB < ${LOG_WARN_MB}MB). Sin acción."
    fi
}

# ━━━ FASE 2: INSTALAR LOGROTATE PERMANENTE (CRONTAB) ━━━━━━━━━━━━━━━━
phase2_install_cron() {
    echo -e "\n${C_CYAN}━━━ FASE 2: LOGROTATE PERMANENTE (CRONTAB CADA 4H) ━━━${NC}\n"

    # Verificar si el cron ya existe
    CRON_EXISTS=$(eval "$SSH_CMD $REMOTE 'crontab -l 2>/dev/null | grep -c \"pm2 flush\" || echo 0'" 2>/dev/null || echo "0")

    if [ "$CRON_EXISTS" -gt 0 ]; then
        log_info "Crontab de logrotate PM2 ya existe. Verificado."
    else
        log_warn "Crontab de logrotate NO encontrado. Instalando..."
        eval "$SSH_CMD $REMOTE '(crontab -l 2>/dev/null; echo \"0 */4 * * * /usr/bin/pm2 flush >> /dev/null 2>&1\") | crontab -'" 2>/dev/null
        log_info "Crontab instalado: pm2 flush cada 4 horas."
    fi

    # Verificar logrotate del sistema
    LOGROTATE_CONF=$(eval "$SSH_CMD $REMOTE 'cat /etc/logrotate.d/pm2 2>/dev/null || echo MISSING'" 2>/dev/null)
    if echo "$LOGROTATE_CONF" | grep -q "MISSING"; then
        log_warn "logrotate.d/pm2 no existe. Creando configuración permanente..."
        eval "$SSH_CMD $REMOTE 'sudo tee /etc/logrotate.d/pm2 > /dev/null << LOGR
$PM2_LOG_DIR/*.log {
    rotate 3
    daily
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
    maxsize 100M
}
LOGR
'" 2>/dev/null && log_info "logrotate.d/pm2 instalado con maxsize 100MB." || log_warn "No se pudo instalar logrotate (¿sin sudo?). Usa crontab como alternativa."
    else
        log_info "logrotate.d/pm2 ya configurado."
    fi
}

# ━━━ FASE 3: KILL PROCESOS ZOMBIE/FUGITIVOS ━━━━━━━━━━━━━━━━━━━━━━━━━
phase3_kill_zombies() {
    echo -e "\n${C_CYAN}━━━ FASE 3: CAZA DE ZOMBIES Y PROCESOS FUGITIVOS ━━━${NC}\n"

    # Verificar PM2 processes en estado errored o stopped
    ZOMBIE_COUNT=$(eval "$SSH_CMD $REMOTE 'pm2 list 2>/dev/null | grep -cE \"errored|stopped\" || echo 0'" 2>/dev/null || echo "0")

    if [ "$ZOMBIE_COUNT" -gt 0 ]; then
        log_warn "Detectados $ZOMBIE_COUNT procesos en estado errored/stopped."
        echo -e "  ${C_YELLOW}Procesos zombie:${NC}"
        eval "$SSH_CMD $REMOTE 'pm2 list 2>/dev/null | grep -E \"errored|stopped\"" 2>/dev/null || true

        read -rp "$(echo -e "${C_BOLD}${C_RED}¿Eliminar procesos zombie de PM2? (s/N): ${NC}")" CONFIRM
        if [[ "$CONFIRM" == "s" ]]; then
            eval "$SSH_CMD $REMOTE 'pm2 deleteErrored 2>/dev/null; pm2 resurrect 2>/dev/null'" 2>/dev/null || true
            log_info "Zombies eliminados."
        else
            log_warn "Zombies conservados por decisión del operador."
        fi
    else
        log_info "No hay procesos zombie/errored en PM2. Enjambre limpio."
    fi

    # Verificar procesos node huérfanos (sin PM2)
    ORPHANS=$(eval "$SSH_CMD $REMOTE 'ps aux | grep node | grep -v pm2 | grep -v grep | grep -v watchdog | wc -l'" 2>/dev/null || echo "0")
    echo -e "  Procesos Node fuera de PM2: ${C_WHITE}${ORPHANS}${NC}"
}

# ━━━ FASE 4: DISK PARITY + REDIS HEALTH ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase4_health() {
    echo -e "\n${C_CYAN}━━━ FASE 4: DISK PARITY + REDIS HEALTH ━━━${NC}\n"

    # Disco
    DISK_USED_PCT=$(eval "$SSH_CMD $REMOTE 'df -h / | tail -1 | awk \"{print \\\$5}\" | sed s/%//'" 2>/dev/null || echo "0")
    DISK_AVAIL=$(eval "$SSH_CMD $REMOTE 'df -h / | tail -1 | awk \"{print \\\$4}\"'" 2>/dev/null || echo "?")

    echo -e "  Disco usado:     ${C_WHITE}${DISK_USED_PCT}%${NC} (${DISK_AVAIL} disponible)"

    if [ "$DISK_USED_PCT" -gt "$DISK_CRITICAL_PCT" ] 2>/dev/null; then
        log_crit "🚨 DISCO CRÍTICO — ${DISK_USED_PCT}% > ${DISK_CRITICAL_PCT}%"
    elif [ "$DISK_USED_PCT" -gt "$DISK_WARN_PCT" ] 2>/dev/null; then
        log_warn "Disco alto — ${DISK_USED_PCT}% > ${DISK_WARN_PCT}%"
    else
        log_info "Disco en zona segura."
    fi

    # Redis
    PAPER=$(eval "$SSH_CMD $REMOTE 'redis-cli get predator_stats:paper_capital'" 2>/dev/null || echo "N/A")
    LIVE=$(eval "$SSH_CMD $REMOTE 'redis-cli get predator_stats:live_capital'" 2>/dev/null || echo "N/A")

    echo -e "  Capital Paper:   ${C_WHITE}\$${PAPER}${NC}"
    echo -e "  Capital Live:    ${C_WHITE}\$${LIVE}${NC}"

    if [ "$PAPER" = "$LIVE" ] && [ "$PAPER" != "N/A" ]; then
        log_info "🟢 Paridad Paper/Live CONFIRMADA (\$${PAPER})"
    else
        log_crit "🔴 DISCREPANCIA Paper ≠ Live — INTERVENCIÓN INMEDIATA"
    fi

    # PM2 count
    ONLINE=$(eval "$SSH_CMD $REMOTE 'pm2 list 2>/dev/null | grep -cE \"online\" || echo 0'" 2>/dev/null || echo "0")
    ERRORED=$(eval "$SSH_CMD $REMOTE 'pm2 list 2>/dev/null | grep -cE \"errored|stopped\" || echo 0'" 2>/dev/null || echo "0")
    echo -e "  PM2 Online:      ${C_WHITE}${ONLINE}${NC}"
    echo -e "  PM2 Errored:     ${C_WHITE}${ERRORED}${NC}"
}

# ━━━ FASE 5: ÍNDICE DE RIESGO FINOPS ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
phase5_risk_index() {
    echo -e "\n${C_CYAN}━━━ FASE 5: ÍNDICE DE RIESGO FINOPS ━━━${NC}\n"

    RISK=0

    # Factor 1: Disco
    DISK_NUM=$(eval "$SSH_CMD $REMOTE 'df -h / | tail -1 | awk \"{print \\\$5}\" | sed s/%//'" 2>/dev/null || echo "0")
    [ "$DISK_NUM" -gt 80 ] 2>/dev/null && RISK=$((RISK + 40))
    [ "$DISK_NUM" -gt 65 ] 2>/dev/null && RISK=$((RISK + 20))

    # Factor 2: Logs
    LOG_KB=$(eval "$SSH_CMD $REMOTE 'du -sk $PM2_LOG_DIR 2>/dev/null | cut -f1'" 2>/dev/null || echo "0")
    [ "$LOG_KB" -gt 400000 ] 2>/dev/null && RISK=$((RISK + 30))

    # Factor 3: Paridad Paper/Live
    PAPER=$(eval "$SSH_CMD $REMOTE 'redis-cli get predator_stats:paper_capital'" 2>/dev/null || echo "N/A")
    LIVE=$(eval "$SSH_CMD $REMOTE 'redis-cli get predator_stats:live_capital'" 2>/dev/null || echo "N/A")
    [ "$PAPER" != "$LIVE" ] 2>/dev/null && RISK=$((RISK + 30))

    # Factor 4: Procesos errored
    ERR=$(eval "$SSH_CMD $REMOTE 'pm2 list 2>/dev/null | grep -cE \"errored|stopped\" || echo 0'" 2>/dev/null || echo "0")
    [ "$ERR" -gt 0 ] 2>/dev/null && RISK=$((RISK + 20))

    echo -e "${C_CYAN}╔════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${C_CYAN}║${NC}  ${C_BOLD}RADAR FINOPS SENTINEL${NC}                                            ${C_CYAN}║${NC}"
    echo -e "${C_CYAN}╠════════════════════════════════════════════════════════════════╣${NC}"
    printf "  ${C_CYAN}║${NC}  %-25s ${C_WHITE}%-10s${NC}                                  ${C_CYAN}║${NC}\n" "Disco usado:" "${DISK_NUM}%"
    printf "  ${C_CYAN}║${NC}  %-25s ${C_WHITE}%-10s${NC}                                  ${C_CYAN}║${NC}\n" "Logs PM2:" "$((LOG_KB / 1024))MB"
    printf "  ${C_CYAN}║${NC}  %-25s ${C_WHITE}%-10s${NC}                                  ${C_CYAN}║${NC}\n" "Paridad Paper/Live:" "\$${PAPER}"
    printf "  ${C_CYAN}║${NC}  %-25s ${C_WHITE}%-10s${NC}                                  ${C_CYAN}║${NC}\n" "PM2 Errored:" "${ERR}"
    echo -e "${C_CYAN}╠════════════════════════════════════════════════════════════════╣${NC}"

    if [ "$RISK" -lt 20 ]; then
        echo -e "${C_CYAN}║${NC}  ${C_GREEN}${C_BOLD}🟢 RIESGO BAJO — Índice: ${RISK}/100${NC}                          ${C_CYAN}║${NC}"
        echo -e "${C_CYAN}║${NC}  ${C_GREEN}Sistema blindado. Sin intervención necesaria.${NC}              ${C_CYAN}║${NC}"
    elif [ "$RISK" -lt 50 ]; then
        echo -e "${C_CYAN}║${NC}  ${C_YELLOW}${C_BOLD}🟡 RIESGO MEDIO — Índice: ${RISK}/100${NC}                       ${C_CYAN}║${NC}"
        echo -e "${C_CYAN}║${NC}  ${C_YELLOW}Monitorear de cerca. Considerar acción preventiva.${NC}        ${C_CYAN}║${NC}"
    else
        echo -e "${C_CYAN}║${NC}  ${C_RED}${C_BOLD}🔴 RIESGO ALTO — Índice: ${RISK}/100${NC}                          ${C_CYAN}║${NC}"
        echo -e "${C_CYAN}║${NC}  ${C_RED}INTERVENCIÓN INMEDIATA REQUERIDA.${NC}                           ${C_CYAN}║${NC}"
    fi
    echo -e "${C_CYAN}╚════════════════════════════════════════════════════════════════╝${NC}"
}

# ━━━ EJECUCIÓN ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
banner
phase1_logrotate
phase2_install_cron
phase3_kill_zombies
phase4_health
phase5_risk_index
echo ""
echo -e "${C_GREEN}${C_BOLD}🦅 FINOPS SENTINEL v1.0 — AUDITORÍA COMPLETADA.${NC}"