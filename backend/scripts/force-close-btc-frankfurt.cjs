const ccxt = require('ccxt');
const Redis = require('ioredis');
const dotenv = require('dotenv');
const path = require('path');

// Cargar variables de entorno
dotenv.config({ path: path.join(__dirname, '../.env.local') });

async function operate() {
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
    options: { defaultType: 'future' }
  });

  console.log(`🚀 [FRANKFURT EXECUTION] Conectando a ${exchangeId.toUpperCase()}...`);

  try {
    // 1. CIERRE DE BTCUSDT
    const totalAmount = 0.00279829;
    const symbol = 'BTC/USDT';
    console.log(`🎯 Ejecutando CIERRE TÁCTICO: SELL MARKET ${totalAmount} ${symbol}`);
    
    try {
        const order = await exchange.createMarketOrder(symbol, 'sell', totalAmount);
        console.log('✅ Orden BTC ejecutada con éxito! ID:', order.id);
    } catch (e) {
        console.error('⚠️ Fallo al cerrar BTC (posiblemente ya cerrada o error de permisos):', e.message);
    }

    // 2. LIMPIEZA DE REDIS (TESTSYM y BTC)
    console.log('🧹 Iniciando limpieza profunda de Redis...');
    const tradeIds = ['live-1777003932235-1nx9zo', 'live-1777003657224-ib5dxf', 'TESTSYM'];
    const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
    const sets = [`executor:${MODE_PREFIX}:open_trades`];

    for (const set of sets) {
      const members = await redis.smembers(set);
      let count = 0;
      for (const member of members) {
        for (const id of tradeIds) {
          if (member.includes(id)) {
            await redis.srem(set, member);
            console.log(`🗑️ Removido de ${set}: ${id}`);
            count++;
          }
        }
      }
      console.log(`📊 Limpieza en ${set}: ${count} removidos.`);
    }

    // 3. Limpiar llaves de órdenes individuales
    const keys = await redis.keys('executor:*:order:*');
    for (const key of keys) {
        for (const id of tradeIds) {
            if (key.includes(id)) {
                await redis.del(key);
                console.log(`🗑️ Llave eliminada: ${key}`);
            }
        }
    }

    console.log('✨ OPERACIÓN COMPLETADA CON ÉXITO.');
    process.exit(0);

  } catch (err) {
    console.error('❌ Error Crítico:', err.message);
    process.exit(1);
  }
}

operate();
