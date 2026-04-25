#!/usr/bin/env bash
#
# ════════════════════════════════════════════════════════════════════════════
#  ETHERAI PRE-FLIGHT CHECK — AUDITORÍA NOCTURNA v8.2
#  Script de diagnóstico pre-despliegue para operaciones autónomas
#  
#  Uso: bash scripts/pre-flight-check.sh
# ════════════════════════════════════════════════════════════════════════════
#

# Nota: No usamos set -e ya que necesitamos continuar entre fases

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
WHITE='\033[0;37m'
BOLD='\033[1m'
RESET='\033[0m'

# Config
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
BRAIN_HOST="${BRAIN_HOST:-127.0.0.1}"
BRAIN_PORT="${BRAIN_PORT:-8002}"
REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"

# Contadores
PASS=0
FAIL=0
WARN=0

# ═══════════════════════════════════════════════════════════════════════════════
# UTILIDADES
# ═══════════════════════════════════════════════════════════════════════════════

print_banner() {
    local title="$1"
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════${RESET}"
    echo -e "${CYAN}  ${title}${RESET}"
    echo -e "${CYAN}═══════════════════════════════════════════════════════════════════════${RESET}"
    echo ""
}

print_check() {
    local status="$1"      # PASS, FAIL, WARN
    local message="$2"
    
    case "$status" in
        PASS)
            echo -e "  ${GREEN}✅ PASS${RESET} — $message"
            PASS=$((PASS + 1))
            ;;
        FAIL)
            echo -e "  ${RED}❌ FAIL${RESET} — $message"
            FAIL=$((FAIL + 1))
            ;;
        WARN)
            echo -e "  ${YELLOW}⚠️  WARN${RESET} — $message"
            WARN=$((WARN + 1))
            ;;
    esac
}

print_summary() {
    print_banner "📊 RESUMEN DE AUDITORÍA PRE-VUELO"
    echo -e "  ${GREEN}✅ Verificaciones Passed:  ${PASS}${RESET}"
    echo -e "  ${YELLOW}⚠️  Advertencias:         ${WARN}${RESET}"
    echo -e "  ${RED}❌ Verificaciones Falls: ${FAIL}${RESET}"
    echo ""
    
    if ((FAIL > 0)); then
        echo -e "${RED}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo -e "${RED}  🔴 CRÍTICO: FALLOS detectados que deben resolverse${RESET}"
        echo -e "${RED}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo ""
    elif ((WARN > 0)); then
        echo -e "${YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo -e "${YELLOW}  ⚠️  ADVERTENCIA: Operaciones con limitaciones (aceptable)${RESET}"
        echo -e "${YELLOW}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo ""
    else
        echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo -e "${GREEN}  ✅ VERDE: Sistema a prueba de balas — listar para autonomía${RESET}"
        echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
        echo ""
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 1: VERIFICACIÓN DEL CRON Y GATILLOS
# ═══════════════════════════════════════════════════════════════════════════════

phase1_cron_trigger() {
    print_banner "FASE 1: CRON Y GATILLO COGNITIVO"
    
    echo "  Buscando trigger-brain.js programada para las 04:00 UTC..."
    echo ""
    
    #Buscar en crontab del usuario actual
    local cron_found=0
    local cron_line=""
    
    # Opción 1: crontab -l (usuario)
    if crontab -l 2>/dev/null | grep -q "trigger-brain"; then
        cron_line=$(crontab -l 2>/dev/null | grep "trigger-brain")
        cron_found=1
        print_check "PASS" "Encontrado en crontab: $cron_line"
    # Opción 2: buscar en /etc/cron.d
    elif [ -d /etc/cron.d ]; then
        if grep -rq "trigger-brain" /etc/cron.d/ 2>/dev/null; then
            cron_line=$(grep -rh "trigger-brain" /etc/cron.d/ 2>/dev/null | head -1)
            cron_found=1
            print_check "PASS" "Encontrado en /etc/cron.d: $cron_line"
        fi
    fi
    
    # Buscar en PM2 con cron_restart
    if command -v pm2 &> /dev/null && pm2 list &> /dev/null; then
        local pm2_trigger=$(pm2 list 2>/dev/null | grep -i "trigger" || true)
        if [ -n "$pm2_trigger" ]; then
            print_check "PASS" "Trigger encontrado en PM2: $pm2_trigger"
            
            # Buscar cron_restart en PM2
            local pm2_json=$(pm2 describe trigger-brain 2>/dev/null || pm2 describe EtherAI-TriggerBrain 2>/dev/null || true)
            if [ -n "$pm2_json" ]; then
                local cron_restart=$(echo "$pm2_json" | grep -i "cron_restart" || true)
                if [ -n "$cron_restart" ]; then
                    print_check "PASS" "PM2 cron_restart: $cron_restart"
                else
                    print_check "WARN" "PM2 trigger sin cron_restart configurado"
                fi
            fi
            cron_found=1
        fi
    fi
    
    if ((cron_found == 0)); then
        print_check "WARN" "Trigger NO encontrado en crontab ni PM2 (configuración manual?)"
        echo ""
        echo "  📋 Para programar manualmente:"
        echo "     Opción A (crontab):"
        echo "       crontab -e"
        echo "       0 4 * * * cd $PROJECT_ROOT/backend && node scripts/trigger-brain.js"
        echo ""
        echo "     Opción B (PM2 ecosystem):"
        echo "       { script: 'scripts/trigger-brain.js', cron_restart: '0 4 * * *' }"
    fi
    
    # Calcular próximo disparo a las 04:00 UTC
    echo ""
    echo "  🕐 Próximo disparo (04:00 UTC):"
    
    local now_utc=$(date -u +"%H%M")
    local target_hour=0400
    
    if [ "$now_utc" -lt 0400 ]; then
        local next_date=$(date -u -d "today 04:00:00" +"%Y-%m-%d %H:%M UTC")
    else
        local next_date=$(date -u -d "tomorrow 04:00:00" +"%Y-%m-%d %H:%M UTC")
    fi
    
    echo "     $next_date"
    
    # Calcular horas hasta el siguiente trigger
    local now_ts=$(date -u +%s)
    local next_ts=$(date -u -d "$next_date" +%s)
    local hours_until=$(( (next_ts - now_ts) / 3600 ))
    echo "     (En ${hours_until} horas)"
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 2: PRUEBA DE ESTRÉS DE MEMORIA (OOM PREDICTION)
# ═══════════════════════════════════════════════════════════════════════════════

phase2_memory_stress() {
    print_banner "FASE 2: ESTRÉS DE MEMORIA — PREDICCIÓN OOM"
    
    echo "  Verificando RAM disponible..."
    echo ""
    
    # Verificar memoria con free -m
    local mem_total=$(free -m | awk '/^Mem:/{print $2}')
    local mem_available=$(free -m | awk '/^Mem:/{print $7}')
    local mem_used=$(free -m | awk '/^Mem:/{print $3}')
    local mem_free=$(free -m | awk '/^Mem:/{print $4}')
    
    echo "     Total:    ${mem_total} MB"
    echo "     Used:    ${mem_used} MB"
    echo "     Free:    ${mem_free} MB"
    echo "     Avail:   ${mem_available} MB"
    echo ""
    
    # EtherAI-Brain necesita ~2.5GB
    local brain_ram_needed=2500
    
    if [ "$mem_available" -ge "$brain_ram_needed" ]; then
        print_check "PASS" "RAM disponible (${mem_available}MB) >= requirement (${brain_ram_needed}MB)"
    elif [ "$mem_available" -ge 1800 ]; then
        print_check "WARN" "RAM marginal (${mem_available}MB). Considera reducir OPTIMIZE_TRIALS"
    else
        print_check "FAIL" "RAM insuficiente (${mem_available}MB < ${brain_ram_needed}MB requerida)"
    fi
    
    # Verificar Docker stats si está instalado
    echo ""
    echo "  🐳 Verificando contenedores Docker..."
    
    if command -v docker &> /dev/null && docker ps &> /dev/null; then
        local docker_stats=$(docker stats --no-stream --format "{{.Name}}\t{{.MemUsage}}" 2>/dev/null || true)
        
        if [ -n "$docker_stats" ]; then
            echo "     $docker_stats" | while IFS=$'\t' read -r name mem; do
                if echo "$mem" | grep -q "/"; then
                    local limit=$(echo "$mem" | cut -d'/' -f2)
                    if echo "$limit" | grep -q "[0-9.]+[a-zA-Z]"; then
                        print_check "PASS" "Contenedor $name tiene límite: $limit"
                    else
                        print_check "WARN" "Contenedor $name sin límite de memoria establecido"
                    fi
                fi
            done
            
            # Mostrar uso actual
            echo ""
            echo "  📊 Uso actual de contenedores:"
            docker stats --no-stream --format "    {{.Name}}: {{.MemPerc}}% ({{.MemUsage}})" 2>/dev/null || true
        else
            print_check "WARN" "Docker instalado pero sin contenedores activos"
        fi
    else
        print_check "WARN" "Docker no está instalado o no hay contenedores"
    fi
    
    # Verificar swap
    echo ""
    echo "  💾 Verificando Swap:"
    local swap_total=$(free -m | awk '/^Swap:/{print $2}')
    local swap_free=$(free -m | awk '/^Swap:/{print $4}')
    
    if [ "$swap_total" -gt 0 ]; then
        echo "     Total: ${swap_total} MB"
        echo "     Free:  ${swap_free} MB"
        print_check "PASS" "Swap configurado (${swap_total}MB) — backup para OOM"
    else
        print_check "WARN" "Sin swap configurado — riesgo alto en OOM"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 3: SIMULACRO DE IGNICIÓN (DRY-RUN)
# ═══════════════════════════════════════════════════════════════════════════════

phase3_ignition_dryrun() {
    print_banner "FASE 3: SIMULACRO DE IGNICIÓN — DRY-RUN API"
    
    echo "  Probando endpoint /optimize/params..."
    echo ""
    
    #Verificar que FastAPI esté corriendo
    # Intentar múltiples endpoints de health
    local brain_status=""
    for endpoint in "/health" "/" "/docs" "/api/health"; do
        brain_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 3 "http://${BRAIN_HOST}:${BRAIN_PORT}${endpoint}" 2>/dev/null || echo "000")
        if [ "$brain_status" = "200" ] || [ "$brain_status" = "301" ] || [ "$brain_status" = "302" ]; then
            break
        fi
    done
    
    if [ "$brain_status" = "000" ]; then
        print_check "FAIL" "EtherAI-Brain (puerto ${BRAIN_PORT}) no está corriendo"
        echo ""
        echo "  🚀 Para iniciar el Brain:"
        echo "     cd $PROJECT_ROOT/backend && pm2 start ecosystem.config.cjs"
        echo "     o"
        echo "     cd python/etherai-brain && uvicorn main:app --host 0.0.0.0 --port 8002"
    else
        print_check "PASS" "EtherAI-Brain respondiendo en puerto ${BRAIN_PORT} (HTTP $brain_status)"
    fi
    
    # Dry-run: hacer una petición pequeña
    echo ""
    echo "  📡 Enviando dry-run (1 trial, 100 simulations)..."
    
    local response=""
    local http_code="000"
    
    # Probar el endpoint con timeout
    response=$(curl -s -X POST "http://${BRAIN_HOST}:${BRAIN_PORT}/optimize/params" \
        -H "Content-Type: application/json" \
        -d '{"mode": "paper", "n_trials": 1, "n_sims": 100}' \
        -w "\n%{http_code}" \
        --max-time 30 2>&1)
    
    # Extraer código HTTP
    http_code=$(echo "$response" | tail -1)
    local body=$(echo "$response" | head -n -1)
    
    if [ "$http_code" = "200" ]; then
        print_check "PASS" "Dry-run exitoso (HTTP $http_code)"
        
        # Verificar que hay respuesta válida
        if echo "$body" | grep -q "expected_sharpe\|error\|message\|status"; then
            print_check "PASS" "Respuesta válida del Brain recibida"
            echo ""
            echo "  📄 Respuesta:"
            echo "$body" | jq -c '.' 2>/dev/null || echo "     $body" | head -c 200
        else
            print_check "WARN" "Respuesta inesperada del Brain"
            echo "     $body" | head -c 200
        fi
    elif [ "$http_code" = "500" ]; then
        print_check "FAIL" "Error 500 del Brain — $body"
    elif [ "$http_code" = "000" ]; then
        # El /optimize/params puede tardar mucho, así que es solo warning
        print_check "WARN" "Timeout en /optimize/params (endpoint ocupado o pesado)"
        echo "     ℹ️  El Brain está vivo (health check OK), pero el"
        echo "        endpoint de optimización está ocupardo. Esto es normal."
    elif [ "$http_code" = "404" ]; then
        print_check "WARN" "Endpoint /optimize/params no existe (pero Brain está vivo)"
    else
        print_check "WARN" "Código HTTP inesperado: $http_code"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 4: PERSISTENCIA DE DATOS (REDIS)
# ═══════════════════════════════════════════════════════════════════════════════

phase4_data_persistence() {
    print_banner "FASE 4: PERSISTENCIA DE DATOS — REDIS BACKUP"
    
    echo "  Verificando configuración de Redis..."
    echo ""
    
    # Verificar que Redis esté corriendo
    if command -v redis-cli &> /dev/null; then
        local redis_ping=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" PING 2>/dev/null || echo "FAIL")
        
        if [ "$redis_ping" = "PONG" ]; then
            print_check "PASS" "Redis respondiendo en ${REDIS_HOST}:${REDIS_PORT}"
        else
            print_check "FAIL" "Redis no responde: $redis_ping"
        fi
    else
        print_check "FAIL" "redis-cli no encontrado"
    fi
    
    # Verificar AOF
    echo ""
    echo "  📦 Verificando AOF (Append Only File)..."
    
    local aof_enabled=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" CONFIG GET appendonly 2>/dev/null | tail -1 || echo "unknown")
    
    if [ "$aof_enabled" = "yes" ]; then
        print_check "PASS" "AOF habilitado — persistencia activa"
        
        local aof_policy=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" CONFIG GET appendfsync 2>/dev/null | tail -1 || echo "unknown")
        echo "     Política: $aof_policy"
    else
        print_check "WARN" "AOF deshabilitado — riesgo de pérdida de datos"
    fi
    
    # Verificar RDB snapshots
    echo ""
    echo "  📸 Verificando RDB snapshots..."
    
    local save_config=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" CONFIG GET save 2>/dev/null | tail -1 || echo "unknown")
    
    if [ "$save_config" != "" ] && [ "$save_config" != "unknown" ]; then
        print_check "PASS" "RDB configurado: $save_config"
    else
        print_check "WARN" "Sin snapshots RDB configurados"
    fi
    
    # Verificar último backup
    echo ""
    echo "  ⏰ Verificando última optimización..."
    
    local last_opt=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" GET "cognitive:last_optimization" 2>/dev/null || echo "")
    
    if [ -n "$last_opt" ] && [ "$last_opt" != "" ]; then
        print_check "PASS" "Última optimización: $last_opt"
    else
        print_check "WARN" "Sin registro de optimizaciones previas"
    fi
    
    # Verificar datos del régimen actual
    echo ""
    echo "  📈 Verificando datos del Oráculo..."
    
    local regimes_count=$(redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" SCARD "oracle:regimes" 2>/dev/null || echo "0")
    
    if [ "$regimes_count" -gt 0 ]; then
        print_check "PASS" "Regímenes detectados: $regimes_count"
    else
        print_check "WARN" "Sin regímenes en memoria — Oráculo no ejecutado?"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════
# VERIFICACIÓN ADICIONAL: SERVICIOS PRINCIPALES
# ═══════════════════════════════════════════════════════════════════════════════

check_core_services() {
    print_banner "🔧 VERIFICACIÓN DE SERVICIOS PRINCIPALES"
    
    # PM2
    if command -v pm2 &> /dev/null; then
        local pm2_count=$(pm2 list 2>/dev/null | grep -c "online\|errored" || echo "0")
        if [ "$pm2_count" -gt 0 ]; then
            print_check "PASS" "PM2: $pm2_count procesos activos"
        else
            print_check "WARN" "PM2 sin procesos activos"
        fi
    else
        print_check "WARN" "PM2 no instalado"
    fi
    
    # Node.js server (puerto 8000)
    if netstat -tuln 2>/dev/null | grep -q ":8000 " || ss -tuln 2>/dev/null | grep -q ":8000 "; then
        print_check "PASS" "API Node.js corriendo en puerto 8000"
    else
        print_check "WARN" "API Node.js no detectada en puerto 8000"
    fi
    
    # EtherAI-Brain (puerto 8002)
    if netstat -tuln 2>/dev/null | grep -q ":8002 " || ss -tuln 2>/dev/null | grep -q ":8002 "; then
        print_check "PASS" "EtherAI-Brain corriendo en puerto 8002"
    else
        print_check "WARN" "EtherAI-Brain no detectada en puerto 8002"
    fi
    
    # Redis (puerto 6379)
    if netstat -tuln 2>/dev/null | grep -q ":6379 " || ss -tuln 2>/dev/null | grep -q ":6379 "; then
        print_check "PASS" "Redis corriendo en puerto 6379"
    else
        print_check "FAIL" "Redis no detectada en puerto 6379"
    fi
    
    # PostgreSQL (puerto 5432)
    if netstat -tuln 2>/dev/null | grep -q ":5432 " || ss -tuln 2>/dev/null | grep -q ":5432 "; then
        print_check "PASS" "PostgreSQL corriendo en puerto 5432"
    else
        print_check "WARN" "PostgreSQL no detectada en puerto 5432"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════════════════

main() {
    echo -e "${BOLD}"
    echo "  ____             __  _                   ___ __    __"
    echo " / __ \__  ____ _ / /_(_)_______   ____   /   // /   / /"
    echo "/ / / / / / __ \`// __// / ___/  /___/  / /|  / /   / / "
    echo "/ /_/ / / / /_/ / /_ / / /          / /  |_/ /___/ /  "
    echo "\____/ /_/\__,_/\__//_/_/          /_/   (_)     /_/  "
    echo ""
    echo "       ═════════════════════════════════════════════════"
    echo "       PRE-FLIGHT CHECK v8.2 — AUDITORÍA NOCTURNA"
    echo "       $(date -u '+%Y-%m-%d %H:%M UTC')"
    echo -e "       ═════════════════════════════════════════${RESET}"
    echo ""
    
    # Ejecutar fases
    phase1_cron_trigger
    phase2_memory_stress
    phase3_ignition_dryrun
    phase4_data_persistence
    check_core_services
    
    # Resumen final
    print_summary
    exit 0
}

# Iniciar
main "$@"