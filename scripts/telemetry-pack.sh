#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# scripts/telemetry-pack.sh — Sovereign Telemetry Protocol v3.3
# EtherAI AgentTrade OS — Paquete de Telemetría Automatizado
# ═══════════════════════════════════════════════════════════════════════════════
#
# Uso:
#   ./scripts/telemetry-pack.sh                → Salida a consola
#   ./scripts/telemetry-pack.sh > telemetry-pack.txt  → Guardar a archivo
#   ./scripts/telemetry-pack.sh --json          → Formato JSON (para API/dashboard)
#
# Este script recolecta TODA la telemetría necesaria para el Protocolo de
# Auditoría OMEGA v3.3 en menos de 15 segundos.
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ─── Colores ──────────────────────────────────────────────────────────────────
VERDE='\033[0;32m'
ROJO='\033[0;31m'
AMARILLO='\033[0;33m'
AZUL='\033[0;34m'
CYAN='\033[0;36m'
GRIS='\033[0;90m'
NEGRITA='\033[1m'
RESET='\033[0m'

# ─── Detección de modo ────────────────────────────────────────────────────────
JSON_MODE=false
if [[ "${1:-}" == "--json" ]]; then
    JSON_MODE=true
fi

TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S %Z')
HOSTNAME_STR=$(hostname 2>/dev/null || echo "unknown")
UPTIME_STR=$(uptime -p 2>/dev/null || uptime 2>/dev/null | head -1 || echo "unknown")

# ─── Funciones auxiliares ─────────────────────────────────────────────────────
separator() {
    if [ "$JSON_MODE" = false ]; then
        echo ""
        echo -e "${GRIS}═══════════════════════════════════════════════════════════════════════════════${RESET}"
        echo ""
    fi
}

header() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${AZUL}╔══════════════════════════════════════════════════════════════════════════════╗${RESET}"
        echo -e "${NEGRITA}${AZUL}║    ETHERAI AGENTTRADE OS v3.3 — SOVEREIGN TELEMETRY PROTOCOL              ║${RESET}"
        echo -e "${NEGRITA}${AZUL}║    PAQUETE DE TELEMETRÍA COMPLETO — PROTOCOLO OMEGA                       ║${RESET}"
        echo -e "${NEGRITA}${AZUL}╚══════════════════════════════════════════════════════════════════════════════╝${RESET}"
        echo ""
        echo -e "  ${CYAN}🕐 Timestamp${RESET} : $TIMESTAMP"
        echo -e "  ${CYAN}🖥  Hostname${RESET}  : $HOSTNAME_STR"
        echo -e "  ${CYAN}⏱  Uptime${RESET}    : $UPTIME_STR"
        echo -e "  ${CYAN}🐧 Kernel${RESET}    : $(uname -r 2>/dev/null || echo 'N/A')"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 1: ESTADO DE POTENCIA DEL DREADNOUGHT (PM2 + CPU/RAM)
# ═══════════════════════════════════════════════════════════════════════════════
phase1_dreadnought() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${VERDE}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${VERDE}│  FASE 1: ESTADO DE POTENCIA DEL DREADNOUGHT (Backend Frankfurt)        │${RESET}"
        echo -e "${NEGRITA}${VERDE}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    # PM2 Status completo
    echo -e "${CYAN}[1.1] PM2 STATUS — Tabla de Agentes${RESET}"
    echo "────────────────────────────────────"
    pm2 status 2>/dev/null || echo "[ERROR] PM2 no disponible"
    echo ""

    # PM2 JSON detail (restarts, memory, uptime)
    echo -e "${CYAN}[1.2] PM2 DETALLE — Reinicios y Estabilidad${RESET}"
    echo "────────────────────────────────────────────"
    pm2 jlist 2>/dev/null | jq -r '
        .[] | select(.name | startswith("EtherAI")) |
        "\(.name) | status: \(.pm2_env.status) | restarts: \(.pm2_env.restart_time) | mem: \(.monit.memory // 0 | . / 1048576 | floor)MB | cpu: \(.monit.cpu // 0)% | uptime: \(if .pm2_env.pm_uptime then ((now - (.pm2_env.pm_uptime / 1000)) / 3600 | floor) else 0 end)h"
    ' 2>/dev/null || echo "[WARN] jq no disponible — mostrando crudo"
    echo ""

    # CPU y RAM del sistema
    echo -e "${CYAN}[1.3] RECURSOS DEL SERVIDOR${RESET}"
    echo "───────────────────────────"
    echo "CPU Load Average: $(cat /proc/loadavg 2>/dev/null || echo 'N/A')"
    echo "CPU Cores: $(nproc 2>/dev/null || grep -c processor /proc/cpuinfo 2>/dev/null || echo 'N/A')"
    echo ""
    echo "RAM:"
    free -h 2>/dev/null || echo "[WARN] free no disponible"
    echo ""
    echo "Disk:"
    df -h / 2>/dev/null | head -2 || echo "[WARN] df no disponible"
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 2: SALUD DE LA MATRIZ DE MEMORIA (Redis)
# ═══════════════════════════════════════════════════════════════════════════════
phase2_redis() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${AMARILLO}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${AMARILLO}│  FASE 2: SALUD DE LA MATRIZ DE MEMORIA (Redis)                         │${RESET}"
        echo -e "${NEGRITA}${AMARILLO}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    # Redis ping
    echo -e "${CYAN}[2.1] REDIS CONNECTIVITY${RESET}"
    echo "────────────────────────"
    REDIS_PING=$(redis-cli ping 2>/dev/null || echo "OFFLINE")
    echo "Redis Ping: $REDIS_PING"
    echo ""

    # Redis memory
    echo -e "${CYAN}[2.2] REDIS MEMORY${RESET}"
    echo "──────────────────"
    redis-cli info memory 2>/dev/null | grep -E "used_memory_human|used_memory_peak_human|mem_fragmentation_ratio|maxmemory_human|used_memory_dataset_perc" || echo "[ERROR] Redis no responde"
    echo ""

    # Redis keys breakdown
    echo -e "${CYAN}[2.3] REDIS KEYS — Desglose${RESET}"
    echo "───────────────────────────"
    TOTAL_KEYS=$(redis-cli DBSIZE 2>/dev/null | grep -o '[0-9]*' || echo "0")
    echo "Total keys: $TOTAL_KEYS"
    echo ""

    # Key patterns breakdown
    echo "Desglose por patrón:"
    for pattern in "order:trade-*" "market:*" "signal:*" "portfolio:*" "capital:*" "risk:*" "agent:*" "trades:*" "fvg:*" "whale:*" "volatility:*" "sentiment:*" "macro:*" "correlation:*" "options:*" "orderflow:*" "hedge:*"; do
        count=$(redis-cli KEYS "$pattern" 2>/dev/null | wc -l)
        if [ "$count" -gt 0 ]; then
            printf "  %-25s : %s keys\n" "$pattern" "$count"
        fi
    done
    echo ""

    # Exit Oracle — Trade status
    echo -e "${CYAN}[2.4] EXIT ORACLE — Estado de Trades${RESET}"
    echo "─────────────────────────────────────"
    TRADE_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
    HISTORY_LEN=$(redis-cli LLEN trades:history 2>/dev/null || echo "0")
    echo "Active order:trade-* keys: $TRADE_COUNT"
    echo "trades:history length: $HISTORY_LEN"

    # Check for orphaned trades (no exitPrice)
    if [ "$TRADE_COUNT" -gt 0 ]; then
        ORPHAN_COUNT=0
        CLOSED_COUNT=0
        for key in $(redis-cli KEYS "order:trade-*" 2>/dev/null | head -20); do
            data=$(redis-cli GET "$key" 2>/dev/null)
            has_exit=$(echo "$data" | grep -c '"exitPrice"' || true)
            if [ "$has_exit" -eq 0 ]; then
                ((ORPHAN_COUNT++)) || true
            else
                ((CLOSED_COUNT++)) || true
            fi
        done
        echo "Trades con exitPrice (cerrados): $CLOSED_COUNT"
        echo "Trades sin exitPrice (huérfanos): $ORPHAN_COUNT"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 3: ESTABILIDAD DEL PUENTE CUÁNTICO (Red + WebSockets)
# ═══════════════════════════════════════════════════════════════════════════════
phase3_network() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${ROJO}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${ROJO}│  FASE 3: ESTABILIDAD DEL PUENTE CUÁNTICO (Red + WebSockets)            │${RESET}"
        echo -e "${NEGRITA}${ROJO}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    # Scout WebSocket logs
    echo -e "${CYAN}[3.1] ETHERAI-SCOUT — Últimos 30 logs${RESET}"
    echo "──────────────────────────────────────"
    pm2 logs EtherAI-Scout --lines 30 --nostream 2>/dev/null || echo "[WARN] Scout no encontrado en PM2"
    echo ""

    # WebSocket error count
    echo -e "${CYAN}[3.2] WS ERROR ANALYSIS${RESET}"
    echo "───────────────────────"
    WS_ERRORS=$(pm2 logs EtherAI-Scout --lines 200 --nostream 2>/dev/null | grep -ci "error\|400\|bad request\|ECONNRESET\|timeout\|disconnect" || echo "0")
    WS_RECONNECTS=$(pm2 logs EtherAI-Scout --lines 200 --nostream 2>/dev/null | grep -ci "reconnect\|polling\|fallback\|connecting" || echo "0")
    WS_SUCCESS=$(pm2 logs EtherAI-Scout --lines 200 --nostream 2>/dev/null | grep -ci "connected\|subscribed\|active\|ws open\|WebSocket" || echo "0")
    echo "Errores WS (últimos 200 logs): $WS_ERRORS"
    echo "Reconexiones/Fallbacks: $WS_RECONNECTS"
    echo "Conexiones exitosas: $WS_SUCCESS"
    echo ""

    # Backend server logs (últimas conexiones socket.io)
    echo -e "${CYAN}[3.3] BACKEND — Socket.IO Status${RESET}"
    echo "────────────────────────────────"
    pm2 logs EtherAI-Backend --lines 30 --nostream 2>/dev/null | grep -i "socket\|connect\|client\|transport" | tail -10 || echo "[INFO] Sin logs de socket relevantes"
    echo ""

    # Active connections
    echo -e "${CYAN}[3.4] CONEXIONES DE RED ACTIVAS${RESET}"
    echo "───────────────────────────────"
    echo "Conexiones establecidas al puerto 3001 (Backend):"
    ss -tnp 2>/dev/null | grep ":3001" | wc -l || netstat -tnp 2>/dev/null | grep ":3001" | wc -l || echo "N/A"
    echo "Conexiones establecidas al puerto 6379 (Redis):"
    ss -tnp 2>/dev/null | grep ":6379" | wc -l || netstat -tnp 2>/dev/null | grep ":6379" | wc -l || echo "N/A"
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 4: RENDIMIENTO DEL CAZADOR SILENCIOSO (Dual Sniper FVG)
# ═══════════════════════════════════════════════════════════════════════════════
phase4_sniper() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${AZUL}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${AZUL}│  FASE 4: RENDIMIENTO DEL CAZADOR SILENCIOSO (Dual Sniper)              │${RESET}"
        echo -e "${NEGRITA}${AZUL}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    # FVG Detection from Redis
    echo -e "${CYAN}[4.1] FVG DETECTION — Vacíos de Liquidez${RESET}"
    echo "─────────────────────────────────────────"
    FVG_KEYS=$(redis-cli KEYS "fvg:*" 2>/dev/null | wc -l)
    echo "FVG keys en Redis: $FVG_KEYS"

    if [ "$FVG_KEYS" -gt 0 ]; then
        echo "Últimos 5 FVG detectados:"
        for key in $(redis-cli KEYS "fvg:*" 2>/dev/null | head -5); do
            echo "  $key → $(redis-cli GET "$key" 2>/dev/null | head -c 120)"
        done
    fi
    echo ""

    # Sniper logs
    echo -e "${CYAN}[4.2] LIQUIDITY SNIPER — Últimos disparos${RESET}"
    echo "──────────────────────────────────────────"
    pm2 logs EtherAI-LiquiditySniper --lines 30 --nostream 2>/dev/null | grep -i "snip\|fvg\|entry\|signal\|detect\|void\|gap" | tail -10 || echo "[INFO] Sin logs de sniper"
    echo ""

    # Trade direction analysis
    echo -e "${CYAN}[4.3] RATIO DE DIRECCIÓN${RESET}"
    echo "────────────────────────"
    TRADE_TOTAL=$(redis-cli KEYS "order:trade-*" 2>/dev/null | wc -l)
    if [ "$TRADE_TOTAL" -gt 0 ]; then
        LONG_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"side":"buy"' || echo 0)
        SHORT_COUNT=$(redis-cli KEYS "order:trade-*" 2>/dev/null | xargs -I {} redis-cli GET "{}" 2>/dev/null | grep -c '"side":"sell"' || echo 0)
        echo "Total trades: $TRADE_TOTAL"
        echo "LONG (buy):   $LONG_COUNT ($(echo "scale=1; $LONG_COUNT * 100 / $TRADE_TOTAL" | bc 2>/dev/null || echo '?')%)"
        echo "SHORT (sell):  $SHORT_COUNT ($(echo "scale=1; $SHORT_COUNT * 100 / $TRADE_TOTAL" | bc 2>/dev/null || echo '?')%)"
    else
        echo "Sin trades para análisis de dirección"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 5: LATENCIA EDGE (Round-trip Frankfurt → Binance)
# ═══════════════════════════════════════════════════════════════════════════════
phase5_latency() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${CYAN}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${CYAN}│  FASE 5: LATENCIA EDGE (Round-trip Frankfurt → Binance)                │${RESET}"
        echo -e "${NEGRITA}${CYAN}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    echo -e "${CYAN}[5.1] PING A BINANCE API${RESET}"
    echo "────────────────────────"
    # Binance REST API latency
    for i in 1 2 3; do
        START=$(date +%s%N)
        HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "https://api.binance.com/api/v3/ping" 2>/dev/null || echo "TIMEOUT")
        END=$(date +%s%N)
        LATENCY_MS=$(( (END - START) / 1000000 ))
        echo "  Ping #$i: ${LATENCY_MS}ms (HTTP $HTTP_CODE)"
    done
    echo ""

    echo -e "${CYAN}[5.2] HTTP LATENCY A BINANCE ENDPOINTS${RESET}"
    echo "──────────────────────────────────────"
    for url in "https://api.binance.com/api/v3/time" "https://fapi.binance.com/fapi/v1/ping" "https://dapi.binance.com/dapi/v1/ping"; do
        START=$(date +%s%N)
        HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "$url" 2>/dev/null || echo "TIMEOUT")
        END=$(date +%s%N)
        LAT=$(( (END - START) / 1000000 ))
        echo "  $url: ${LAT}ms (HTTP $HTTP_CODE)"
    done
    echo ""

    # Redis latency
    echo -e "${CYAN}[5.3] REDIS LATENCY${RESET}"
    echo "───────────────────"
    # Manual Redis latency test (redis-cli --latency runs forever)
    REDIS_LAT_TOTAL=0
    for i in 1 2 3 4 5; do
        START=$(date +%s%N)
        redis-cli ping > /dev/null 2>&1
        END=$(date +%s%N)
        LAT_US=$(( (END - START) / 1000 ))
        LAT_MS=$(echo "scale=2; $LAT_US / 1000" | bc 2>/dev/null || echo "N/A")
        echo "  Ping #$i: ${LAT_MS}ms"
    done
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 6: SEGURIDAD CUÁNTICA (Exposición de claves, debug mode)
# ═══════════════════════════════════════════════════════════════════════════════
phase6_security() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${ROJO}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${ROJO}│  FASE 6: SEGURIDAD CUÁNTICA (Exposición + Protección)                  │${RESET}"
        echo -e "${NEGRITA}${ROJO}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    BACKEND_DIR="/home/davicho/EtherAI_AgentTrade_OS/backend"

    echo -e "${CYAN}[6.1] PROTECCIÓN REDIS${RESET}"
    echo "──────────────────────"
    REDIS_PASS=$(redis-cli CONFIG GET requirepass 2>/dev/null | tail -1)
    if [ -z "$REDIS_PASS" ] || [ "$REDIS_PASS" = "" ]; then
        echo "⚠️  Redis SIN password (requirepass vacío)"
    else
        echo "✅ Redis protegido con password"
    fi

    REDIS_BIND=$(redis-cli CONFIG GET bind 2>/dev/null | tail -1)
    echo "Redis bind: ${REDIS_BIND:-'no configurado (default: all interfaces)'}"

    REDIS_PMODE=$(redis-cli CONFIG GET protected-mode 2>/dev/null | tail -1)
    echo "Protected mode: ${REDIS_PMODE:-'unknown'}"
    echo ""

    echo -e "${CYAN}[6.2] EXPOSICIÓN DE CLAVES API${RESET}"
    echo "──────────────────────────────"
    # Check for hardcoded keys in source (NOT in .env files)
    HARDCODED=$(grep -rl "sk-\|xoxb-\|AKIA\|AIza" "$BACKEND_DIR/src/" "$BACKEND_DIR/server.js" 2>/dev/null | wc -l || echo "0")
    if [ "$HARDCODED" -gt 0 ]; then
        echo "⚠️  ALERTA: $HARDCODED archivos con posibles claves hardcoded en src/"
        grep -rl "sk-\|xoxb-\|AKIA\|AIza" "$BACKEND_DIR/src/" "$BACKEND_DIR/server.js" 2>/dev/null | head -5
    else
        echo "✅ Sin claves API hardcoded detectadas en src/"
    fi
    echo ""

    echo -e "${CYAN}[6.3] ARCHIVOS .ENV EXPUESTOS${RESET}"
    echo "─────────────────────────────"
    for envfile in "$BACKEND_DIR/.env" "$BACKEND_DIR/.env.local" "$BACKEND_DIR/.env.production" "$BACKEND_DIR/.env.secrets"; do
        if [ -f "$envfile" ]; then
            PERMS=$(stat -c "%a" "$envfile" 2>/dev/null || echo "???")
            printf "  %-30s : perms %s\n" "$(basename "$envfile")" "$PERMS"
            if [ "$PERMS" != "600" ] && [ "$PERMS" != "640" ]; then
                echo "    ⚠️  Recomendado: chmod 600 $(basename "$envfile")"
            fi
        fi
    done
    echo ""

    echo -e "${CYAN}[6.4] AGENTES EN MODO DEBUG${RESET}"
    echo "────────────────────────────"
    DEBUG_COUNT=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.pm2_env.NODE_ENV == "development")] | length' 2>/dev/null || echo "0")
    echo "Agentes en modo development: $DEBUG_COUNT"
    if [ "$DEBUG_COUNT" -gt 0 ]; then
        pm2 jlist 2>/dev/null | jq -r '.[] | select(.pm2_env.NODE_ENV == "development") | .name' 2>/dev/null
    fi

    # Check for exposed ports
    echo ""
    echo -e "${CYAN}[6.5] PUERTOS EXPUESTOS${RESET}"
    echo "───────────────────────"
    ss -tlnp 2>/dev/null | grep -E "LISTEN" | awk '{print $4}' | sort -u || netstat -tlnp 2>/dev/null | grep -E "LISTEN" | awk '{print $4}' | sort -u || echo "[WARN] ss/netstat no disponible"
}

# ═══════════════════════════════════════════════════════════════════════════════
# FASE 7: PROYECCIÓN DE ESCALABILIDAD
# ═══════════════════════════════════════════════════════════════════════════════
phase7_scalability() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${VERDE}┌──────────────────────────────────────────────────────────────────────────┐${RESET}"
        echo -e "${NEGRITA}${VERDE}│  FASE 7: PROYECCIÓN DE ESCALABILIDAD (x10 Volume Test)                 │${RESET}"
        echo -e "${NEGRITA}${VERDE}└──────────────────────────────────────────────────────────────────────────┘${RESET}"
        echo ""
    fi

    echo -e "${CYAN}[7.1] CAPACIDAD DE RECURSOS${RESET}"
    echo "───────────────────────────"
    # Current usage
    TOTAL_RAM_KB=$(grep MemTotal /proc/meminfo 2>/dev/null | awk '{print $2}' || echo 0)
    AVAIL_RAM_KB=$(grep MemAvailable /proc/meminfo 2>/dev/null | awk '{print $2}' || echo 0)
    TOTAL_RAM_GB=$(echo "scale=1; $TOTAL_RAM_KB / 1048576" | bc 2>/dev/null || echo "N/A")
    AVAIL_RAM_GB=$(echo "scale=1; $AVAIL_RAM_KB / 1048576" | bc 2>/dev/null || echo "N/A")
    USED_PCT=$(echo "scale=1; (1 - $AVAIL_RAM_KB / $TOTAL_RAM_KB) * 100" | bc 2>/dev/null || echo "N/A")
    echo "RAM Total: ${TOTAL_RAM_GB}GB"
    echo "RAM Disponible: ${AVAIL_RAM_GB}GB"
    echo "RAM Uso actual: ${USED_PCT}%"
    echo ""

    CPU_CORES=$(nproc 2>/dev/null || echo 1)
    LOAD_1=$(cat /proc/loadavg 2>/dev/null | awk '{print $1}' || echo "0")
    CPU_PCT=$(echo "scale=1; $LOAD_1 / $CPU_CORES * 100" | bc 2>/dev/null || echo "N/A")
    echo "CPU Cores: $CPU_CORES"
    echo "Load (1min): $LOAD_1"
    echo "CPU Uso estimado: ${CPU_PCT}%"
    echo ""

    echo -e "${CYAN}[7.2] PM2 MEMORY FOOTPRINT — Agentes${RESET}"
    echo "─────────────────────────────────────"
    TOTAL_PM2_MEM=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.name | startswith("EtherAI")) | .monit.memory // 0] | add / 1048576 | floor' 2>/dev/null || echo "0")
    echo "Memoria total PM2 (agentes): ${TOTAL_PM2_MEM}MB"
    echo ""

    echo -e "${CYAN}[7.3] PROYECCIÓN x10${RESET}"
    echo "─────────────────────"
    PROJ_MEM=$((TOTAL_PM2_MEM * 10))
    echo "Si el volumen se multiplica x10:"
    echo "  RAM estimada necesaria: ${PROJ_MEM}MB (~$(echo "scale=1; $PROJ_MEM / 1024" | bc 2>/dev/null || echo '?')GB)"
    echo "  RAM disponible actual:  ${AVAIL_RAM_GB}GB"

    if [ "$AVAIL_RAM_KB" -gt 0 ] && [ "$PROJ_MEM" -gt 0 ]; then
        PROJ_MEM_KB=$((PROJ_MEM * 1024))
        if [ "$AVAIL_RAM_KB" -gt "$PROJ_MEM_KB" ]; then
            echo -e "  ${VERDE}✅ SUFICIENTE para x10${RESET}"
        else
            echo -e "  ${ROJO}⚠️  INSUFICIENTE para x10 — considerar upgrade${RESET}"
        fi
    fi
    echo ""

    # Redis capacity
    echo -e "${CYAN}[7.4] REDIS CAPACITY${RESET}"
    echo "─────────────────────"
    REDIS_MEM=$(redis-cli info memory 2>/dev/null | grep "used_memory:" | cut -d: -f2 | tr -d '\r' || echo "0")
    REDIS_MAX=$(redis-cli CONFIG GET maxmemory 2>/dev/null | tail -1 || echo "0")
    REDIS_MEM_MB=$(echo "scale=1; $REDIS_MEM / 1048576" | bc 2>/dev/null || echo "N/A")
    echo "Redis usado: ${REDIS_MEM_MB}MB"
    if [ "$REDIS_MAX" != "0" ] && [ -n "$REDIS_MAX" ]; then
        REDIS_MAX_MB=$(echo "scale=1; $REDIS_MAX / 1048576" | bc 2>/dev/null || echo "N/A")
        echo "Redis maxmemory: ${REDIS_MAX_MB}MB"
    else
        echo "Redis maxmemory: sin límite"
    fi
}

# ═══════════════════════════════════════════════════════════════════════════════
# VEREDICTO RÁPIDO (Pre-cálculo automático)
# ═══════════════════════════════════════════════════════════════════════════════
quick_verdict() {
    if [ "$JSON_MODE" = false ]; then
        echo -e "${NEGRITA}${AZUL}╔══════════════════════════════════════════════════════════════════════════════╗${RESET}"
        echo -e "${NEGRITA}${AZUL}║    PRE-VEREDICTO AUTOMÁTICO (Para validación del Auditor OMEGA)           ║${RESET}"
        echo -e "${NEGRITA}${AZUL}╚══════════════════════════════════════════════════════════════════════════════╝${RESET}"
        echo ""
    fi

    ISSUES=0
    WARNINGS=0

    # Check PM2 agents online
    ONLINE=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.name | startswith("EtherAI")) | select(.pm2_env.status == "online")] | length' 2>/dev/null || echo "0")
    TOTAL_AGENTS=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.name | startswith("EtherAI"))] | length' 2>/dev/null || echo "0")
    if [ "$ONLINE" -lt "$TOTAL_AGENTS" ]; then
        echo -e "  ${ROJO}❌ Agentes offline: $((TOTAL_AGENTS - ONLINE))/${TOTAL_AGENTS}${RESET}"
        ((ISSUES++)) || true
    else
        echo -e "  ${VERDE}✅ Todos los agentes online: ${ONLINE}/${TOTAL_AGENTS}${RESET}"
    fi

    # Check high restart counts
    HIGH_RESTARTS=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.name | startswith("EtherAI")) | select(.pm2_env.restart_time > 10)] | length' 2>/dev/null || echo "0")
    if [ "$HIGH_RESTARTS" -gt 0 ]; then
        echo -e "  ${AMARILLO}⚠️  Agentes con >10 reinicios: $HIGH_RESTARTS${RESET}"
        ((WARNINGS++)) || true
    else
        echo -e "  ${VERDE}✅ Reinicios bajo control${RESET}"
    fi

    # Redis
    if [ "$(redis-cli ping 2>/dev/null)" = "PONG" ]; then
        echo -e "  ${VERDE}✅ Redis operacional${RESET}"
    else
        echo -e "  ${ROJO}❌ Redis OFFLINE${RESET}"
        ((ISSUES++)) || true
    fi

    # RAM
    RAM_USED=$(echo "scale=0; $USED_PCT / 1" | bc 2>/dev/null || echo "0")
    if [ "$RAM_USED" -gt 90 ]; then
        echo -e "  ${ROJO}❌ RAM crítica: ${USED_PCT}%${RESET}"
        ((ISSUES++)) || true
    elif [ "$RAM_USED" -gt 75 ]; then
        echo -e "  ${AMARILLO}⚠️  RAM elevada: ${USED_PCT}%${RESET}"
        ((WARNINGS++)) || true
    else
        echo -e "  ${VERDE}✅ RAM saludable: ${USED_PCT}%${RESET}"
    fi

    echo ""
    if [ "$ISSUES" -gt 0 ]; then
        echo -e "  ${NEGRITA}${ROJO}🔴 VEREDICTO PRELIMINAR: ROJO — $ISSUES issues críticas${RESET}"
    elif [ "$WARNINGS" -gt 0 ]; then
        echo -e "  ${NEGRITA}${AMARILLO}🟡 VEREDICTO PRELIMINAR: AMARILLO — $WARNINGS advertencias${RESET}"
    else
        echo -e "  ${NEGRITA}${VERDE}🟢 VEREDICTO PRELIMINAR: VERDE — Sistema nominal${RESET}"
    fi

    echo ""
    echo -e "${GRIS}Nota: Este es un pre-veredicto automático. El Auditor OMEGA realizará${RESET}"
    echo -e "${GRIS}un análisis más profundo con la telemetría completa.${RESET}"
}

# ═══════════════════════════════════════════════════════════════════════════════
# EJECUCIÓN PRINCIPAL
# ═══════════════════════════════════════════════════════════════════════════════
main() {
    header
    separator
    phase1_dreadnought
    separator
    phase2_redis
    separator
    phase3_network
    separator
    phase4_sniper
    separator
    phase5_latency
    separator
    phase6_security
    separator
    phase7_scalability
    separator
    quick_verdict

    echo ""
    echo -e "${GRIS}═══════════════════════════════════════════════════════════════════════════════${RESET}"
    echo -e "${GRIS}📋 Telemetría generada: $TIMESTAMP${RESET}"
    echo -e "${GRIS}📦 Paquete completado en $(( SECONDS ))s${RESET}"
    echo -e "${GRIS}🔒 EtherAI AgentTrade OS v3.3 — Sovereign Telemetry Protocol${RESET}"
    echo -e "${GRIS}═══════════════════════════════════════════════════════════════════════════════${RESET}"
}

main "$@"
