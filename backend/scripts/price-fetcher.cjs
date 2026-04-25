#!/usr/bin/env node
const https = require('https');
const redis = require('redis');

const TOP_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT', 'LINKUSDT'];

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function fetchPrices() {
  const url = 'https://api.binance.com/api/v3/ticker/price?symbols=' + 
    encodeURIComponent(JSON.stringify(TOP_SYMBOLS));
  try {
    const prices = await httpGet(url);
    return Array.isArray(prices) ? prices : [prices];
  } catch (e) {
    console.error('[PRICE-FETCHER] Error:', e.message);
    return [];
  }
}

async function main() {
  const client = redis.createClient();
  await client.connect();
  console.log('[PRICE-FETCHER] Conectado a Redis');
  
  while (true) {
    const prices = await fetchPrices();
    for (const p of prices) {
      if (p.symbol && p.price) {
        await client.set('current_price:' + p.symbol, p.price);
        console.log('[PRICE-FETCHER] SET ' + p.symbol + '=' + p.price);
      }
    }
    if (prices.length > 0) {
      console.log('[PRICE-FETCHER] OK ' + new Date().toISOString() + ' - ' + prices.length + ' precios');
    }
    await new Promise(r => setTimeout(r, 5000));
  }
}

main().catch(console.error);