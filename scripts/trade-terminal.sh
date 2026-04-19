#!/bin/bash
# scripts/trade-terminal.sh - Trade Terminal Dinámico (todos los 80 activos)

while true; do
  clear

  echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
  echo "║ 🦅 TRADE TERMINAL - 80 ACTIVOS                                                   ║"
  echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S')                                                                    ║"
  echo "╚════════════════════════════════════════════════════════════════════════════════════╝"

  echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
  echo "│ 🔧 ESTADO                                                                       │"
  echo "├─────────────────────────────────────────────────────────────────────────────────────────────┤"
  
  TOTAL_PRICES=$(redis-cli keys "current_price:*" 2>/dev/null | wc -l)
  TOTAL_SIGNALS=$(redis-cli keys "signal_entry:*" 2>/dev/null | wc -l)
  
  echo "│ 📊 Precios: $TOTAL_PRICES | Señales: $TOTAL_SIGNALS"
  echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"

  echo ""
  echo "┌─────────────────────────────────────────────────────────────────────────────────────────────┐"
  echo "│ 📌 ÓRDENES EN VIVO - $(echo $TOTAL_SIGNALS) ACTIVOS                                                       │"
  echo "├─────────────────────────────────────────────────────────────────────────────────────────────┤"
  printf "│ %-10s | %-10s | %-10s | %-10s | %-10s | %-6s │\n" "Simbolo" "Actual" "Entrada" "Target" "SL" "Dir"
  echo "├─────────────────────────────────────────────────────────────────────────────────────────────┤"

  SYMBOLS=$(redis-cli keys "current_price:*" 2>/dev/null | sed 's/current_price://' | sort)
  
  for sym in $SYMBOLS; do
    actual=$(redis-cli get "current_price:$sym" 2>/dev/null | cut -c1-10)
    entry=$(redis-cli get "signal_entry:$sym" 2>/dev/null | cut -c1-10)
    target=$(redis-cli get "signal_target:$sym" 2>/dev/null | cut -c1-10)
    sl=$(redis-cli get "signal_sl:$sym" 2>/dev/null | cut -c1-10)
    dir=$(redis-cli get "signal_direction:$sym" 2>/dev/null | cut -c1-6)
    
    if [[ -n "$entry" && "$entry" != "" ]]; then
      printf "│ %-10s | %-10s | %-10s | %-10s | %-10s | %-6s │\n" "$sym" "$actual" "$entry" "$target" "$sl" "$dir"
    fi
  done
  
  echo "└─────────────────────────────────────────────────────────────────────────────────────────────┘"

  echo ""
  echo "🐺 Volatility Hunter - Monitoreando $TOTAL_SIGNALS activos (actualización cada 3s)"

  sleep 3
done