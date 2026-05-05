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
    TRENDING_UP: 1.2,
    TRENDING_DOWN: 0.7,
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

      if (signalDirection === 'buy' || signalDirection === 'LONG') {
        // If BTC is bearish, block ALL longs regardless of symbol
        if (btcRegime.includes('DOWN') || btcRegime.includes('TRENDING_DOWN')) {
          log(`🚫 [MACRO-TREND] ${symbol} LONG BLOQUEADO — BTC régimen BEARISH (${btcRegime})`);
          await this.redis.incr('metrics:macro_trend_long_blocked');
          return { allowed: false, reason: 'MACRO_BEARISH_LONG_BLOCKED', btcRegime };
        }
        // If BTC price is below EMA200, block longs (macro bearish structure)
        // ONLY if EMA200 and price are both valid — never assume BULLISH on bad data
        if (emaValid && priceValid && btcPrice < btcEma200 * 0.99) {
          log(`🚫 [MACRO-TREND] ${symbol} LONG BLOQUEADO — BTC($${btcPrice.toFixed(0)}) < EMA200($${btcEma200.toFixed(0)})`);
          await this.redis.incr('metrics:macro_trend_long_blocked');
          return { allowed: false, reason: 'MACRO_BEARISH_EMA_BLOCKED', btcRegime };
        }
      }

      // Neutral/Bullish BTC — allow signal through
      log(`✅ [MACRO-TREND] ${symbol} ${signalDirection} OK — BTC régimen: ${btcRegime}`);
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
        // FIXED: Expanded from Top 30% to Top 50% for higher frequency
        const top50Count = Math.max(1, Math.ceil(totalAssets * 0.5)); // top 50% de pares
        const top50Symbols = [];
        for (let i = 0; i < ranked.length; i += 2) {
          top50Symbols.push(ranked[i]);
          if (top50Symbols.length >= top50Count) break;
        }
        const isTop50 = top50Symbols.includes(symbol);
        if (!isTop50) {
          log(`🚫 [BARRERA VOL] ${symbol} NO está en Top 50% ATR (ranked: ${totalAssets} activos, corte: top ${top50Count})`);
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
      // Threshold: ATR debe ser >= 1.5% del precio (volatilidad suficiente)
      const passes = atrPercent >= 1.5;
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
      
      // [LEY 1] Data bleed prevention — leer PAPER y LIVE por separado via Promise.all, NUNCA sumar
      // El bior interpreta la señal en UN solo modo (LIVE o PAPER), no ambos.
      // Contar ambos combinados causaba bloqueo total cuando PAPER llenaba el sector
      // y bloqueaba todas las señales LIVE (718K+ rechazos).
      // Ahora usamos max(liveSectorCount, paperSectorCount) por sector.
      const [liveTrades, paperTrades] = await Promise.all([
        this.redis.smembers('executor:live:open_trades'),
        this.redis.smembers('executor:paper:open_trades')
      ]);

      const allOpenTrades = [...liveTrades, ...paperTrades];

      // [LEY 1] Anti-duplicado: verificar solo en el modo de la señal (LIVE o PAPER)
       // NUNCA sumar o mezclar modos — esto causa Data Bleed
       const signalMode = signalData?.executorMode || process.env.EXECUTOR_MODE || 'PAPER';
       const tradesToCheck = signalMode === 'LIVE' ? liveTrades : paperTrades;
       
       // ━━ Resolver sectores de trades abiertos desde Redis (pipeline para rendimiento) ━━
       const openSymbols = tradesToCheck.map(t => {
         try { return JSON.parse(t).symbol; } catch (_) { return null; }
       }).filter(Boolean);
       
       // Rechazar si el símbolo ya tiene posición abierta en SU PROPIO MODO
       if (openSymbols.includes(symbol)) {
         log(`🚫 [RECHAZO] ${symbol} ya tiene posición abierta — Anti-duplicado [${signalMode}]`);
         return false;
       }


      // v10.13 FIX: Contar exposición por sector SEPARANDO modos
      // Un trade solo ocupa un sector en su modo (LIVE o PAPER).
      // Usamos max(liveCount, paperCount) para no sumar ambos modos.
      const liveSymbols = liveTrades.map(t => {
        try { return JSON.parse(t).symbol; } catch (_) { return null; }
      }).filter(Boolean);
      const paperSymbols = paperTrades.map(t => {
        try { return JSON.parse(t).symbol; } catch (_) { return null; }
      }).filter(Boolean);

      const resolveSector = (idx, results) => {
        const [err, sector] = results[idx];
        return err ? SECTOR_DEFAULT : (sector || SECTOR_DEFAULT);
      };

      // Pipeline para obtener sectores de TODOS los open trades
      const allSymbolsForSector = [...new Set([...liveSymbols, ...paperSymbols])];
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
      const paperSectorCount = new Map();
      for (const sym of paperSymbols) {
        const sec = symbolSectorMap.get(sym) || SECTOR_DEFAULT;
        paperSectorCount.set(sec, (paperSectorCount.get(sec) || 0) + 1);
      }

      // [LEY 1] Usar el MÁXIMO por sector (el modo más expuesto), NUNCA la suma
      const sectorCount = new Map();
      for (const [sec, count] of liveSectorCount) {
        const paperC = paperSectorCount.get(sec) || 0;
        // [LEY 1] Math.max(count, paperC) — previene data bleed sectorial
      sectorCount.set(sec, Math.max(count, paperC));
      }
      for (const [sec, count] of paperSectorCount) {
        if (!sectorCount.has(sec)) {
          sectorCount.set(sec, count);
        }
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
      // Use allOpenTrades (combined live+paper) for the tsunami check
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
      
      // Use allOpenTrades (combined live+paper) for peer correlation check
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

      // v10.13: Health check - verify sectors are seeded in Redis
      const sectorKeys = await this.redis.keys('sector:*');
      if (sectorKeys.length < 10) {
        log('⚠️ SECTORES INCOMPLETOS: Solo ' + sectorKeys.length + ' sectores en Redis. Ejecutar: node scripts/omni-v7-redis-init.js');
      } else {
        log('✅ Sectores OK: ' + sectorKeys.length + ' mapeados');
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

    // ━━ OMNI-VOLATILITY v7.0: DOBLE BARRERA DE ÉLITE ━━
    // Barrera 1: Volatilidad — Solo Top 50% ATR
    const passesVolatility = await this.volatilityBarrier(symbol);
    if (!passesVolatility) {
      // ━━ ATR rejection cooldown: silence this symbol for 5 minutes ━━
      try {
        await this.redis.set(`${ATR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', ATR_COOLDOWN_SECONDS);
      } catch (_) { /* non-blocking */ }

      const rejected = {
        symbol,
        confirmed: false,
        rejectionReason: 'ATR_FUERA_TOP50',
        confidenceScore: 0,
        timestamp: Date.now(),
        processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      // ━━ Métrica: Contar rechazos por barrera ATR ━━
      await this.redis.incr('metrics:barrier_atr_rejected');
      log(`🚫 RECHAZADO [VOLATILIDAD]: ${symbol} — ATR insuficiente`);
      return rejected;
    }

    // ━━ [v10.16 STRATEGY TUNE-UP] MACRO TREND GATE ━━
    // Blocks long (buy) signals when BTC macro trend is bearish.
    // SHORT_BIAS is now a directional filter, not just a quota.
    const signalDirection = signalData.direction || signalData.side || 'buy';
    if (signalDirection === 'buy' || signalDirection === 'LONG') {
      const macroGate = await this.macroTrendGate(signalDirection, symbol);
      if (!macroGate.allowed) {
        const rejected = {
          symbol,
          confirmed: false,
          rejectionReason: macroGate.reason,
          confidenceScore: 0,
          timestamp: Date.now(),
          processingTimeMs: Date.now() - startTime
        };
        await this.publish(CHANNELS.OUTPUT, rejected);
        await this.logAnalysis(rejected);
        await this.redis.incr('metrics:macro_trend_long_blocked');
        log(`🚫 RECHAZADO [MACRO-TREND]: ${symbol} — ${macroGate.reason} (BTC: ${macroGate.btcRegime})`);
        return rejected;
      }
    }

    // ━━ [v10.16 STRATEGY TUNE-UP] CHOPPINESS DETECTION BARRIER ━━
    // Rejects signals in sideways/choppy markets where ATR is sufficient
    // but there's no clear directional move — classic whipsaw trap.
    const chopResult = await this.choppinessBarrier(symbol);
    if (chopResult.isChoppy) {
      const rejected = {
        symbol,
        confirmed: false,
        rejectionReason: 'CHOPPY_MARKET_DETECTED',
        confidenceScore: 0,
        timestamp: Date.now(),
        processingTimeMs: Date.now() - startTime,
        choppinessData: { directionalRatio: chopResult.directionalRatio, atrPct: chopResult.atrPct }
      };
      try {
        await this.redis.set(`${ATR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', 180); // [v10.16] 3 min cooldown for choppy
      } catch (_) { /* non-blocking */ }
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      await this.redis.incr('metrics:choppiness_rejected');
      log(`🚫 RECHAZADO [CHOPPINESS]: ${symbol} — Mercado lateral | dirRatio: ${chopResult.directionalRatio?.toFixed(3)}`);
      return rejected;
    }

    // Barrera 2: Anti-Correlación — Máx 2 del mismo sector + Tsunami Kill-Switch
    const passesCorrelation = await this.antiCorrelationBarrier(symbol, signalData);
    if (!passesCorrelation) {
      // Determine rejection reason: sector limit vs correlation tsunami
      const rejectionReason = this.lastRejectionReason || 'LIMITE_SECTOR_ALCANZADO';
      // Clear for next call
      this.lastRejectionReason = null;

      // ━━ Sector rejection cooldown: silence this symbol for 5 minutes ━━
      try {
        await this.redis.set(`${SECTOR_COOLDOWN_PREFIX}${symbol}`, Date.now().toString(), 'EX', SECTOR_COOLDOWN_SECONDS);
        log(`💤 [COOLDOWN] ${symbol} silenced for ${SECTOR_COOLDOWN_SECONDS}s — ${rejectionReason}`);
      } catch (_) { /* non-blocking */ }

      const rejected = {
        tradeId: tradeId || `trade-${Date.now()}`,
        symbol,
        confirmed: false,
        rejectionReason,
        confidenceScore: 0,
        timestamp: Date.now(),
        processingTimeMs: Date.now() - startTime
      };
      await this.publish(CHANNELS.OUTPUT, rejected);
      await this.logAnalysis(rejected);
      // ━━ Métrica: Contar rechazos por barrera de sector/correlación ━━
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
    const confidenceScore = this.calculateConfidence(hotScore, regime, correlations);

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

    const analysisApproved = confidenceScore >= this.options.minConfidence && 
                         regime !== REGIMES.VOLATILE;

     // [v10.16 FIX] Include direction from Scout signal for RiskManager/Executor
      // If not provided, infer from hotScore + SHORT_BIAS + regime
      let resultDirection = signalData.direction || signalData.side || null;
      if (!resultDirection) {
        // Infer direction if missing (fallback)
        const SHORT_BIAS = parseFloat(process.env.SHORT_BIAS) || 0.70;
        if (signalData.btcTrend === 'BEARISH') {
          resultDirection = 'sell';
        } else if (signalData.btcTrend === 'BULLISH') {
          // [LEY 5][PRIORITY 5] Allow SHORT on overbought BULLISH if high confidence
          if (allowShortInBull && hotScore > 85) {
            resultDirection = 'sell';
          } else {
            resultDirection = hotScore > 55 ? 'buy' : 'sell';
          }
        } else {
          // NEUTRAL
          resultDirection = hotScore > (50 + SHORT_BIAS * 30) ? 'buy' : 'sell';
        }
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
         regimeStrength: this.getRegimeStrength(symbol),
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

  getRegimeStrength(symbol) {
    return parseFloat((Math.random() * 0.3 + 0.7).toFixed(2));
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

      return {
        bitcoinDominance: dominance ? parseFloat(dominance) : 52.5,
        fearGreedIndex: fearGreed ? parseFloat(fearGreed) : 50,
        sentiment: this.getSentimentFromFearGreed(parseFloat(fearGreed) || 50),
        timestamp: Date.now()
      };
    } catch {
      return {
        bitcoinDominance: 52.5,
        fearGreedIndex: 50,
        sentiment: 'neutral',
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

  calculateConfidence(hotScore, regime, correlations) {
    if (!hotScore) return 0.5;

    let confidence = hotScore / 100;

    const regimeWeight = ANALYZER_CONFIG.regimeWeights[regime] || 1.0;
    confidence *= regimeWeight;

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
      if (this.publisher?.status === 'ready') {
        await this.publish('SYSTEM_HEARTBEAT', {
          agent: 'analyst',
          state: this.currentRegime,
          timestamp: Date.now(),
          status: 'Analizando señales'
        });
      }
    }, 10000);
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