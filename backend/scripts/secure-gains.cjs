const Redis = require('ioredis');
const Binance = require('binance-api-node').default;

const redis = new Redis();
const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
const binance = Binance({
  apiKey: process.env.BINANCE_API_KEY,
  apiSecret: process.env.BINANCE_API_SECRET
});

async function secureGains() {
  console.log('🔒 INICIANDO RESCATE DE GANANCIAS (50%)...');
  
  const openTrades = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`);
  const btcTrades = openTrades.filter(t => {
    const trade = JSON.parse(t);
    return trade.symbol === 'BTCUSDT';
  });
  
  console.log(`📊 Trades BTC encontrados: ${btcTrades.length}`);
  
  for (let tradeStr of btcTrades) {
    const trade = JSON.parse(tradeStr);
    const orderKey = `executor:${MODE_PREFIX}:order:` + trade.tradeId;
    const orderData = await redis.get(orderKey);
    
    if (orderData) {
      const order = JSON.parse(orderData);
      const side = order.side === 'buy' ? 'sell' : 'buy';
      const size = parseFloat(order.size) / 2;
      
      console.log('\n🎯 Cerrando 50% de ' + trade.symbol + '...');
      console.log('   Cantidad: ' + size);
      console.log('   Precio entrada: ' + order.entryPrice);
      
      // Orden simulada - descomenta para live
      // const result = await binance.order(side, 'BTCUSDT', size, 'MARKET');
      // console.log('✅ Orden enviada: ' + JSON.stringify(result));
      
      console.log('⚠️ SIMULADO - Firts verificar en cuenta demo');
    }
  }
  
  process.exit();
}

secureGains().catch(console.error);