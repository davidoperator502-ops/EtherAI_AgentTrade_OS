/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Arbitrage Scanner
 * OBJETIVO: Detectar diferencias de precio entre exchanges usando ccxt
 * OUT → ARBITRAGE_OPPORTUNITY
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const SCAN_INTERVAL = parseInt(process.env.SCAN_INTERVAL) || 30000;
const SCAN_DELAY_MS = parseInt(process.env.SCAN_DELAY_MS) || SCAN_INTERVAL;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const MIN_SPREAD_PERCENT = 0.3;
const TOP_SYMBOLS = 20;

const EXCHANGES_CONFIG = [
  { id: 'binance', class: ccxt.binance },
  { id: 'bybit', class: ccxt.bybit },
  { id: 'okx', class: ccxt.okx }
];

const CHANNELS = { OUTPUT: 'ARBITRAGE_OPPORTUNITY', HEARTBEAT: 'SYSTEM_HEARTBEAT' };

const log = (msg) => console.log(`[${new Date().toISOString()}] [ARB-SCANNER] ${msg}`);

class ArbitrageScanner extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.exchanges = new Map();
    this.scanSymbols = [];
    this.opportunityCount = 0;
    this.scanCount = 0;
    this.redisConnected = false;
    this.publisherConnected = false;
  }

  async connectWithRetry(redisInstance, label, maxRetries = 30) {
    const BASE_DELAY = 1000;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await redisInstance.connect();
        console.log(`[ARB-SCANNER] ${label} conectado a Redis`);
        return;
      } catch (err) {
        const delay = Math.min(BASE_DELAY * Math.pow(2, attempt - 1), 30000);
        console.error(`[ARB-SCANNER] ${label} intento ${attempt}/${maxRetries}: ${err.message}. Reintentando en ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
    throw new Error(`[ARB-SCANNER] No se pudo conectar ${label} a Redis después de ${maxRetries} intentos`);
  }

  async initialize() {
    log('Inicializando escáner de arbitraje...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 5000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 15000 });
    this.publisher = this.redis.duplicate();
    
    // Fencing: event handlers para evitar crash por errores de Redis
    this.redis.on('error', (err) => {
      if (err.message.includes('ECONNREFUSED')) {
        console.error('[ARB-SCANNER] Redis ECONNREFUSED — reintentando...');
      } else {
        console.error('[ARB-SCANNER] Redis error:', err.message);
      }
    });
    this.redis.on('ready', () => { this.redisConnected = true; console.log('[ARB-SCANNER] Redis READY'); });
    this.redis.on('close', () => { this.redisConnected = false; console.log('[ARB-SCANNER] Redis desconectado — reintentando...'); });
    this.publisher.on('error', (err) => {
      if (err.message.includes('ECONNREFUSED')) {
        console.error('[ARB-SCANNER] Publisher ECONNREFUSED — reintentando...');
      }
    });
    this.publisher.on('ready', () => { this.publisherConnected = true; console.log('[ARB-SCANNER] Publisher READY'); });

    await this.connectWithRetry(this.redis, 'redis');
    await this.connectWithRetry(this.publisher, 'publisher');

    // Initialize exchanges
    for (const cfg of EXCHANGES_CONFIG) {
      try {
        const ex = new cfg.class({ enableRateLimit: true, timeout: 10000 });
        this.exchanges.set(cfg.id, ex);
        log(`Exchange ${cfg.id} inicializado`);
      } catch (err) {
        log(`Error inicializando ${cfg.id}: ${err.message}`);
      }
    }

    // Build scan list from Redis (top crypto symbols)
    await this.buildScanList();
    this.isInitialized = true;
    log('✅ Escáner de arbitraje activo');
  }

  async buildScanList() {
    try {
      const cryptoStr = await this.redis.get('config:symbols_crypto');
      if (cryptoStr) {
        const symbols = JSON.parse(cryptoStr);
        this.scanSymbols = symbols.slice(0, TOP_SYMBOLS).map(s => {
          // Convert BTCUSDT → BTC/USDT
          const base = s.replace('USDT', '');
          return `${base}/USDT`;
        });
      }
    } catch (_) {}

    if (this.scanSymbols.length === 0) {
      this.scanSymbols = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'LINK/USDT', 'DOGE/USDT', 'XRP/USDT', 'ADA/USDT', 'DOT/USDT', 'MATIC/USDT', 'ARB/USDT', 'OP/USDT', 'SUI/USDT', 'INJ/USDT', 'NEAR/USDT', 'ATOM/USDT', 'APT/USDT', 'RNDR/USDT', 'PEPE/USDT', 'WIF/USDT'];
    }
    log(`Escaneando ${this.scanSymbols.length} pares de arbitraje`);
  }

  async scanForArbitrage() {
    this.scanCount++;
    const exchangeIds = [...this.exchanges.keys()];
    if (exchangeIds.length < 2) return;

    for (const symbol of this.scanSymbols) {
      try {
        const prices = new Map();

        for (const exId of exchangeIds) {
          try {
            const ex = this.exchanges.get(exId);
            const ticker = await ex.fetchTicker(symbol);
            if (ticker?.last) prices.set(exId, ticker.last);
          } catch (_) {
            // Exchange may not support this pair
          }
        }

        if (prices.size < 2) continue;

        // Find min and max prices
        let minEx = '', maxEx = '', minPrice = Infinity, maxPrice = 0;
        for (const [ex, price] of prices) {
          if (price < minPrice) { minPrice = price; minEx = ex; }
          if (price > maxPrice) { maxPrice = price; maxEx = ex; }
        }

        const spreadPct = ((maxPrice - minPrice) / minPrice) * 100;

        if (spreadPct >= MIN_SPREAD_PERCENT && minEx !== maxEx) {
          this.opportunityCount++;
          const opp = {
            symbol: symbol.replace('/', ''),
            buyExchange: minEx,
            sellExchange: maxEx,
            buyPrice: minPrice,
            sellPrice: maxPrice,
            spreadPct: parseFloat(spreadPct.toFixed(3)),
            estimatedProfit: parseFloat((spreadPct - 0.2).toFixed(3)), // minus fees
            timestamp: Date.now(),
            source: 'arbitrage-scanner'
          };

          await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(opp));
          await this.redis.hset('arb:opportunities', opp.symbol, JSON.stringify(opp));
          log(`💱 ARB: ${symbol} | Buy@${minEx}: $${minPrice} → Sell@${maxEx}: $${maxPrice} | Spread: ${spreadPct.toFixed(2)}%`);
        }
      } catch (err) {
        // Silent — individual symbol failure
      }
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'arbitrageScanner', state: 'SCANNING', timestamp: Date.now(), status: `Escaneando ${this.scanSymbols.length} pares en ${this.exchanges.size} exchanges | ${this.opportunityCount} oportunidades`, metrics: { pairsScanned: this.scanSymbols.length, exchanges: this.exchanges.size, opportunities: this.opportunityCount, scans: this.scanCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    log('🔇 Modo Stealth: Freno de Mano HABILITADO');
    
    async function adaptiveScan() {
      try {
        await scanner.scanForArbitrage();
        log(`[ARBITRAGE] ⏸️ Freno de mano: ${SCAN_DELAY_MS}ms`);
        await sleep(SCAN_DELAY_MS);
        adaptiveScan();
      } catch (err) {
        log(`❌ Error: ${err.message}. Castigo: ${SCAN_DELAY_MS * 2}ms`);
        await sleep(SCAN_DELAY_MS * 2);
        adaptiveScan();
      }
    }
    
    setTimeout(adaptiveScan, 2000);
    this.isRunning = true;
    log('🟢 Arbitrage Scanner ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Arbitrage Scanner OFFLINE');
  }
}

const scanner = new ArbitrageScanner();
scanner.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await scanner.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await scanner.stop(); process.exit(0); });
export default scanner;
export { ArbitrageScanner, CHANNELS };
