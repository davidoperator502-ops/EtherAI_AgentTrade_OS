const Redis = require('ioredis');

const redis = new Redis();
const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();

async function saveTPSL() {
  console.log('💾 GUARDANDO TAKE PROFIT Y STOP LOSS...');
  
  const openTrades = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`);
  
  for (let tradeStr of openTrades) {
    const trade = JSON.parse(tradeStr);
    if (trade.symbol === 'BTCUSDT') {
      const orderKey = `executor:${MODE_PREFIX}:order:` + trade.tradeId;
      const order = JSON.parse(await redis.get(orderKey));
      
      const entryPrice = parseFloat(order.entryPrice);
      const atr = parseFloat(order.atr) || 100;
      
      // Calcular TP y SL basados en ATR
      const stopLoss = entryPrice - (atr * 1.5);
      const takeProfit = entryPrice + (atr * 3);
      
      order.stopLoss = stopLoss.toFixed(2);
      order.takeProfit = takeProfit.toFixed(2);
      
      await redis.set(orderKey, JSON.stringify(order));
      
      console.log('✅ ' + trade.symbol + ' TP: $' + order.takeProfit + ' SL: $' + order.stopLoss);
    }
  }
  
  console.log('💾 Persistido en Redis');
  process.exit();
}

saveTPSL().catch(console.error);