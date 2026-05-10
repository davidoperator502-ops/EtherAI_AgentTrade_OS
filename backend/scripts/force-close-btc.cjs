const ccxt = require('ccxt');
const Redis = require('ioredis');
const dotenv = require('dotenv');
const path = require('path');

// Cargar variables de entorno
dotenv.config({ path: path.join(__dirname, '../.env.local') });

async function forceCloseBTC() {
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
  });

  const exchangeId = 'binance';
  const apiKey = process.env.EXCHANGE_API_KEY || process.env.BINANCE_API_KEY;
  const apiSecret = process.env.EXCHANGE_API_SECRET || process.env.BINANCE_API_SECRET;

  if (!apiKey || !apiSecret) {
    console.error('❌ Error: API Keys no encontradas en .env.local');
    process.exit(1);
  }

  const exchange = new ccxt[exchangeId]({
    apiKey: apiKey,
    secret: apiSecret,
    enableRateLimit: true,
    options: { defaultType: 'future' } // Asumiendo que es en Futuros según el reporte
  });

  console.log(`🚀 Conectando a ${exchangeId.toUpperCase()}...`);

  try {
    // 1. Obtener balance o posiciones para verificar (Opcional pero recomendado)
    // const balance = await exchange.fetchBalance();
    
    // 2. Ejecutar la venta market de la suma de ambas posiciones
    // Trade #1: 0.00139913 BTC
    // Trade #2: 0.00139916 BTC
    // TOTAL: 0.00279829 BTC
    const totalAmount = 0.00279829;
    const symbol = 'BTC/USDT';

    console.log(`🎯 Ejecutando CIERRE TÁCTICO: SELL MARKET ${totalAmount} ${symbol}`);

    const order = await exchange.createMarketOrder(symbol, 'sell', totalAmount);

    console.log('✅ Orden ejecutada con éxito!');
    console.log('📊 ID:', order.id);
    console.log('📊 Precio promedio:', order.average || order.price);
    console.log('📊 Estado:', order.status);

    // 3. Limpiar de Redis si existieran (doble chequeo por seguridad)
    const tradeIds = ['live-1777003932235-1nx9zo', 'live-1777003657224-ib5dxf'];
    const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
    const sets = [`executor:${MODE_PREFIX}:open_trades`];

    for (const set of sets) {
      const members = await redis.smembers(set);
      for (const member of members) {
        for (const id of tradeIds) {
          if (member.includes(id)) {
            await redis.srem(set, member);
            console.log(`🗑️ Removido de Redis (${set}): ${id}`);
          }
        }
      }
    }

    // 4. Limpiar llaves individuales de orden si existieran
    for (const id of tradeIds) {
      const keys = await redis.keys(`executor:*:order:*${id}*`);
      for (const key of keys) {
        await redis.del(key);
        console.log(`🗑️ Llave de orden eliminada: ${key}`);
      }
    }

    console.log('💰 Operación de cobro completada con éxito.');
    process.exit(0);

  } catch (err) {
    console.error('❌ Error ejecutando la operación:', err.message);
    if (err.message.includes('not enough balance') || err.message.includes('insufficient')) {
        console.log('⚠️ Es posible que la posición ya esté cerrada o los montos sean incorrectos.');
    }
    process.exit(1);
  }
}

forceCloseBTC().catch(err => {
  console.error('❌ Error Fatal:', err);
  process.exit(1);
});
