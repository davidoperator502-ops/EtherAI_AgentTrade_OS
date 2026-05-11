import Redis from 'ioredis';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const envPath = resolve(__dirname, '../../.env.local');
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.startsWith('#')) {
      const key = line.substring(0, idx).trim();
      const value = line.substring(idx + 1).trim();
      process.env[key] = value; // Always override with .env.local values
    }
  });
}

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const MAX_CORRELATION_PAIRS = parseInt(process.env.MAX_CORRELATION_PAIRS) || 20;

// ━━ OMNI-VOLATILITY ASIMÉTRICA v7.0 — SECTORES DESDE REDIS ━━
// Los sectores ahora se leen de Redis (sector:${symbol}) para hot-reload.
// El script omni-v7-redis-init.js seedea estos datos.
// Si un símbolo no tiene sector en Redis, se clasifica como "Uncategorized".
const SECTOR_DEFAULT = 'Uncategorized';

const SECTOR_MAX_CONCURRENT = (() => {
  // [v10.15 OMEGA-ALPHA] Sector cap reduced 3→2 to force diversification with 8 concurrent trades
  // v10.4 FIX: Read sector max from DEFCON config in Redis, default to 2
  const DEFAULT_SECTOR_MAX = parseInt(process.env.SECTOR_MAX_CONCURRENT) || 2;
  return DEFAULT_SECTOR_MAX;
})(); // Máximo trades del mismo sector (v10.15: 2)
const CORRELATION_PEER_LIMIT = parseInt(process.env.CORRELATION_PEER_LIMIT) || 2; // Máximo 2 peers altamente correlacionados (Pearson >0.75) abiertos
// [v10.15 OMEGA-ALPHA] Correlation Tsunami Threshold: mean corr > 0.65 → block ALL new signals
const CORRELATION_TSUNAMI_THRESHOLD = parseFloat(process.env.CORRELATION_TSUNAMI_THRESHOLD) || 0.65;

// ━━ SECTOR REJECTION COOLDOWN v10.4 ━━
// When a symbol is rejected by the sector/correlation barrier, put it to sleep
// for SECTOR_COOLDOWN_SECONDS so it doesn't burn CPU/logging on repeated rejections.
const SECTOR_COOLDOWN_SECONDS = 300; // 5 minutes cooldown per sector-rejected symbol
const SECTOR_COOLDOWN_PREFIX = 'analyst:sector_cooldown:';
const ATR_COOLDOWN_SECONDS = 300; // 5 minutes cooldown per ATR-rejected symbol
const ATR_COOLDOWN_PREFIX = 'analyst:atr_cooldown:';

// [LEY 4] Blacklist duro en origen — simbolos son rechazados ANTES de cualquier evaluacion
// Evita CPU waste procesando senales que Bybit rechazara en ejecucion
// [LEY 4] Blacklist Capa 1 (Capa 2 en RiskManager) — sincronizada con engine + services
const BYBIT_BLACKLISTED_SYMBOLS = [
  'PEPEUSDT', '1000PEPEUSDT', 'SHIBUSDT', '1000SHIBUSDT', 'ZECUSDT', 'PIXELUSDT', 'NEOUSDT',
  'IOTAUSDT', 'CRVUSDT', 'AXSUSDT'
];

const REGIMES = {
  TRENDING_UP: 'TRENDING_UP',
  TRENDING_DOWN: 'TRENDING_DOWN',
  RANGING: 'RANGING',
  VOLATILE: 'VOLATILE',
  LOW_VOLATILITY: 'LOW_VOLATILITY'
};

// [v10.16 STRATEGY TUNE-UP] Macro Trend Gate config
const MACRO_TREND_CONFIG = {
  BTC_REGIME_KEY: 'macro:regime:btc',
  BTC_PRICE_KEY: 'current_price:BTCUSDT',
  BTC_EMA200_KEY: 'macro:btc_ema200',
  SHORT_BIAS: parseFloat(process.env.SHORT_BIAS) || 0.70,
};

// [v10.16 STRATEGY TUNE-UP] Choppiness Detection config
const CHOPPINESS_CONFIG = {
  MIN_HISTORY_LENGTH: 14,
  DIRECTIONAL_RATIO_THRESHOLD: 0.3,
  ATR_EFFICIENCY_THRESHOLD: 0.25,
};

// [v10.17 STRICT SHORT-ONLY] Kill-switch to block all long (buy) signals
const STRICT_SHORT_ONLY = process.env.STRICT_SHORT_ONLY === 'true';

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',
  OUTPUT: 'ANALYSIS_COMPLETE'
};

const STREAMS = {
  ANALYSIS: 'analyst:analysis'
};

const STATE_KEYS = {
  REGIME: 'analyst:current_regime',
  REGIME_HISTORY: 'analyst:regime_history',
  CORRELATIONS: 'analyst:correlations'
};

const ANALYZER_CONFIG = {
  minHistoryForRegime: 10,
  minHistoryForCorrelation: 10,
  // [v10.16.1 FIX] Read from env (73 = 0.73) to match system doctrine
  confidenceThreshold: parseFloat(process.env.CONFIDENCE_THRESHOLD) / 100 || 0.45,
  regimeWeights: {
    TRENDING_UP: 1.0,
    TRENDING_DOWN: 1.0,
    RANGING: 1.0,
    VOLATILE: 0.5,
    LOW_VOLATILITY: 1.1
  }
};

const log = (message, data = null) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [ANALYST] ${message}`, data || '');
};

class AnalystAgent {
  constructor(options = {}) {
    this.options = {
      minConfidence: options.minConfidence || ANALYZER_CONFIG.confidenceThreshold,
      ...options
    };

    this.redis = null;
    this.subscriber = null;
    this.publisher = null;

    this.currentRegime = REGIMES.RANGING;
    this.regimeHistory = [];
    this.correlationsCache = new Map();

    this.isRunning = false;
    this.isInitialized = false;
    this.lastRejectionReason = null; // [v10.15 OMEGA-ALPHA] Correlation Tsunami tracking
  }

  // ═══════════════════════════════════════════════════════════════════
  // [v10.16 STRATEGY TUNE-UP] MACRO TREND GATE
  // Blocks long (buy) signals when BTC macro trend is bearish.
  // If BTC regime is TRENDING_DOWN or price < EMA200 → force 'sell'.
  // Ensures SHORT_BIAS is not just a quota but a directional filter.
  // ═══════════════════════════════════════════════════════════════════
  async macroTrendGate(signalDirection, symbol) {
    try {
      const btcRegimeRaw = await this.redis.get(MACRO_TREND_CONFIG.BTC_REGIME_KEY);
      const btcPriceRaw = await this.redis.get(MACRO_TREND_CONFIG.BTC_PRICE_KEY);
      const btcEma200Raw = await this.redis.get(MACRO_TREND_CONFIG.BTC_EMA200_KEY);

      const btcRegime = btcRegimeRaw ? String(btcRegimeRaw).toUpperCase() : 'UNKNOWN';
      const btcPrice = btcPriceRaw ? parseFloat(btcPriceRaw) : NaN;
      const btcEma200 = btcEma200Raw ? parseFloat(btcEma200Raw) : NaN;

      // [v10.16 HOTFIX] NULL-SAFETY: Validate EMA200 — never treat missing as 0
      const emaValid = !isNaN(btcEma200) && btcEma200 > 0;
      const priceValid = !isNaN(btcPrice) && btcPrice > 0;

      if (!emaValid) {
        log(`⚠️ [MACRO-TREND] ${symbol} EMA200 inválido/null (raw: ${btcEma200Raw}) — usando SOLO regime string: ${btcRegime}`);
      }

      // [v13.5.4] ABSOLUTE SYMMETRY: Macro trend no longer hard-blocks directions
      // It can still be used by calculateConfidence to weigh signals, but the Gate is open.
      
      const isLong = signalDirection === 'buy' || signalDirection === 'LONG';
      const isShort = signalDirection === 'sell' || signalDirection === 'SHORT';
      
      // Critical block only for extreme regimes (Safety First)
      if (isLong && (btcRegime.includes('CRASH') || btcRegime.includes('FLASH'))) {
        log(`🚫 [MACRO-TREND] ${symbol} LONG BLOQUEADO — BTC en RÉGIMEN DE COLAPSO (${btcRegime})`);
        await this.redis.incr('metrics:macro_trend_long_blocked');
        return { allowed: false, reason: 'MACRO_CRASH_LONG_BLOCKED', btcRegime };
      }

      // Neutral/Bullish/Bearish BTC — allow all signals through (Omnidirectional)
      log(`✅ [MACRO-TREND] ${symbol} ${signalDirection} OK — Gate is Omnidirectional (BTC: ${btcRegime})`);
      return { allowed: true, btcRegime };
    } catch (e) {
      log(`⚠️ [MACRO-TREND] Error: ${e.message} — permitiendo paso`);
      return { allowed: true, btcRegime: 'UNKNOWN' };
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // [v10.16 STRATEGY TUNE-UP] CHOPPINESS DETECTION BARRIER
  // Detects sideways/choppy markets with high ATR but no directional momentum.
  // Choppiness = low net price change / high total volatility.
  // If |recentClose - recentOpen| / (ATR * period) < threshold → CHOPPY
  // ═══════════════════════════════════════════════════════════════════
  async choppinessBarrier(symbol) {
    try {
      const prices = await this.getPriceHistory(symbol, CHOPPINESS_CONFIG.MIN_HISTORY_LENGTH);
      if (prices.length < CHOPPINESS_CONFIG.MIN_HISTORY_LENGTH) {
        return { isChoppy: false, reason: 'INSUFFICIENT_HISTORY' };
      }

      // Net directional move over the window
      const recentClose = prices[prices.length - 1];
      const recentOpen = prices[0];
      const netMove = Math.abs(recentClose - recentOpen) / recentOpen;

      // Total volatility (sum of absolute bar ranges) over window
      let totalRange = 0;
      for (let i = 1; i < prices.length; i++) {
        totalRange += Math.abs(prices[i] - prices[i - 1]) / prices[i - 1];
      }
      const avgRange = totalRange / (prices.length - 1);

      // Directional efficiency: how much of the total range was in one direction?
      // Low ratio = choppy (price went up and down but ended near where it started)
      const directionalRatio = avgRange > 0 ? netMove / avgRange : 1;

      // ATR efficiency: read ATR from Redis
      const atrRaw = await this.redis.get(`atr:${symbol}`);
      const priceRaw = await this.redis.get(`current_price:${symbol}`);
      const atr = atrRaw ? parseFloat(atrRaw) : 0;
      const price = priceRaw ? parseFloat(priceRaw) : 0;
      const atrPct = price > 0 && atr > 0 ? (atr / price) : 0;

      const isChoppy = directionalRatio < CHOPPINESS_CONFIG.DIRECTIONAL_RATIO_THRESHOLD
        && atrPct > CHOPPINESS_CONFIG.ATR_EFFICIENCY_THRESHOLD;

      if (isChoppy) {
        log(`🚫 [CHOPPINESS] ${symbol} MERCADO LATERAL DETECTADO | dirRatio: ${directionalRatio.toFixed(3)} < ${CHOPPINESS_CONFIG.DIRECTIONAL_RATIO_THRESHOLD} | ATR%: ${(atrPct * 100).toFixed(2)}% | netMove: ${(netMove * 100).toFixed(2)}% | avgRange: ${(avgRange * 100).toFixed(2)}%`);
        await this.redis.incr('metrics:choppiness_rejected');
        return { isChoppy: true, reason: 'CHOPPY_MARKET_DETECTED', directionalRatio, atrPct };
      }

      log(`✅ [CHOPPINESS] ${symbol} OK | dirRatio: ${directionalRatio.toFixed(3)} | ATR%: ${(atrPct * 100).toFixed(2)}%`);
      return { isChoppy: false, directionalRatio, atrPct };
    } catch (e) {
      log(`⚠️ [CHOPPINESS] Error: ${e.message} — permitiendo paso`);
      return { isChoppy: false, reason: 'ERROR' };
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // 🛡️ BARRERA DE VOLATILIDAD — Solo activos en Top 50% ATR
  // Lee ATR desde Redis (atr:ranked sorted set o claves atr:*)
  // CERO llamadas a APIs externas
  // Top 30% permite atrapar rompimientos tempranos antes de volatilidad máxima
  // ═══════════════════════════════════════════════════════════════════
  async volatilityBarrier(symbol) {
    try {
      // Intentar leer desde sorted set atr:ranked (escrito por Scout)
      const ranked = await this.redis.zrevrange('atr:ranked', 0, -1, 'WITHSCORES');
      
      if (ranked.length >= 10) {
        const totalAssets = ranked.length / 2;
        // [v18.3 SCALING] Expanded from Top 50% to Top 70% for higher throughput
        const topCount = Math.max(1, Math.ceil(totalAssets * 0.7)); // top 70% de pares
        const top50Symbols = [];
        for (let i = 0; i < ranked.length; i += 2) {
          top50Symbols.push(ranked[i]);
          if (top50Symbols.length >= topCount) break;
        }
        const isTop50 = top50Symbols.includes(symbol);
        if (!isTop50) {
          log(`🚫 [BARRERA VOL] ${symbol} NO está en Top 50% ATR (ranked: ${totalAssets} activos, corte: top ${topCount})`);
        }
        return isTop50;
      }

      // Fallback: leer clave individual atr:${symbol} y comparar contra un threshold
      const atrValue = await this.redis.get(`atr:${symbol}`);
      if (!atrValue) {
        // Sin datos de ATR en Redis, permitir paso (sin datos = sin barrera)
        log(`⚠️ [BARRERA VOL] ${symbol} sin ATR en Redis — permitiendo paso`);
        return true;
      }

      const atr = parseFloat(atrValue);
      const price = await this.redis.get(`current_price:${symbol}`);
      if (!price) return true;

      const atrPercent = (atr / parseFloat(price)) * 100;
      // [v18.3 SCALING] Threshold relaxed: 1.5% → 1.0% to allow more signals in low-volatility markets
      const passes = atrPercent >= 1.0;
      if (!passes) {
        log(`🚫 [BARRERA VOL] ${symbol} ATR%=${atrPercent.toFixed(2)}% < 1.5% mínimo`);
      }
      return passes;
    } catch (e) {
      log(`⚠️ [BARRERA VOL] Error: ${e.message} — permitiendo paso`);
      return true;
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // 🛡️ BARRERA ANTI-CORRELACIÓN v7.1 — Doble Capa:
  //
  // CAPA 1: Sector (max 2 trades del mismo sector — v10.15)
  // CAPA 2: Correlación Numérica (max 2 peers con Pearson >0.75 abiertos)
  //
  // Lee correlations:peers:${symbol} de Redis — escrito por CorrelationEngine
  // Esto atrapa clumping entre sectores: si BTC y ETH correlan a 0.92,
  // y ya tienes 2 posiciones BTC-correlacionadas, ETH se bloquea
  // incluso si es "otro sector" (no debería serlo, pero la red de seguridad está).
  // ═══════════════════════════════════════════════════════════════════
  async antiCorrelationBarrier(symbol, signalData) {
    try {
      // ━━ CAPA 1: Sector overlap (original) ━━
      const currentSector = await this.redis.get(`sector:${symbol}`) || SECTOR_DEFAULT;
      
      const liveTrades = await this.redis.smembers(`executor:${(process.env.EXECUTOR_MODE || 'LIVE').toLowerCase()}:open_trades`);
      const allOpenTrades = liveTrades;

      // [LEY 1] Anti-duplicado: verificar solo en el modo LIVE
       // NUNCA sumar o mezclar modos — esto causa Data Bleed
       const signalMode = process.env.EXECUTOR_MODE || 'LIVE';
       const tradesToCheck = liveTrades;
       
       // ━━ Resolver sectores de trades abiertos desde Redis (pipeline para rendimiento) ━━
       const openSymbols = tradesToCheck.map(t => {
         try { return JSON.parse(t).symbol; } catch (_) { return null; }
       }).filter(Boolean);
       
       // Rechazar si el símbolo ya tiene posición abierta en SU PROPIO MODO
       if (openSymbols.includes(symbol)) {
         log(`🚫 [RECHAZO] ${symbol} ya tiene posición abierta — Anti-duplicado [${signalMode}]`);
         return false;
       }


      // v10.13 FIX: Contar exposición por sector LIVE
      const liveSymbols = liveTrades.map(t => {
        try { return JSON.parse(t).symbol; } catch (_) { return null; }
      }).filter(Boolean);

      const resolveSector = (idx, results) => {
        const [err, sector] = results[idx];
        return err ? SECTOR_DEFAULT : (sector || SECTOR_DEFAULT);
      };

      // Pipeline para obtener sectores de TODOS los open trades
      const allSymbolsForSector = [...new Set(liveSymbols)];
      const sectorPipeline2 = this.redis.pipeline();
      for (const sym of allSymbolsForSector) {
        sectorPipeline2.get('sector:' + sym);
      }
      const sectorLookupResults = await sectorPipeline2.exec();

      // Mapa symbol → sector
      const symbolSectorMap = new Map();
      for (let i = 0; i < allSymbolsForSector.length; i++) {
        symbolSectorMap.set(allSymbolsForSector[i], resolveSector(i, sectorLookupResults));
      }

      // Contar por sector para cada modo
      const liveSectorCount = new Map();
      for (const sym of liveSymbols) {
        const sec = symbolSectorMap.get(sym) || SECTOR_DEFAULT;
        liveSectorCount.set(sec, (liveSectorCount.get(sec) || 0) + 1);
      }
      const sectorCount = new Map();
      for (const [sec, count] of liveSectorCount) {
        sectorCount.set(sec, count);
      }

      const currentSectorCount = sectorCount.get(currentSector) || 0;

      if (currentSectorCount >= SECTOR_MAX_CONCURRENT) {
        // ━━ Sector rejection cooldown: silence this symbol for 5 minutes ━━
        try {
          await this.redis.set(`${SECTOR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', SECTOR_COOLDOWN_SECONDS);
          log(`💤 [COOLDOWN] ${symbol} silenced for ${SECTOR_COOLDOWN_SECONDS}s — sector ${currentSector} full (${currentSectorCount}/${SECTOR_MAX_CONCURRENT})`);
        } catch (_) { /* non-blocking */ }
        log(`🚫 [RECHAZO SECTOR] ${symbol} → ${currentSector} (${currentSectorCount}/${SECTOR_MAX_CONCURRENT})`);
        log(`   📊 Sectores abiertos: ${[...sectorCount.entries()].map(([s, c]) => `${s}:${c}`).join(', ')}`);
        return false;
      }

       // ━━ [v10.15 OMEGA-ALPHA] CORRELATION TSUNAMI KILL-SWITCH ━━
      // If the mean Pearson correlation among open trades exceeds 0.65,
      // block ALL new signals — the market is in a monolithic risk regime
      // where diversification is impossible. Single-asset cascade risk.
      // Use allOpenTrades for the tsunami check
      if (allOpenTrades.length >= 3) {
        try {
          // Read BTC correlation for each open symbol (fast Redis pipeline)
          const openSymbolsForCorr = allOpenTrades.map(t => {
            try { return JSON.parse(t).symbol; } catch (_) { return null; }
          }).filter(Boolean);

          const corrPipeline = this.redis.pipeline();
          for (const sym of openSymbolsForCorr) {
            corrPipeline.get(`correlations:peers:${sym}`);
          }
          const corrResults = await corrPipeline.exec();
          
          let totalCorr = 0;
          let corrCount = 0;
          for (const [err, data] of corrResults) {
            if (!err && data) {
              try {
                const peers = JSON.parse(data);
                // Find BTCUSDT correlation from peers list
                const btcPeer = peers.find(p => p.symbol === 'BTCUSDT');
                if (btcPeer && typeof btcPeer.correlation === 'number') {
                  totalCorr += Math.abs(btcPeer.correlation);
                  corrCount++;
                }
              } catch (_) {}
            }
          }
          
          if (corrCount >= 2) {
            const meanCorr = totalCorr / corrCount;
            if (meanCorr > CORRELATION_TSUNAMI_THRESHOLD) {
              log(`🌊 [TSUNAMI] CORRELATION TSUNAMI DETECTED — Mean BTC corr: ${meanCorr.toFixed(3)} > ${CORRELATION_TSUNAMI_THRESHOLD} across ${corrCount} open trades`);
              log(`   🛑 Blocking ALL new signals. Market in monolithic risk regime.`);
              await this.redis.incr('metrics:correlation_tsunami_blocked');
              // [v10.15] Publish CRITICAL alert to Panopticon → Telegram
              if (this.publisher?.status === 'ready') {
                await this.publisher.publish('panopticon:alerts', JSON.stringify({
                  timestamp: Date.now(),
                  severity: 'CRITICAL',
                  count: 1,
                  items: [{
                    severity: 'CRITICAL',
                    type: 'CORRELATION_TSUNAMI',
                    message: `Mean BTC correlation ${meanCorr.toFixed(3)} > ${CORRELATION_TSUNAMI_THRESHOLD} across ${corrCount} open trades. ALL new signals blocked.`,
                  }]
                }));
              }
              this.lastRejectionReason = 'CORRELATION_TSUNAMI_DETECTED';
              return false;
            }
            if (meanCorr > 0.55) {
              log(`⚠️ [TSUNAMI-WATCH] Elevated correlation: ${meanCorr.toFixed(3)} — near tsunami threshold ${CORRELATION_TSUNAMI_THRESHOLD}`);
            }
          }
        } catch (_) {
          // Non-blocking — if correlation data unavailable, allow signal through
        }
      }

      // ━━ CAPA 2: Correlación numérica (Pearson >0.75) ━━
      // Leer peers correlacionados del CorrelationEngine desde Redis
      const peersStr = await this.redis.get(`correlations:peers:${symbol}`);
      const highCorrPeers = peersStr ? JSON.parse(peersStr) : [];
      
      // Use allOpenTrades for peer correlation check
      if (highCorrPeers.length > 0 && allOpenTrades.length > 0) {
        // Contar cuántos peers correlacionados ya tienen posiciones abiertas
        let correlatedOpenCount = 0;
        const correlatedSymbols = [];
        
        // Parse all open trades to get symbols
        const allOpenSymbols = allOpenTrades.map(t => {
          try { return JSON.parse(t).symbol; } catch (_) { return null; }
        }).filter(Boolean);
        
        for (const peer of highCorrPeers) {
          if (allOpenSymbols.includes(peer.symbol)) {
            correlatedOpenCount++;
            // Obtener sector del peer para contexto
            const peerSector = await this.redis.get(`sector:${peer.symbol}`) || SECTOR_DEFAULT;
            correlatedSymbols.push(`${peer.symbol}(${peer.correlation}|${peer.direction || '+'},${peerSector})`);
          }
        }

        if (correlatedOpenCount >= CORRELATION_PEER_LIMIT) {
          log(`🚫 [RECHAZO CORRELACIÓN] ${symbol} tiene ${correlatedOpenCount}/${CORRELATION_PEER_LIMIT} peers correlacionados abiertos`);
          log(`   🔗 Peers correlacionados: ${correlatedSymbols.join(', ')}`);
          await this.redis.incr('metrics:barrier_correlation_rejected');
          return false;
        }

        if (correlatedOpenCount > 0) {
          log(`⚠️ [CORRELACIÓN] ${symbol}: ${correlatedOpenCount}/${CORRELATION_PEER_LIMIT} peers correlacionados — pasando con precaución (${correlatedSymbols.join(', ')})`);
        }
      }

      log(`✅ [BARRERA OK] ${symbol} → ${currentSector} (${currentSectorCount}/${SECTOR_MAX_CONCURRENT}) | Peers correlacionados: ${highCorrPeers.length > 0 ? 'revisados' : 'sin datos'} | Total abierto: ${allOpenTrades.length}`);
      return true;
    } catch (e) {
      log(`⚠️ [BARRERA] Error: ${e.message} — permitiendo paso`);
      return true;
    }
  }

  async initialize() {
    try {
      log('Inicializando Analyst Agent...');

      this.redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 2000),
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 10000
      });

      this.publisher = this.redis.duplicate();
      this.subscriber = this.redis.duplicate();

      // ═══════════════════════════════════════════════════════════════════
      // 🛡️ ANTI-EPIPE SHIELD v1.0 — Resiliencia ante micro-cortes de Redis
      // Maneja EPIPE y "Connection is closed" sin suicidarse
      // ═══════════════════════════════════════════════════════════════════
      const setupRedisShield = (redisInstance, name) => {
        redisInstance.on('error', (err) => {
          if (err.code === 'EPIPE' || err.message.includes('Connection is closed')) {
            console.warn(`⚠️ [${name}] Micro-corte de Redis detectado (EPIPE). Ignorando y reintentando...`);
          } else {
            console.error(`❌ [${name}] Error en Redis:`, err.message);
          }
        });
        redisInstance.on('end', () => {
          console.warn(`⚠️ [${name}] Conexión a Redis finalizada de forma inesperado. Reconnecting...`);
        });
      };

      [this.redis, this.publisher, this.subscriber].forEach((r, i) => {
        setupRedisShield(r, ['AnalystMain', 'Publisher', 'Subscriber'][i]);
      });

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect(),
        this.subscriber.connect()
      ]);

      const savedRegime = await this.redis.get(STATE_KEYS.REGIME);
      if (savedRegime) {
        this.currentRegime = JSON.parse(savedRegime).regime;
      }

      await this.subscribeToChannels();
      this.isInitialized = true;

      // v10.13: Health check - verify sectors are seeded in Redis (SCAN instead of KEYS)
      let sectorCount = 0;
      let scanCursor = '0';
      do {
        const [nextCursor, keys] = await this.redis.scan(scanCursor, 'MATCH', 'sector:*', 'COUNT', 200);
        scanCursor = nextCursor;
        sectorCount += keys.length;
      } while (scanCursor !== '0');
      if (sectorCount < 10) {
        log('⚠️ SECTORES INCOMPLETOS: Solo ' + sectorCount + ' sectores en Redis. Ejecutar: node scripts/omni-v7-redis-init.js');
      } else {
        log('✅ Sectores OK: ' + sectorCount + ' mapeados');
      }

      log('✅ Analyst Agent inicializado');
    } catch (error) {
      log('❌ Error inicializando:', error.message);
      throw error;
    }
  }

  async subscribeToChannels() {
    await this.subscriber.subscribe(CHANNELS.INPUT);
    log(`Suscrito a ${CHANNELS.INPUT}`);

    this.subscriber.on('message', async (channel, message) => {
      try {
        const data = JSON.parse(message);
        await this.analyzeSignal(data);
      } catch (error) {
        log('Error procesando señal:', error.message);
      }
    });
  }

  async analyzeSignal(signalData) {
    // 🛡️ FILTER USDT (CEO ORDER)
    if (!signalData || !signalData.symbol || !signalData.symbol.endsWith("USDT")) {
      log(`🛡️ [FILTRO USDT] Rechazado: ${signalData?.symbol || 'N/A'}`);
      return null;
    }

    // 🛡️ BARRERA DE INTEGRIDAD v8.2.2 - Filtrado de Señales Fantasma
    if (!signalData || !signalData.symbol || signalData.symbol === 'undefined' || signalData.symbol === '') {
      log(`🗑️ [INTEGRIDAD] Señal malformada detectada y descartada: symbol=${signalData?.symbol || 'N/A'}`);
      return null;
    }

    // v10.13: Blacklist Bybit - reject early to save CPU
    if (BYBIT_BLACKLISTED_SYMBOLS.includes(signalData.symbol)) {
      log(`🛑 [BLACKLIST] ${signalData.symbol} — Bybit no opera este contrato, descartando`);
      return null;
    }

    // [v10.17 STRICT SHORT-ONLY] Kill-switch: block ALL long (buy) signals if enabled
    if (STRICT_SHORT_ONLY) {
      const sigDir = signalData.direction || signalData.side || '';
      if (sigDir === 'buy' || sigDir === 'LONG') {
        log(`🚫 [STRICT-SHORT-ONLY] ${signalData.symbol} LONG BLOQUEADO — Modo solo ventas activo`);
        const rejected = {
          symbol: signalData.symbol,
          confirmed: false,
          rejectionReason: 'LONG_BLOCKED_BY_COMMANDER_STRICT_SHORT',
          confidenceScore: 0,
          timestamp: Date.now(),
          processingTimeMs: 0
        };
        await this.publish(CHANNELS.OUTPUT, rejected);
        await this.logAnalysis(rejected);
        return rejected;
      }
    }

    // ━━ SECTOR REJECTION COOLDOWN v10.4 ━━
    // If this symbol was recently rejected by the sector barrier, skip entirely
    // to prevent CPU/logging burn from repeated identical rejections
    if (signalData.symbol) {
      try {
        const cooldownKey = `${SECTOR_COOLDOWN_PREFIX}${signalData.symbol}`;
        const cooldown = await this.redis.get(cooldownKey);
        if (cooldown) {
          return null; // Silently drop — already rejected recently
        }
      } catch (_) { /* Redis error — allow signal through */ }
    }

    const { symbol, price, volume, hotScore, timestamp, tradeId } = signalData;

    const startTime = Date.now();
    log(`📊 Analizando: ${symbol} (score: ${hotScore?.toFixed(1) || 'N/A'})`);

    // ━━ [v13.7] BARRERAS PARALELAS — Promise.all() reduce latencia de ~30ms a ~8ms ━━
    const signalDirection = signalData.direction || signalData.side || 'buy';
    const [passesVolatility, macroGate, chopResult, passesCorrelation] = await Promise.all([
      this.volatilityBarrier(symbol).catch(() => false),
      this.macroTrendGate(signalDirection, symbol).catch(() => ({ allowed: true, reason: 'MACRO_GATE_ERROR', btcRegime: 'UNKNOWN' })),
      this.choppinessBarrier(symbol).catch(() => ({ isChoppy: false, directionalRatio: 1, atrPct: 0 })),
      this.antiCorrelationBarrier(symbol, signalData).catch(() => true)
    ]);

    // Barrera 1: Volatilidad — Solo Top 50% ATR
    if (!passesVolatility) {
      try {
        await this.redis.set(`${ATR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', ATR_COOLDOWN_SECONDS);
      } catch (_) { /* non-blocking */ }
      const rejected = {
        symbol, confirmed: false, rejectionReason: 'ATR_FUERA_TOP50', confidenceScore: 0,
        timestamp: Date.now(), processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:barrier_atr_rejected');
      log(`🚫 RECHAZADO [VOLATILIDAD]: ${symbol} — ATR insuficiente`);
      return rejected;
    }

    // Macro Trend Gate
    if (!macroGate.allowed) {
      const rejected = {
        symbol, confirmed: false, rejectionReason: macroGate.reason, confidenceScore: 0,
        timestamp: Date.now(), processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:macro_trend_blocked');
      log(`🚫 RECHAZADO [MACRO-TREND]: ${symbol} — ${macroGate.reason} (BTC: ${macroGate.btcRegime})`);
      return rejected;
    }

    // [LEY 8] HUMAN FEEDBACK Q-TABLE GATE
    const qTableKey = `livefire:${symbol}:${signalDirection}`;
    let qValue = 0;
    try {
      const qRaw = await this.redis.hget('selflearning:q_table', qTableKey);
      qValue = qRaw ? parseFloat(qRaw) : 0;
    } catch (_) { /* non-blocking — default to neutral */ }
    if (qValue < -1.0) {
      const rejected = {
        symbol, confirmed: false, rejectionReason: 'Q_TABLE_BLOCKED', confidenceScore: 0,
        qValue, timestamp: Date.now(), processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:q_table_blocked');
      log(`🚫 RECHAZADO [Q-TABLE]: ${symbol} ${signalDirection} — Q=${qValue.toFixed(4)} (aprendizaje de cierres previos)`);
      return rejected;
    }
    if (qValue < 0) {
      log(`⚠️ [Q-TABLE] ${symbol} ${signalDirection} — Q=${qValue.toFixed(4)} (castigo leve, permitido con penalización)`);
    } else if (qValue > 0) {
      log(`✅ [Q-TABLE] ${symbol} ${signalDirection} — Q=${qValue.toFixed(4)} (experiencia positiva previa)`);
    }

    // Choppiness Detection Barrier
    if (chopResult.isChoppy) {
      const rejected = {
        symbol, confirmed: false, rejectionReason: 'CHOPPY_MARKET_DETECTED', confidenceScore: 0,
        timestamp: Date.now(), processingTimeMs: Date.now() - startTime,
        choppinessData: { directionalRatio: chopResult.directionalRatio, atrPct: chopResult.atrPct }
      };
      try {
        await this.redis.set(`${ATR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', 180);
      } catch (_) { /* non-blocking */ }
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:choppiness_rejected');
      log(`🚫 RECHAZADO [CHOPPINESS]: ${symbol} — Mercado lateral | dirRatio: ${chopResult.directionalRatio?.toFixed(3)}`);
      return rejected;
    }

    // Barrera 2: Anti-Correlación — Máx 2 del mismo sector + Tsunami Kill-Switch
    if (!passesCorrelation) {
      const rejectionReason = this.lastRejectionReason || 'LIMITE_SECTOR_ALCANZADO';
      this.lastRejectionReason = null;
      try {
        await this.redis.set(`${SECTOR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', SECTOR_COOLDOWN_SECONDS);
        log(`💤 [COOLDOWN] ${symbol} silenced for ${SECTOR_COOLDOWN_SECONDS}s — ${rejectionReason}`);
      } catch (_) { /* non-blocking */ }
      const rejected = {
        tradeId: tradeId || `trade-${Date.now()}`, symbol, confirmed: false, rejectionReason,
        confidenceScore: 0, timestamp: Date.now(), processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:barrier_sector_rejected');
      log(`🚫 RECHAZADO [CORRELACIÓN]: ${symbol} — ${rejectionReason}`);
      return rejected;
    }

    // ━━ Si pasa ambas barreras, análisis completo ━━
    // [v11.1.0 FIX] Use macro regime from Redis (BULLISH/BEARISH) not internal detection
    const btcRegimeKey = MACRO_TREND_CONFIG.BTC_REGIME_KEY;
    let btcRegimeRaw = await this.redis.get(btcRegimeKey);
    // DEBUG: Force read from correct key if null
    if (!btcRegimeRaw) {
      btcRegimeRaw = await this.redis.get('macro:regime:btc');
    }
    const regime = btcRegimeRaw ? String(btcRegimeRaw).toUpperCase() : await this.detectCurrentRegime(symbol);
    // [DEBUG] Log what we actually read
    log(`[MACRO-DEBUG] symbol=${symbol}, key=${btcRegimeKey}, raw=${btcRegimeRaw}, final_regime=${regime}`);
    const correlations = await this.analyzeCorrelations(symbol);
    const macroContext = await this.getMacroContext();
    // ━━ Leer sector desde Redis (hot-reload) ━━
    const symbolSector = await this.redis.get(`sector:${symbol}`) || SECTOR_DEFAULT;
    const confidenceScore = this.calculateConfidence(hotScore, regime, correlations, signalDirection, macroContext);

    // [LEY 5] - PRIORITY 5: Short en Bull Market (Reversal plays) v11.2.0
    // Allow shorts when BTC is BULLISH, price > EMA200*1.02 (overbought), and high confidence
    let allowShortInBull = false;
    if (regime === 'BULLISH' && confidenceScore > 0.85) {
      try {
        const btcPriceRaw = await this.redis.get(MACRO_TREND_CONFIG.BTC_PRICE_KEY);
        const btcEma200Raw = await this.redis.get(MACRO_TREND_CONFIG.BTC_EMA200_KEY);
        const btcPrice = btcPriceRaw ? parseFloat(btcPriceRaw) : 0;
        const btcEma200 = btcEma200Raw ? parseFloat(btcEma200Raw) : 0;
        if (btcPrice > 0 && btcEma200 > 0 && btcPrice > btcEma200 * 1.02) {
          allowShortInBull = true;
          log(`✅ [MACRO-TREND] ${symbol} SHORT ALLOWED en BULLISH — BTC($${btcPrice.toFixed(0)}) > EMA200*1.02($${(btcEma200*1.02).toFixed(0)}) | conf: ${(confidenceScore*100).toFixed(1)}%`);
        }
      } catch (e) {
        log(`⚠️ [MACRO-TREND] Error checking short allowance: ${e.message}`);
      }
    }

    // [v13.5.4 FIX] DYNAMIC CONFIDENCE THRESHOLD by market regime
    // LOW_VOL → 0.35, RANGING → 0.40, TRENDING → 0.50, VOLATILE → 0.65
    const dynamicThreshold = this.getDynamicThreshold(regime);
    log(`🔧 [DYN-THRESHOLD] regime=${regime} base=${this.options.minConfidence} dynamic=${dynamicThreshold.toFixed(2)}`);
    const analysisApproved = confidenceScore >= dynamicThreshold && 
                         regime !== REGIMES.VOLATILE;

     // [v13.5.4] ABSOLUTE SYMMETRY: Infer direction from momentum if missing
      let resultDirection = signalData.direction || signalData.side || null;
      if (!resultDirection) {
        // [v13.5.4] Symmetric momentum: > 50 = buy, < 50 = sell
        resultDirection = hotScore >= 50 ? 'buy' : 'sell';
      }

     const result = {
       tradeId: tradeId || `trade-${Date.now()}`,
       symbol,
       direction: resultDirection, // ← NOW INCLUDED for RiskManager/Executor
       price, // FIX: Include price at top level for RiskManager
       regime,
       correlations,
       macroContext,
       confidenceScore: parseFloat(confidenceScore.toFixed(3)),
       confirmed: analysisApproved,
       sector: symbolSector,
       volatilityBarrier: true,
       antiCorrelationBarrier: true,
       analysis: {
         price,
         volume,
         hotScore,
          regimeStrength: await this.getRegimeStrength(symbol),
         marketDepth: await this.getMarketDepth(symbol)
       },
       timestamp: Date.now(),
       processingTimeMs: Date.now() - startTime
     };

      // [LEY 5] — PRIORITY 1: Fee-Viability Filter (v11.2.0)
      // Reject trades where fees consume >30% of expected 0.3% profit target
      // [v13.5.1 FIX] Moved AFTER result declaration — was causing ReferenceError 'Cannot access result before initialization'
      if (analysisApproved) {
        try {
          const entryPrice = parseFloat(price) || 0;
          const positionSizeUSD = parseFloat(process.env.POSITION_SIZE_USD) || 50;
          const feeRate = parseFloat(process.env.TRADE_FEE_TAKER) || 0.00055;
          const notional = entryPrice > 0 ? positionSizeUSD / entryPrice : 0;
          const feeCost = notional * feeRate;
          const expectedGrossPnL = positionSizeUSD * 0.003; // 0.3% target
          
          if (feeCost > 0 && expectedGrossPnL > 0 && feeCost > expectedGrossPnL * 0.3) {
            log(`🚫 [FEE-TRAP] ${symbol} RECHAZADO | fee: $${feeCost.toFixed(4)} > 30% expected profit ($${expectedGrossPnL.toFixed(4)}) | notional: ${notional.toFixed(2)}`);
            result.confirmed = false;
            result.rejectionReason = 'FEE_TRAP';
            await this.redis.incr('metrics:fee_trap_rejected');
            return result;
          }
        } catch (feeError) {
          log(`⚠️ [FEE-TRAP] Error calculando viabilidad: ${feeError.message}`);
        }
      }

    await this.publish(CHANNELS.OUTPUT, result);

    await this.saveRegime(regime);
    this.updateRegimeHistory(regime);

    await this.logAnalysis(result);

    log(`✅ ${symbol}: régimen=${regime}, confianza=${confidenceScore.toFixed(2)}, aprobado=${analysisApproved}, sector=${symbolSector}`);

    return result;
  }

  async detectCurrentRegime(symbol) {
    try {
      const prices = await this.getPriceHistory(symbol, 30);
      
      if (prices.length < ANALYZER_CONFIG.minHistoryForRegime) {
        return REGIMES.RANGING;
      }

      const recentPrices = prices.slice(-10);
      const olderPrices = prices.slice(-30, -10);

      const recentChange = ((recentPrices[recentPrices.length - 1] - recentPrices[0]) / recentPrices[0]) * 100;
      const olderChange = ((olderPrices[olderPrices.length - 1] - olderPrices[0]) / olderPrices[0]) * 100;

      const recentVol = this.calculateVolatility(recentPrices);
      const olderVol = this.calculateVolatility(olderPrices);

      if (recentVol > olderVol * 1.5 && recentVol > 2) {
        return REGIMES.VOLATILE;
      }

      if (recentVol < olderVol * 0.5 && recentVol < 0.5) {
        return REGIMES.LOW_VOLATILITY;
      }

      if (recentChange > 1.5 && olderChange > 0) {
        return REGIMES.TRENDING_UP;
      }

      if (recentChange < -1.5 && olderChange < 0) {
        return REGIMES.TRENDING_DOWN;
      }

      return REGIMES.RANGING;
    } catch (error) {
      log('Error detectando régimen:', error.message);
      return REGIMES.RANGING;
    }
  }

  async getPriceHistory(symbol, count) {
    const key = `prices:${symbol}`;
    const data = await this.redis.lrange(key, -count, -1);
    
    return data.map(item => {
      try {
        return JSON.parse(item).price;
      } catch {
        return parseFloat(item);
      }
    }).filter(p => !isNaN(p));
  }

  calculateVolatility(prices) {
    if (prices.length < 2) return 0;
    
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i-1]) / prices[i-1] * 100);
    }
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    
    return Math.sqrt(variance);
  }

  async getRegimeStrength(symbol) {
    try {
      const [btcRegimeRaw, btcPriceRaw, btcEma200Raw, dominanceRaw, fearGreedRaw] = await Promise.all([
        this.redis.get('macro:regime:btc'),
        this.redis.get('current_price:BTCUSDT'),
        this.redis.get('macro:btc_ema200'),
        this.redis.get('macro:btc_dominance'),
        this.redis.get('macro:fear_greed_index')
      ]);

      let strength = 0.5;

      const btcRegime = (btcRegimeRaw || '').toUpperCase();
      if (btcRegime.includes('TRENDING_UP') || btcRegime.includes('TRENDING_DOWN')) {
        strength += 0.2;
      } else if (btcRegime.includes('VOLATILE')) {
        strength += 0.15;
      } else if (btcRegime.includes('LOW_VOL') || btcRegime.includes('RANGE')) {
        strength -= 0.1;
      }

      const btcPrice = parseFloat(btcPriceRaw);
      const btcEma200 = parseFloat(btcEma200Raw);
      if (btcPrice > 0 && btcEma200 > 0) {
        const distance = Math.abs(btcPrice - btcEma200) / btcEma200;
        if (distance > 0.05) strength += 0.15;
        else if (distance > 0.02) strength += 0.08;
      }

      const fearGreed = parseFloat(fearGreedRaw);
      if (!isNaN(fearGreed) && fearGreed > 0) {
        if (fearGreed < 20 || fearGreed > 80) strength += 0.1;
        else if (fearGreed < 40 || fearGreed > 60) strength += 0.05;
      }

      const dominance = parseFloat(dominanceRaw);
      if (!isNaN(dominance) && dominance > 0) {
        if (dominance > 60 || dominance < 40) strength += 0.05;
      }

      return parseFloat(Math.min(1, Math.max(0.3, strength)).toFixed(2));
    } catch {
      return 0.65;
    }
  }

  async getMarketDepth(symbol) {
    return {
      bidAskSpread: 0.01,
      liquidity: 1000000,
      orderImbalance: 0
    };
  }

  async analyzeCorrelations(symbol) {
    const correlations = {};
    const baseSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

    for (const base of baseSymbols) {
      if (base === symbol) continue;

      try {
        const cacheKey = `${symbol}-${base}`;
        
        if (this.correlationsCache.has(cacheKey)) {
          correlations[base] = this.correlationsCache.get(cacheKey);
          continue;
        }

        const symbolPrices = await this.getPriceHistory(symbol, MAX_CORRELATION_PAIRS);
        const basePrices = await this.getPriceHistory(base, MAX_CORRELATION_PAIRS);

        if (symbolPrices.length >= ANALYZER_CONFIG.minHistoryForCorrelation && 
            basePrices.length >= ANALYZER_CONFIG.minHistoryForCorrelation) {
          const correlation = this.calculateCorrelation(symbolPrices, basePrices);
          correlations[base] = parseFloat(correlation.toFixed(2));
          this.correlationsCache.set(cacheKey, correlations[base]);
        } else {
          correlations[base] = 0;
        }
      } catch (error) {
        log(`Error correlación ${base}:`, error.message);
        correlations[base] = 0;
      }
    }

    return correlations;
  }

  calculateCorrelation(arr1, arr2) {
    const n = Math.min(arr1.length, arr2.length);
    if (n < 2) return 0;

    const slice1 = arr1.slice(-n);
    const slice2 = arr2.slice(-n);

    const mean1 = slice1.reduce((a, b) => a + b, 0) / n;
    const mean2 = slice2.reduce((a, b) => a + b, 0) / n;

    let num = 0, den1 = 0, den2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = slice1[i] - mean1;
      const dy = slice2[i] - mean2;
      num += dx * dy;
      den1 += dx * dx;
      den2 += dy * dy;
    }

    const den = Math.sqrt(den1 * den2);
    return den > 0 ? num / den : 0;
  }

  async getMacroContext() {
    try {
      const [dominance, fearGreed] = await Promise.all([
        this.redis.get('macro:btc_dominance'),
        this.redis.get('macro:fear_greed_index')
      ]);
      const tradFiContext = await this.getTradFiContext();

      return {
        bitcoinDominance: dominance ? parseFloat(dominance) : 52.5,
        fearGreedIndex: fearGreed ? parseFloat(fearGreed) : 50,
        sentiment: this.getSentimentFromFearGreed(parseFloat(fearGreed) || 50),
        tradFi: tradFiContext,
        timestamp: Date.now()
      };
    } catch {
      return {
        bitcoinDominance: 52.5,
        fearGreedIndex: 50,
        sentiment: 'neutral',
        tradFi: { sentimentScore: 50, status: 'neutral' },
        timestamp: Date.now()
      };
    }
  }

  getSentimentFromFearGreed(index) {
    if (index < 25) return 'extreme_fear';
    if (index < 45) return 'fear';
    if (index < 55) return 'neutral';
    if (index < 75) return 'greed';
    return 'extreme_greed';
  }

  // ━━ [v14.8 TRADFI PHALANX] ━━
  async getTradFiContext() {
    try {
      // Read hotscores for key TradFi assets
      const [spxRaw, ndxRaw, eurusdRaw] = await Promise.all([
        this.redis.get('hotscore:INDICES:SPX'),
        this.redis.get('hotscore:INDICES:NDX'),
        this.redis.get('hotscore:FOREX:EURUSD')
      ]);

      const scores = [];
      if (spxRaw) scores.push(parseFloat(spxRaw));
      if (ndxRaw) scores.push(parseFloat(ndxRaw));
      if (eurusdRaw) scores.push(parseFloat(eurusdRaw)); // EURUSD up = Dollar down = Good for Risk-on

      if (scores.length === 0) {
        return { sentimentScore: 50, status: 'neutral' };
      }

      // Average the TradFi momentum
      const sentimentScore = scores.reduce((a, b) => a + b, 0) / scores.length;
      
      let status = 'neutral';
      if (sentimentScore > 65) status = 'bullish';
      else if (sentimentScore < 35) status = 'bearish';

      return { sentimentScore, status };
    } catch (e) {
      log(`⚠️ [TRADFI] Error reading context: ${e.message}`);
      return { sentimentScore: 50, status: 'neutral' };
    }
  }

  calculateConfidence(hotScore, regime, correlations, direction, macroContext) {
    if (!hotScore) return 0.5;
    console.log(`[CONF-DEBUG] hotScore=${hotScore}, regime=${regime}, direction=${direction}`);
    
    let confidence = hotScore / 100;

    // [v13.5.4] ABSOLUTE SYMMETRY: Direction-aware regime weighting
    // Strictly symmetric: 1.25 boost for alignment, 0.75 penalty for counter-trend (±25%)
    const isLong = direction === 'buy' || direction === 'LONG';
    const isShort = direction === 'sell' || direction === 'SHORT';

    // Normalize regime string to match REGIMES constants (Scout sends "BULLISH", REGIMES uses "TRENDING_UP")
    const regimeUpper = (regime || '').toUpperCase();
    let normalizedRegime = regimeUpper;
    if (regimeUpper.includes('BULL') || regimeUpper.includes('UP') || regimeUpper.includes('TRENDING_UP')) {
      normalizedRegime = REGIMES.TRENDING_UP;
    } else if (regimeUpper.includes('BEAR') || regimeUpper.includes('DOWN') || regimeUpper.includes('TRENDING_DOWN')) {
      normalizedRegime = REGIMES.TRENDING_DOWN;
    } else if (regimeUpper.includes('VOLATILE') || regimeUpper.includes('CRASH')) {
      normalizedRegime = REGIMES.VOLATILE;
    } else if (regimeUpper.includes('LOW_VOL') || regimeUpper.includes('RANGE')) {
      normalizedRegime = REGIMES.LOW_VOLATILITY;
    }

    let alignmentMultiplier = 1.0;
    if (normalizedRegime === REGIMES.TRENDING_UP) {
      alignmentMultiplier = isLong ? 1.25 : 0.75;
    } else if (normalizedRegime === REGIMES.TRENDING_DOWN) {
      alignmentMultiplier = isShort ? 1.25 : 0.75;
    } else if (normalizedRegime === REGIMES.VOLATILE) {
      alignmentMultiplier = 0.5; // Both penalized equally in chaos
    } else if (normalizedRegime === REGIMES.LOW_VOLATILITY) {
      alignmentMultiplier = 1.1; // Both boosted equally in stable setups
    }

    // ━━ [v14.8 TRADFI PHALANX] Tailwind / Headwind ━━
    if (macroContext && macroContext.tradFi) {
      const tradFiScore = macroContext.tradFi.sentimentScore;
      if (isLong) {
        if (tradFiScore > 65) {
          alignmentMultiplier *= 1.10; // +10% Tailwind (TradFi Bullish)
          log(`[TRADFI-SYNC] Viento a favor (Tailwind): TradFi Bullish (${tradFiScore.toFixed(1)}) -> Boost +10% a LONG`);
        } else if (tradFiScore < 35) {
          alignmentMultiplier *= 0.90; // -10% Headwind (TradFi Bearish)
          log(`[TRADFI-SYNC] Viento en contra (Headwind): TradFi Bearish (${tradFiScore.toFixed(1)}) -> Penalización -10% a LONG`);
        }
      } else if (isShort) {
        if (tradFiScore < 35) {
          alignmentMultiplier *= 1.10; // +10% Tailwind (TradFi Bearish helps Shorts)
          log(`[TRADFI-SYNC] Viento a favor (Tailwind): TradFi Bearish (${tradFiScore.toFixed(1)}) -> Boost +10% a SHORT`);
        } else if (tradFiScore > 65) {
          alignmentMultiplier *= 0.90; // -10% Headwind (TradFi Bullish hurts Shorts)
          log(`[TRADFI-SYNC] Viento en contra (Headwind): TradFi Bullish (${tradFiScore.toFixed(1)}) -> Penalización -10% a SHORT`);
        }
      }
    }

    confidence *= alignmentMultiplier;

    const btcCorrelation = correlations['BTCUSDT'] || 0;
    if (btcCorrelation > 0.7) {
      confidence *= 1.15;
    } else if (btcCorrelation < -0.3) {
      confidence *= 0.85;
    }

    return Math.min(1, Math.max(0, confidence));
  }

  async saveRegime(regime) {
    const data = { regime, timestamp: Date.now() };
    
    await this.redis.set(STATE_KEYS.REGIME, JSON.stringify(data), 'EX', 3600);
  }

  updateRegimeHistory(regime) {
    this.regimeHistory.push({ regime, timestamp: Date.now() });
    
    if (this.regimeHistory.length > 100) {
      this.regimeHistory = this.regimeHistory.slice(-100);
    }
  }

  getDynamicThreshold(regime) {
    const baseThreshold = this.options.minConfidence;
    const regimeUpper = (regime || '').toUpperCase();
    if (regimeUpper.includes('LOW_VOL') || regimeUpper.includes('RANGE')) {
      return Math.min(baseThreshold, 0.35);
    }
    if (regimeUpper.includes('TRENDING') || regimeUpper.includes('BULL') || regimeUpper.includes('BEAR')) {
      return Math.min(baseThreshold, 0.50);
    }
    if (regimeUpper.includes('VOLATILE') || regimeUpper.includes('CRASH')) {
      return Math.max(baseThreshold, 0.65);
    }
    return baseThreshold;
  }

  async logAnalysis(result) {
    try {
      await this.redis.xadd(
        STREAMS.ANALYSIS,
        '*',
        'result',
        JSON.stringify(result)
      );
    } catch (error) {
      log('Error en log:', error.message);
    }
  }

  async publish(channel, data) {
    if (this.publisher?.status === 'ready') {
      await this.publisher.publish(channel, JSON.stringify(data));
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      try {
        if (this.redis?.status === 'ready') {
          await this.redis.set('analyst:heartbeat', String(Date.now()), 'EX', 120);
        }
        if (this.publisher?.status === 'ready') {
          await this.publish('SYSTEM_HEARTBEAT', {
            agent: 'analyst',
            state: this.currentRegime,
            timestamp: Date.now(),
            status: 'Analizando señales'
          });
        }
      } catch (_) { /* non-blocking */ }
    }, 15000);
  }

  async start() {
    if (this.isRunning) return;
    
    await this.initialize();
    this.setupHeartbeat();
    
    this.isRunning = true;
    log('🟢 Analyst Agent iniciado');
  }

  async stop() {
    if (!this.isRunning) return;
    
    this.isRunning = false;
    
    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit(),
      this.subscriber?.quit()
    ].filter(Boolean));
    
    this.isInitialized = false;
    log('🔴 Analyst Agent detenido');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isInitialized: this.isInitialized,
      currentRegime: this.currentRegime,
      regimeHistoryLength: this.regimeHistory.length,
      correlationsCached: this.correlationsCache.size
    };
  }
}

const analyst = new AnalystAgent();

// Auto-start when executed directly by PM2
analyst.start().catch(err => {
  console.error('[ANALYST] Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await analyst.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await analyst.stop();
  process.exit(0);
});

export default analyst;
export { AnalystAgent, CHANNELS, REGIMES, STREAMS };