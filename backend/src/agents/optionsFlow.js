/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Options Flow
 * OBJETIVO: Monitorear OI, funding rates y derivados en Binance Futures
 * OUT → OPTIONS_FLOW_SIGNAL
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';
import https from 'https';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL) || 30000;
const FUNDING_API = 'https://fapi.binance.com/fapi/v1/premiumIndex';
const OI_API = 'https://fapi.binance.com/fapi/v1/openInterest';
const OI_CHANGE_THRESHOLD = 5.0; // >5% OI change = signal
const FUNDING_EXTREME = 0.001;   // >0.1% funding = extreme

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'EtherAI/2.4' } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject).setTimeout(10000, function() { this.destroy(); reject(new Error('Timeout')); });
  });
}

const CHANNELS = { OUTPUT: 'OPTIONS_FLOW_SIGNAL', HEARTBEAT: 'SYSTEM_HEARTBEAT' };
const log = (msg) => console.log(`[${new Date().toISOString()}] [OPTIONS-FLOW] ${msg}`);

class OptionsFlow extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.previousOI = new Map();
    this.signalCount = 0;
    this.pollCount = 0;
    this.symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'AVAXUSDT', 'LINKUSDT', 'DOGEUSDT', 'XRPUSDT', 'ADAUSDT', 'DOTUSDT', 'ARBUSDT', 'SUIUSDT', 'INJUSDT', 'NEARUSDT', 'OPUSDT', 'APTUSDT'];
  }

  async initialize() {
    log('Inicializando monitor de derivados...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect()]);
    this.isInitialized = true;
    log('✅ Monitor de derivados activo');
  }

  async fetchFundingRates() {
    try {
      const resp = await httpGet(FUNDING_API);
      if (resp.status !== 200) return [];
      const data = JSON.parse(resp.data);
      return data.filter(d => this.symbols.includes(d.symbol)).map(d => ({
        symbol: d.symbol, fundingRate: parseFloat(d.lastFundingRate), markPrice: parseFloat(d.markPrice), indexPrice: parseFloat(d.indexPrice), nextFundingTime: d.nextFundingTime
      }));
    } catch (err) { log(`Error funding: ${err.message}`); return []; }
  }

  async fetchOpenInterest(symbol) {
    try {
      const resp = await httpGet(`${OI_API}?symbol=${symbol}`);
      if (resp.status !== 200) return null;
      const data = JSON.parse(resp.data);
      return { symbol: data.symbol, openInterest: parseFloat(data.openInterest), timestamp: Date.now() };
    } catch (_) { return null; }
  }

  async pollDerivatives() {
    this.pollCount++;
    try {
      // Fetch funding rates
      const funding = await this.fetchFundingRates();

      for (const f of funding) {
        await this.redis.hset('derivatives:funding', f.symbol, JSON.stringify(f));

        // Extreme funding = contrarian signal
        if (Math.abs(f.fundingRate) > FUNDING_EXTREME) {
          this.signalCount++;
          const signal = {
            symbol: f.symbol, signalType: f.fundingRate > 0 ? 'EXTREME_LONG_CROWDING' : 'EXTREME_SHORT_CROWDING',
            fundingRate: f.fundingRate, fundingPct: (f.fundingRate * 100).toFixed(4),
            contrarianBias: f.fundingRate > 0 ? 'sell' : 'buy',
            markPrice: f.markPrice, timestamp: Date.now(), source: 'options-flow'
          };
          await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(signal));
          log(`📊 ${signal.signalType}: ${f.symbol} | Funding: ${signal.fundingPct}% | Bias: ${signal.contrarianBias}`);
        }
      }

      // Fetch OI for top symbols (rate limited — stagger)
      for (let i = 0; i < Math.min(5, this.symbols.length); i++) {
        const sym = this.symbols[(this.pollCount * 5 + i) % this.symbols.length]; // Rotate
        const oi = await this.fetchOpenInterest(sym);
        if (!oi) continue;

        const prevOI = this.previousOI.get(sym);
        if (prevOI) {
          const oiChange = ((oi.openInterest - prevOI) / prevOI) * 100;
          await this.redis.hset('derivatives:oi', sym, JSON.stringify({ ...oi, oiChange }));

          if (Math.abs(oiChange) > OI_CHANGE_THRESHOLD) {
            this.signalCount++;
            const oiSignal = {
              symbol: sym, signalType: oiChange > 0 ? 'OI_SURGE' : 'OI_FLUSH',
              oiChange: parseFloat(oiChange.toFixed(2)), openInterest: oi.openInterest,
              direction: oiChange > 0 ? 'momentum' : 'squeeze',
              timestamp: Date.now(), source: 'options-flow'
            };
            await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(oiSignal));
            log(`📈 ${oiSignal.signalType}: ${sym} | OI Change: ${oiChange.toFixed(2)}%`);
          }
        }
        this.previousOI.set(sym, oi.openInterest);
      }
    } catch (err) { log(`Error en poll: ${err.message}`); }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'optionsFlow', state: 'MONITORING', timestamp: Date.now(), status: `Monitoreando ${this.symbols.length} derivados | ${this.signalCount} señales`, metrics: { symbolsMonitored: this.symbols.length, signals: this.signalCount, polls: this.pollCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    await this.pollDerivatives();
    setInterval(() => this.pollDerivatives(), POLL_INTERVAL);
    this.isRunning = true;
    log('🟢 Options Flow ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Options Flow OFFLINE');
  }
}

const flow = new OptionsFlow();
flow.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await flow.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await flow.stop(); process.exit(0); });
export default flow;
export { OptionsFlow, CHANNELS };
