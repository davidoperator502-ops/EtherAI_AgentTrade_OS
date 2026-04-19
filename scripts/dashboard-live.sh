#!/bin/bash
# scripts/dashboard-live.sh - Dashboard Dinámico (80+ activos ordenados por HotScore)

while true; do
  clear

  echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
  echo "║ 🦅 ULTIMATE GLOBAL PREDATOR SWARM V10.0 - 282 ACTIVOS EN VIVO                    ║"
  echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S')                                                                    ║"
  echo "╚════════════════════════════════════════════════════════════════════════════════════════════╝"

  echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
  echo "│ 🔧 ESTADO DEL SISTEMA                                                                       │"
  echo "├─────────────────────────────────────────────────────────────────────────────────────────────┤"
  REDIS_STATUS=$(redis-cli ping 2>/dev/null || echo "OFFLINE")
  AGENT_COUNT=$(pm2 jlist 2>/dev/null | jq '.[] | select(.name | startswith("EtherAI")) | .pm2_env.status' 2>/dev/null | grep -c online || echo "0")
  
  TOTAL_PRICES=$(redis-cli keys "current_price:*" 2>/dev/null | wc -l)
  TOTAL_SIGNALS=$(redis-cli keys "signal_entry:*" 2>/dev/null | wc -l)
  
  echo "│ 🟢 Redis  : $REDIS_STATUS"
  echo "│ 🟢 PM2    : $AGENT_COUNT/18 agentes"
  echo "│ 📊 Precios: $TOTAL_PRICES | Señales: $TOTAL_SIGNALS"
  echo "│ 🟢 CPU    : $(top -bn1 | grep "Cpu(s)" | awk '{print 100-$8"%"}') | RAM: $(free -h | awk '/^Mem:/ {print $3 "/" $2}')"
  echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"

  echo ""
  echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
  echo "│ 📈 SEÑALES DETALLADAS - $TOTAL_PRICES ACTIVOS (ORDENADOS POR HOTSCORE)                                  │"
  echo "├─────────────────────────────────────────────────────────────────────────────────────────────┤"
  printf "│ %-10s | %-12s | %-12s | %-12s | %-12s | %-6s | %-7s │\n" "Simbolo" "Actual" "Entrada" "Target" "SL" "Dir" "HotScore"
  echo "├───────────────────────────────────────────────────────────────────���─────────────────────────┤"

  # Get all symbols sorted by hotScore (highest first)
  for sym in $(redis-cli keys "hotscore:*" 2>/dev/null | sed 's/hotscore://' | while read s; do echo "$(redis-cli get "hotscore:$s" 2>/dev/null) $s"; done | sort -rn | awk '{print $2}'); do
    actual=$(redis-cli get "current_price:$sym" 2>/dev/null)
    entry=$(redis-cli get "signal_entry:$sym" 2>/dev/null)
    target=$(redis-cli get "signal_target:$sym" 2>/dev/null)
    sl=$(redis-cli get "signal_sl:$sym" 2>/dev/null)
    dir=$(redis-cli get "signal_direction:$sym" 2>/dev/null)
    hot=$(redis-cli get "hotscore:$sym" 2>/dev/null)
    
    if [[ -n "$actual" && "$actual" != "" ]]; then
      entry=${entry:-N/A}
      target=${target:-N/A}
      sl=${sl:-N/A}
      dir=${dir:-N/A}
      hot=${hot:-0}
      printf "│ %-10s | %-12s | %-12s | %-12s | %-12s | %-6s | %-7s │\n" "$sym" "$actual" "$entry" "$target" "$sl" "$dir" "$hot"
    fi
  done
  
  # Add symbols without hotScore (just prices)
  for sym in $(redis-cli keys "current_price:*" 2>/dev/null | sed 's/current_price://' | shuf); do
    has_hot=$(redis-cli exists "hotscore:$sym" 2>/dev/null)
    if [ "$has_hot" = "0" ]; then
      actual=$(redis-cli get "current_price:$sym" 2>/dev/null)
      printf "│ %-10s | %-12s | %-12s | %-12s | %-12s | %-6s | %-7s │\n" "$sym" "$actual" "---" "---" "---" "---" "0.0"
    fi
  done
  
  echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"

  echo ""
  echo "⚡ COMANDOS RÁPIDOS"
  echo "   ./scripts/init-full-system.sh     → Reiniciar sistema"
  echo "   ./scripts/trade-terminal.sh        → Trade Terminal"
  echo "   Ctrl+C → Salir"
  echo ""
  echo "🐺 Volatility Hunter - Monitoreando $TOTAL_PRICES activos ordenados por HotScore (actualización cada 3s)"

  sleep 3
done