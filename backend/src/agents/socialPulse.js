/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Social Pulse
 * OBJETIVO: Escanear sentimiento social (CoinGecko trending, social volume)
 * OUT → SOCIAL_SPIKE
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';
import https from 'https';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const POLL_INTERVAL = 120000; // 2 min (CoinGecko rate limits)

const COINGECKO_TRENDING = 'https://api.coingecko.com/api/v3/search/trending';
const CHANNELS = { OUTPUT: 'SOCIAL_SPIKE', HEARTBEAT: 'SYSTEM_HEARTBEAT' };

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'EtherAI/2.4', Accept: 'application/json' } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject).setTimeout(15000, function() { this.destroy(); reject(new Error('Timeout')); });
  });
}

const log = (msg) => console.log(`[${new Date().toISOString()}] [SOCIAL-PULSE] ${msg}`);

class SocialPulse extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.previousTrending = new Set();
    this.trendHistory = [];
    this.spikeCount = 0;
    this.pollCount = 0;
  }

  async initialize() {
    log('Inicializando escáner social...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect()]);
    this.isInitialized = true;
    log('✅ Escáner social activo');
  }

  async fetchTrending() {
    try {
      const resp = await httpGet(COINGECKO_TRENDING);
      if (resp.status !== 200) return [];
      const parsed = JSON.parse(resp.data);
      if (parsed.coins) {
        return parsed.coins.map(c => ({
          id: c.item?.id || '',
          symbol: (c.item?.symbol || '').toUpperCase() + 'USDT',
          name: c.item?.name || '',
          marketCapRank: c.item?.market_cap_rank || 999,
          score: c.item?.score || 0
        }));
      }
    } catch (err) {
      log(`Error fetching trending: ${err.message}`);
    }
    return [];
  }

  async scanSocialPulse() {
    this.pollCount++;
    try {
      const trending = await this.fetchTrending();
      if (trending.length === 0) return;

      const currentSet = new Set(trending.map(t => t.symbol));

      // Detect NEW entries to trending (social spikes)
      const newTrending = trending.filter(t => !this.previousTrending.has(t.symbol));

      if (newTrending.length > 0) {
        this.spikeCount += newTrending.length;

        const payload = {
          newTrending: newTrending,
          totalTrending: trending.length,
          timestamp: Date.now(),
          source: 'social-pulse'
        };

        await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(payload));

        for (const t of newTrending) {
          await this.redis.hset('social:trending', t.symbol, JSON.stringify({ ...t, detectedAt: Date.now() }));
        }

        log(`📱 ${newTrending.length} nuevos trending! ${newTrending.map(t => t.symbol).join(', ')}`);
      }

      // Store full trending list
      await this.redis.set('social:trending_list', JSON.stringify(trending));
      await this.redis.set('social:pulse_score', trending.length.toString());

      this.previousTrending = currentSet;
      this.trendHistory.push({ trending: trending.map(t => t.symbol), ts: Date.now() });
      if (this.trendHistory.length > 50) this.trendHistory = this.trendHistory.slice(-50);

    } catch (err) {
      log(`Error en scan: ${err.message}`);
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'socialPulse', state: 'SCANNING', timestamp: Date.now(), status: `Trending: ${this.previousTrending.size} | Spikes: ${this.spikeCount}`, metrics: { trendingCount: this.previousTrending.size, totalSpikes: this.spikeCount, pollCount: this.pollCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    await this.scanSocialPulse();
    setInterval(() => this.scanSocialPulse(), POLL_INTERVAL);
    this.isRunning = true;
    log('🟢 Social Pulse ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Social Pulse OFFLINE');
  }
}

const pulse = new SocialPulse();
pulse.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await pulse.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await pulse.stop(); process.exit(0); });
export default pulse;
export { SocialPulse, CHANNELS };
