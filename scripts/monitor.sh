#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 📊 SCRIPT DE MONITOREO CONTINUO - EtherAI AgentTrade OS
# Designed para ejecutarse cada 5 minutos desde cron
# ═══════════════════════════════════════════════════════════════════

REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${REDIS_PORT:-6379}"

LOG_FILE="/tmp/etherai-monitor.log"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

# Verificar estado básico
check_system() {
  TRADES=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT SCARD "executor:paper:open_trades" 2>/dev/null || echo "0")
  BALANCE=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "portfolio:balance" 2>/dev/null || echo "0")
  PNL=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT GET "portfolio:paper_pnl" 2>/dev/null || echo "0")
  MEMORY=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT INFO memory 2>/dev/null | grep used_memory_human | cut -d: -f2)
  
  log "📊 TRADES:$TRADES | BALANCE:$$BALANCE | PnL:$$PNL | MEM:$MEMORY"
  
  # Verificar si hay cierres
  CLOSED_TODAY=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT KEYS "order:trade-closed-*" 2>/dev/null | wc -l)
  if [ "$CLOSED_TODAY" -gt 0 ]; then
    log "🎉 CIERRES DETECTADOS: $CLOSED_TODAY trades cerrados hoy"
  fi
}

# Verificar memoria
check_memory() {
  MEMORY_RAW=$(redis-cli -h $REDIS_HOST -p $REDIS_PORT INFO memory 2>/dev/null | grep used_memory_human | cut -d: -f2)
  MEMORY_MB=$(echo "$MEMORY_RAW" | sed 's/M//' | sed 's/G/1000/' | bc)
  
  if (( $(echo "$MEMORY_MB > 900" | bc -l) )); then
    log "⚠️ MEMORIA ALTA: $MEMORY_RED - ejecutando purga de emergencia"
    redis-cli -h $REDIS_HOST -p $REDIS_PORT XTRIM executor:executions MAXLEN 500
    redis-cli -h $REDIS_HOST -p $REDIS_PORT XTRIM sniper:smc_log MAXLEN 50
    log "✅ Purga completada"
  fi
}

# Verificar procesos
check_processes() {
  PM2_ONLINE=$(pm2 jlist 2>/dev/null | jq '[.[] | select(.pm2_env.status == "online")] | length' || echo "0")
  
  if [ "$PM2_ONLINE" -lt 25 ]; then
    log "⚠️ PROCESOS BAJOS: solo $PM2_ONLINE online"
  fi
}

# Main
log "========== MONITOREO ETHERAI =========="
check_system
check_memory
check_processes
log "========== FIN CHECK =========="