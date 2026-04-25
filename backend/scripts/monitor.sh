#!/bin/bash
echo "=============================="
echo "MONITOREO $(date '+%Y-%m-%d %H:%M:%S')"
echo "=============================="

PRICE=$(curl -s "https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT" | jq -r '.lastPrice')
echo "BTC: $PRICE"

echo ""
for key in $(redis-cli SMEMBERS executor:live:open_trades); do
  SYMBOL=$(echo "$key" | jq -r '.symbol')
  TRADEID=$(echo "$key" | jq -r '.tradeId')
  
  if [ "$SYMBOL" = "BTCUSDT" ]; then
    ORDER=$(redis-cli GET "executor:live:order:$TRADEID")
    ENTRY=$(echo "$ORDER" | jq -r '.entryPrice')
    TP=$(echo "$ORDER" | jq -r '.takeProfit')
    SL=$(echo "$ORDER" | jq -r '.stopLoss')
    
    PCLIKE=$(echo "$PRICE $ENTRY" | awk '{printf "%.2f", ($1-$2)/$2*100}')
    
    echo "$SYMBOL | Entry: $ENTRY | PnL: $PCLIKE%"
    echo "   TP: $TP | SL: $SL"
    
    if (( $(echo "$PRICE >= $TP" | bc -l) )); then
      echo "   ALERTA: TOCO TAKE PROFIT!"
    fi
  fi
done

echo ""
echo "=============================="