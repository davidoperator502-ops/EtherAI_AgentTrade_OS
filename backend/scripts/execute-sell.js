import exchangeEngine from '../src/engine/exchangeEngine.js';
import Redis from 'ioredis';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env
dotenv.config({ path: join(__dirname, '../.env.local') });

async function run() {
  console.log('🚀 Iniciando script con ExchangeEngine nativo...');
  
  // Forzar inicialización si es necesario (el constructor ya llama a init)
  // Pero como LIVE_TRADING_ENABLED es false, el init nativo no cargará las llaves.
  // Tendríamos que simular que está habilitado para el script.
  process.env.LIVE_TRADING_ENABLED = 'true';
  process.env.EXECUTOR_MODE = 'LIVE';
  
  await exchangeEngine.init();

  if (!exchangeEngine.initialized) {
    console.error('❌ ExchangeEngine no pudo inicializarse con las llaves del .env.local');
    process.exit(1);
  }

  const totalAmount = 0.00279829;
  const symbol = 'BTCUSDT';

  try {
    console.log(`🎯 Intentando cierre de ${totalAmount} ${symbol} via ExchangeEngine...`);
    const result = await exchangeEngine.executeOrder(symbol, 'MARKET', 'SELL', totalAmount);
    console.log('✅ ÉXITO:', result);
    
    // Limpieza de Redis (esto lo hacemos con el cliente nativo para asegurar)
    const redis = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: process.env.REDIS_PORT || 6379,
    });
    
    const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
    const tradeIds = ['live-1777003932235-1nx9zo', 'live-1777003657224-ib5dxf'];
    for (const id of tradeIds) {
      const members = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`);
      for (const m of members) {
        if (m.includes(id)) await redis.srem(`executor:${MODE_PREFIX}:open_trades`, m);
      }
      const keys = await redis.keys(`executor:*:order:*${id}*`);
      for (const k of keys) await redis.del(k);
    }
    console.log('✨ Limpieza completada.');
    process.exit(0);
  } catch (err) {
    console.error('❌ FALLO:', err.message);
    process.exit(1);
  }
}

run();
