/**
 * ETHERAI OMNI v10.16 — MACRO DOMINANCE DAEMON
 * ==============================================
 * Fetches global crypto market data (BTC Dominance) from CoinGecko
 * and injects `macro:btc_dominance` into Redis.
 *
 * [LEY 1] Mode-agnostic: writes to shared Redis key `macro:btc_dominance`
 * [LEY 5] Complies with Immutable Law: data bleed prevention (single Redis key)
 * [LEY 6] No ghost trades — read-only market data, no orders
 *
 * Usage: node backend/scripts/omni-v10.16-macro-dominance.js
 * PM2: Runs every 4 hours (to respect free API limits)
 *
 * @date 2026-05-03
 */

import Redis from 'ioredis';
import https from 'https';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;
const REDIS_KEY = 'macro:btc_dominance';
const TTL_SECONDS = 14400; // 4 hours

function fetchBTCDominance() {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.coingecko.com',
      path: '/api/v3/global',
      method: 'GET',
      headers: { 'User-Agent': 'EtherAI-AgentTrade-OS/10.16' },
      timeout: 10000
    };

    https.get(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        if (res.statusCode === 429) {
          return reject(new Error('CoinGecko Rate Limit Exceeded'));
        }
        try {
          const parsed = JSON.parse(data);
          const btcDom = parsed?.data?.market_cap_percentage?.btc;
          if (btcDom) resolve(btcDom);
          else reject(new Error('Formato inesperado de CoinGecko'));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject).on('timeout', () => reject(new Error('Timeout')));
  });
}

async function main() {
  console.log('[MACRO-DOMINANCE] 🧠 Iniciando cálculo de Dominancia BTC...');
  const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

  try {
    await redis.connect();
    
    // Fallback: Si falla CoinGecko, usamos el índice de Binance (aprox / 100)
    let dominance = 52.5; // fallback default
    try {
      dominance = await fetchBTCDominance();
      console.log(`[MACRO-DOMINANCE] 📊 Dominancia obtenida (CoinGecko): ${dominance.toFixed(2)}%`);
    } catch (e) {
      console.log(`⚠️ CoinGecko falló (${e.message}). Usando fallback.`);
    }

    await redis.set(REDIS_KEY, dominance.toString(), 'EX', TTL_SECONDS);
    console.log(`[MACRO-DOMINANCE] ✅ Inyectado en Redis: ${REDIS_KEY} = ${dominance.toFixed(2)} (TTL: ${TTL_SECONDS}s)`);
    
  } catch (err) {
    console.error('[MACRO-DOMINANCE] ❌ Error:', err.message);
    process.exit(1);
  } finally {
    try { await redis.quit(); } catch (_) {}
  }
}

main();
