#!/bin/bash
# scripts/trade-logger.sh - Logger de trades en tiempo real

while true; do
  clear
  
  echo "╔════════════════════════════════════════════════════════════════════╗"
  echo "║ 🦅 TRADE LOGGER - EtherAI AgentTrade OS                          ║"
  echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S')                                           ║"
  echo "╚════════════════════════════════════════════════════════════════════╝"
  
  echo ""
  echo "📊 ESTADÍSTICAS DEL SISTEMA"
  echo "========================="
  
  SIGNALS=$(redis-cli keys "signal_entry:*" 2>/dev/null | wc -l)
  PRICES=$(redis-cli keys "current_price:*" 2>/dev/null | wc -l)
  AGENTS=$(pm2 jlist 2>/dev/null | jq '.[] | select(.name | startswith("EtherAI")) | .pm2_env.status' 2>/dev/null | grep -c online)
  
  echo "Señales activas:  $SIGNALS"
  echo "Precios actuales:  $PRICES"
  echo "Agentes online:   $AGENTS"
  
  echo ""
  echo "📋 ÚLTIMOS SIGNALS DETECTADOS"
  echo "==========================="
  
  # Últimos 5 symbols con señal
  for sym in BTC ETH SOL XRP DOGE PEPE ENJ LDO SUI NEAR; do
    val=$(redis-cli mget "signal_entry:${sym}USDT" "signal_direction:${sym}USDT" "hotscore:${sym}USDT" 2>/dev/null)
    if [[ -n "$val" && "$val" != "" ]]; then
      entry=$(echo "$val" | head -1)
      dir=$(echo "$val" | sed -n '2p')
      hot=$(echo "$val" | sed -n '3p')
      if [[ -n "$entry" && "$entry" != "  " ]]; then
        echo "${sym}USDT: Entry=$entry Dir=$dir Hot=$hot"
      fi
    fi
  done
  
  echo ""
  echo "🐺 Presiona Ctrl+C para salir (actualizando cada 5 segundos)"
  
  sleep 5
done