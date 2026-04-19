/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Sentiment News
 * OBJETIVO: Analizar noticias macro y Fear & Greed Index en tiempo real
 * OUT → SENTIMENT_UPDATE
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';
import https from 'https';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const POLL_INTERVAL = 60000;

const FEAR_GREED_URL = 'https://api.alternative.me/fng/?limit=1';
const CHANNELS = { OUTPUT: 'SENTIMENT_UPDATE', HEARTBEAT: 'SYSTEM_HEARTBEAT' };

const BULLISH_KEYWORDS = ['rally', 'surge', 'breakout', 'bullish', 'adoption', 'etf approved', 'partnership', 'institutional', 'accumulation', 'all-time high', 'ath', 'upgrade', 'growth'];
const BEARISH_KEYWORDS = ['crash', 'dump', 'hack', 'exploit', 'ban', 'regulation', 'lawsuit', 'bearish', 'liquidation', 'sell-off', 'selloff', 'fear', 'panic', 'fraud', 'scam', 'ponzi', 'collapse'];

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'EtherAI/2.4', Accept: 'application/json' } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject).setTimeout(10000, function() { this.destroy(); reject(new Error('Timeout')); });
  });
}

const log = (msg, data = null) => {
  console.log(`[${new Date().toISOString()}] [SENTIMENT-NEWS] ${msg}`, data || '');
};

class SentimentNews extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.lastFearGreed = null;
    this.lastSentiment = 'neutral';
    this.pollCount = 0;
  }

  async initialize() {
    log('Inicializando motor de sentimiento...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect()]);
    this.isInitialized = true;
    log('✅ Motor de sentimiento activo');
  }

  async fetchFearGreedIndex() {
    try {
      const resp = await httpGet(FEAR_GREED_URL);
      if (resp.status !== 200) return null;
      const parsed = JSON.parse(resp.data);
      if (parsed.data && parsed.data[0]) {
        const fg = parsed.data[0];
        return { value: parseInt(fg.value), classification: fg.value_classification, timestamp: parseInt(fg.timestamp) * 1000 };
      }
    } catch (err) {
      log('Error fetching F&G:', err.message);
    }
    return null;
  }

  scoreHeadline(headline) {
    const lower = headline.toLowerCase();
    let score = 0;
    for (const kw of BULLISH_KEYWORDS) { if (lower.includes(kw)) score += 1; }
    for (const kw of BEARISH_KEYWORDS) { if (lower.includes(kw)) score -= 1; }
    return score;
  }

  getSentimentLabel(fgValue) {
    if (fgValue < 20) return 'extreme_fear';
    if (fgValue < 40) return 'fear';
    if (fgValue < 60) return 'neutral';
    if (fgValue < 80) return 'greed';
    return 'extreme_greed';
  }

  async pollSentiment() {
    this.pollCount++;
    try {
      const fg = await this.fetchFearGreedIndex();
      if (fg) {
        this.lastFearGreed = fg;
        this.lastSentiment = this.getSentimentLabel(fg.value);

        await this.redis.set('macro:fear_greed_index', fg.value.toString());
        await this.redis.set('macro:fear_greed_label', fg.classification);
        await this.redis.set('macro:sentiment', this.lastSentiment);

        const payload = {
          fearGreedIndex: fg.value,
          fearGreedLabel: fg.classification,
          sentiment: this.lastSentiment,
          actionBias: fg.value < 25 ? 'contrarian_buy' : fg.value > 75 ? 'contrarian_sell' : 'neutral',
          pollCount: this.pollCount,
          timestamp: Date.now(),
          source: 'sentiment-news'
        };

        await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(payload));
        log(`📰 F&G: ${fg.value} (${fg.classification}) | Sentimiento: ${this.lastSentiment} | Bias: ${payload.actionBias}`);
      }
    } catch (err) {
      log('Error en poll:', err.message);
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'sentimentNews', state: 'POLLING', timestamp: Date.now(), status: `F&G: ${this.lastFearGreed?.value || 'N/A'} | Sentimiento: ${this.lastSentiment}`, metrics: { fearGreed: this.lastFearGreed?.value, sentiment: this.lastSentiment, pollCount: this.pollCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    await this.pollSentiment();
    setInterval(() => this.pollSentiment(), POLL_INTERVAL);
    this.isRunning = true;
    log('🟢 Sentiment News ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Sentiment News OFFLINE');
  }
}

const sentiment = new SentimentNews();
sentiment.start().catch(err => { log('❌ Fatal:', err.message); process.exit(1); });
process.on('SIGINT', async () => { await sentiment.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await sentiment.stop(); process.exit(0); });
export default sentiment;
export { SentimentNews, CHANNELS };
