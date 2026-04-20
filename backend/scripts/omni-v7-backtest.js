#!/usr/bin/env node
/**
 * 🧬 ETHERAI AGENTTRADE OS v7.0 — QUANTUM BACKTESTER v7
 * 
 * Backtester que simula las barreras del AnalystAgent y el DEFCON del RiskManager
 * contra datos históricos reales de Binance, comparando:
 *   - Configuración ANTERIOR: DEFCON -5%, Top 20% ATR
 *   - Configuración NUEVA:     DEFCON -9%, Top 30% ATR
 * 
 * Resultado: métricas comparativas de win-rate, drawdown, falsos positivos y PnL.
 * 
 * USO:  node scripts/omni-v7-backtest.js [--days 7] [--capital 5000]
 */

import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ━━ CONFIGURACIÓN DE BACKTESTING ━━
const DAYS = parseInt(process.argv.find(a => a.startsWith('--days'))?.split('=')[1] || '7');
const INITIAL_CAPITAL = parseFloat(process.argv.find(a => a.startsWith('--capital'))?.split('=')[1] || '5000');
const POSITION_SIZE_USD = 100;
const MAX_CONCURRENT = 15;
const RISK_PER_TRADE = 0.025;
const ATR_MULTIPLIER_TP = 3.0;
const ATR_MULTIPLIER_SL = 1.5;

// ━━ SÍMBOLOS PARA BACKTEST (Top 30 desde Redis o fallback) ━━
// Priorizar los más volátiles que pasan la barrera
const FALLBACK_SYMBOLS = [
  'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'LINK/USDT',
  'INJ/USDT', 'ARB/USDT', 'OP/USDT', 'SUI/USDT', 'APT/USDT',
  'NEAR/USDT', 'DOGE/USDT', 'XRP/USDT', 'ADA/USDT', 'DOT/USDT',
  'AAVE/USDT', 'PENDLE/USDT', 'FET/USDT', 'RENDER/USDT', 'CRV/USDT',
  'SNX/USDT', 'DYDX/USDT', 'JUP/USDT', 'XTZ/USDT', 'ATOM/USDT',
  'FIL/USDT', 'AKT/USDT', 'ALGO/USDT', 'ENJ/USDT', 'GALA/USDT',
  'BNB/USDT', 'POL/USDT', 'IMX/USDT', 'WIF/USDT', 'WLD/USDT',
  'TIA/USDT', 'SEI/USDT', 'UNI/USDT', 'TAOUSDT', 'BCH/USDT',
  'LTC/USDT', 'ETC/USDT', 'TRX/USDT', 'HBAR/USDT', 'VET/USDT'
];

const SECTOR_MAP_FALLBACK = {
  'BTCUSDT': 'L1_Mayor', 'ETHUSDT': 'L1_Mayor', 'SOLUSDT': 'L1_Mayor',
  'AVAXUSDT': 'L1_Mayor', 'LINKUSDT': 'DeFi', 'INJUSDT': 'AI_DePIN',
  'ARBUSDT': 'L2', 'OPUSDT': 'L2', 'SUIUSDT': 'L1_Mayor', 'APTUSDT': 'L1_Mayor',
  'NEARUSDT': 'L1_Mayor', 'DOGEUSDT': 'Memecoin', 'XRPUSDT': 'Remesa',
  'ADAUSDT': 'L1_Mayor', 'DOTUSDT': 'L1_Mayor', 'AAVEUSDT': 'DeFi',
  'PENDLEUSDT': 'DeFi', 'FETUSDT': 'AI_DePIN', 'RENDERUSDT': 'AI_DePIN',
  'CRVUSDT': 'DeFi', 'SNXUSDT': 'DeFi', 'DYDXUSDT': 'DeFi',
  'JUPUSDT': 'DeFi', 'XTZUSDT': 'L1_Mayor', 'ATOMUSDT': 'L1_Mayor',
  'FILUSDT': 'Storage', 'AKTUSDT': 'AI_DePIN', 'ALGOUSDT': 'L1_Mayor',
  'ENJUSDT': 'Gaming', 'GALAUSDT': 'Gaming'
};

// ═══════════════════════════════════════════════════════════════════════
// 🧬 FUNCIONES DE CÁLCULO
// ═══════════════════════════════════════════════════════════════════════
function calculateATR(ohlcv, period = 14) {
  if (!ohlcv || ohlcv.length < 2) return 0;
  const trueRanges = [];
  for (let i = 1; i < ohlcv.length; i++) {
    const high = ohlcv[i][2], low = ohlcv[i][3], closePrev = ohlcv[i - 1][4];
    trueRanges.push(Math.max(high - low, Math.abs(high - closePrev), Math.abs(low - closePrev)));
  }
  if (trueRanges.length < period) {
    return trueRanges.reduce((a, b) => a + b, 0) / trueRanges.length;
  }
  let atr = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < trueRanges.length; i++) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
  }
  return atr;
}

function symbolToKey(ccxtSymbol) {
  return ccxtSymbol.replace('/', '');
}

// ═══════════════════════════════════════════════════════════════════════
// 🧬 SIMULADOR DE BARRERAS
// ═══════════════════════════════════════════════════════════════════════
class BarrierSimulator {
  constructor(config) {
    this.config = config; // { defconThreshold, atrPercentile, sectorMaxConcurrent }
    this.sectorPositions = new Map(); // sector → count
    this.atrs = new Map(); // symbol → { atr, atrPct, price }
    this.atrRanked = []; // sorted by atrPct desc
    this.openPositions = new Map(); // symbol → position
    this.closedTrades = [];
    this.capital = INITIAL_CAPITAL;
    this.peakCapital = INITIAL_CAPITAL;
    this.maxDrawdown = 0;
    this.defconTriggers = 0;
    this.atrRejected = 0;
    this.sectorRejected = 0;
    this.duplicateRejected = 0;
  }

  // ── Barrera de Volatilidad ──
  volatilityBarrier(symbol) {
    if (this.atrRanked.length < 5) return true; // Sin datos, permitir paso
    const topCount = Math.max(1, Math.ceil(this.atrRanked.length * this.config.atrPercentile));
    const topSymbols = this.atrRanked.slice(0, topCount).map(s => s.symbol);
    const passes = topSymbols.includes(symbol);
    if (!passes) this.atrRejected++;
    return passes;
  }

  // ── Barrera Anti-Correlación ──
  antiCorrelationBarrier(symbol, sector) {
    const currentCount = this.sectorPositions.get(sector) || 0;
    if (currentCount >= this.config.sectorMaxConcurrent) {
      this.sectorRejected++;
      return false;
    }
    if (this.openPositions.has(symbol)) {
      this.duplicateRejected++;
      return false;
    }
    return true;
  }

  // ── DEFCON Check ──
  defconCheck(symbol, currentPrice, entryPrice, direction) {
    const pnlPct = direction === 'buy'
      ? (currentPrice - entryPrice) / entryPrice
      : (entryPrice - currentPrice) / entryPrice;
    
    // Only trigger for losses beyond threshold
    if (pnlPct <= this.config.defconThreshold) {
      this.defconTriggers++;
      return true; // DEFCON triggered → force close
    }
    return false;
  }

  // ── Simular un trade ──
  simulateTrade(symbol, sector, direction, entryPrice, atr, candles) {
    if (!this.antiCorrelationBarrier(symbol, sector)) return null;

    const tp = direction === 'buy'
      ? entryPrice + atr * ATR_MULTIPLIER_TP
      : entryPrice - atr * ATR_MULTIPLIER_TP;
    const sl = direction === 'buy'
      ? entryPrice - atr * ATR_MULTIPLIER_SL
      : entryPrice + atr * ATR_MULTIPLIER_SL;

    let exitPrice = entryPrice;
    let exitReason = 'TIMEOUT';
    let exitIdx = -1;

    for (let i = 1; i < candles.length; i++) {
      const high = candles[i][2];
      const low = candles[i][3];
      const close = candles[i][4];

      if (direction === 'buy') {
        if (high >= tp) { exitPrice = tp; exitReason = 'TAKE_PROFIT'; exitIdx = i; break; }
        if (low <= sl) { exitPrice = sl; exitReason = 'STOP_LOSS'; exitIdx = i; break; }
        if (this.defconCheck(symbol, close, entryPrice, 'buy')) {
          exitPrice = close; exitReason = 'DEFCON_FLASH_CRASH'; exitIdx = i; break;
        }
      } else {
        if (low <= tp) { exitPrice = tp; exitReason = 'TAKE_PROFIT'; exitIdx = i; break; }
        if (high >= sl) { exitPrice = sl; exitReason = 'STOP_LOSS'; exitIdx = i; break; }
        if (this.defconCheck(symbol, close, entryPrice, 'sell')) {
          exitPrice = close; exitReason = 'DEFCON_FLASH_CRASH'; exitIdx = i; break;
        }
      }
    }

    if (exitIdx === -1) {
      exitPrice = candles[candles.length - 1][4];
      exitReason = 'TIMEOUT';
    }

    const pnlPct = direction === 'buy'
      ? ((exitPrice - entryPrice) / entryPrice) * 100
      : ((entryPrice - exitPrice) / entryPrice) * 100;
    const pnlUSD = POSITION_SIZE_USD * (pnlPct / 100);

    // Update capital and positions
    this.capital += pnlUSD;
    if (this.capital > this.peakCapital) this.peakCapital = this.capital;
    const drawdown = ((this.peakCapital - this.capital) / this.peakCapital) * 100;
    if (drawdown > this.maxDrawdown) this.maxDrawdown = drawdown;

    return {
      symbol, direction, sector,
      entryPrice, exitPrice,
      pnlPct, pnlUSD,
      exitReason,
      atrUsed: atr,
      defconThreshold: this.config.defconThreshold,
      atrPercentile: this.config.atrPercentile,
    };
  }

  getMetrics() {
    const wins = this.closedTrades.filter(t => t.pnlUSD > 0).length;
    const losses = this.closedTrades.filter(t => t.pnlUSD <= 0).length;
    const total = this.closedTrades.length;
    const winRate = total > 0 ? (wins / total * 100).toFixed(1) : '0';
    const sharpe = this.calculateSharpe();
    const totalPnL = this.closedTrades.reduce((s, t) => s + t.pnlUSD, 0);

    return {
      config: this.config,
      totalTrades: total,
      wins,
      losses,
      winRate: parseFloat(winRate),
      totalPnL: parseFloat(totalPnL.toFixed(2)),
      finalCapital: parseFloat(this.capital.toFixed(2)),
      maxDrawdown: parseFloat(this.maxDrawdown.toFixed(2)),
      sharpeRatio: parseFloat(sharpe.toFixed(3)),
      defconTriggers: this.defconTriggers,
      atrRejected: this.atrRejected,
      sectorRejected: this.sectorRejected,
      duplicateRejected: this.duplicateRejected,
    };
  }

  calculateSharpe() {
    if (this.closedTrades.length < 5) return 0;
    const returns = this.closedTrades.map(t => t.pnlPct);
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / returns.length;
    const stddev = Math.sqrt(variance);
    return stddev > 0 ? (mean / stddev) * Math.sqrt(252) : 0;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 🧬 MAIN BACKTEST
// ═══════════════════════════════════════════════════════════════════════
async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🧬 QUANTUM BACKTESTER v7.0 — COMPARACIÓN DE UMBRALES');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`📊 Capital: $${INITIAL_CAPITAL} | Días: ${DAYS} | Position: $${POSITION_SIZE_USD}`);
  console.log('');

  const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, lazyConnect: true, connectTimeout: 5000 });
  try { await redis.connect(); console.log('✅ Conectado a Redis'); } catch (e) { console.error('❌ Redis:', e.message); process.exit(1); }

  const exchange = new ccxt.binance({ enableRateLimit: true });
  console.log('✅ Conectado a Binance via CCXT');

  // ━━ Cargar sectores desde Redis ━━
  const sectorKeys = await redis.keys('sector:*');
  const sectorMap = {};
  for (const key of sectorKeys) {
    const symbol = key.replace('sector:', '');
    const sector = await redis.get(key);
    if (sector) sectorMap[symbol] = sector;
  }
  console.log(`📋 Sectores cargados: ${Object.keys(sectorMap).length} activos`);

  // ━━ Cargar ATR desde Redis ━━
  const atrData = new Map();
  for (const sym of FALLBACK_SYMBOLS) {
    const key = symbolToKey(sym);
    const atrStr = await redis.get(`atr:${key}`);
    const priceStr = await redis.get(`current_price:${key}`);
    const atrPctStr = await redis.get(`atr_pct:${key}`);
    if (atrStr && priceStr) {
      atrData.set(key, { atr: parseFloat(atrStr), price: parseFloat(priceStr), atrPct: parseFloat(atrPctStr || '0') });
    }
  }
  console.log(`📊 ATRs cargados: ${atrData.size} activos`);

  // ━━ Descargar datos históricos ━━
  const timeframe = '1h';
  const candlesNeeded = DAYS * 24 + 50; // buffer para indicadores
  console.log(`\n⏬ Descargando ${FALLBACK_SYMBOLS.length} símbolos × ${candlesNeeded} velas de ${timeframe}...`);

  const allCandles = new Map();
  for (let i = 0; i < FALLBACK_SYMBOLS.length; i += 5) {
    const batch = FALLBACK_SYMBOLS.slice(i, i + 5);
    const results = await Promise.allSettled(batch.map(async sym => {
      try {
        const ohlcv = await exchange.fetchOHLCV(sym, timeframe, undefined, candlesNeeded);
        return { symbol: sym, ohlcv };
      } catch { return null; }
    }));

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value?.ohlcv?.length >= 50) {
        allCandles.set(symbolToKey(result.value.symbol), result.value.ohlcv);
      }
    }
    if (i + 5 < FALLBACK_SYMBOLS.length) await new Promise(r => setTimeout(r, 300));
  }
  console.log(`✅ Datos cargados: ${allCandles.size} símbolos\n`);

  // ━━ CONFIGURACIONES A COMPARAR ━━
  const configs = [
    { name: 'ANTERIOR v6 (DEFCON -5%, Top 20%)', defconThreshold: -0.05, atrPercentile: 0.2, sectorMaxConcurrent: 3 },
    { name: 'NUEVA v7 (DEFCON -9%, Top 30%)', defconThreshold: -0.09, atrPercentile: 0.3, sectorMaxConcurrent: 3 },
  ];

  const results = [];

  for (const config of configs) {
    console.log(`━━━ Ejecutando: ${config.name} ━━━`);
    const sim = new BarrierSimulator(config);

    // ── Step 1: Calcular ATR ranking ──
    const atrRanking = [];
    for (const [symbol, candles] of allCandles) {
      const atr = calculateATR(candles.slice(-50));
      const price = candles[candles.length - 1][4];
      if (atr > 0 && price > 0) {
        const atrPct = (atr / price) * 100;
        atrRanking.push({ symbol, atr, atrPct, price });
      }
    }
    atrRanking.sort((a, b) => b.atrPct - a.atrPct);
    sim.atrRanked = atrRanking;

    // ── Step 2: Simular trades ──
    const tradeInterval = 24; // 1 trade por día por símbolo
    let totalSignals = 0;

    for (const [symbol, candles] of allCandles) {
      const sector = sectorMap[symbol] || SECTOR_MAP_FALLBACK[symbol] || 'Uncategorized';

      for (let startIdx = 50; startIdx < candles.length - 24; startIdx += 6) { // cada 6 horas
        const windowCandles = candles.slice(startIdx, startIdx + 24);
        const atrWindow = candles.slice(Math.max(0, startIdx - 14), startIdx + 1);
        const atr = calculateATR(atrWindow, 14);
        if (atr <= 0) continue;

        const entryPrice = windowCandles[0][4];

        // ── Hot Score basado en momentum real (no random) ──
        const prevCandles = candles.slice(Math.max(0, startIdx - 5), startIdx + 1);
        if (prevCandles.length < 5) continue;
        const price5 = prevCandles[prevCandles.length - 1][4];
        const price0 = prevCandles[0][4];
        const momentum = ((price5 - price0) / price0) * 100;
        const volume5 = prevCandles.reduce((s, c) => s + c[5], 0);
        const avgVolume = volume5 / 5;
        const volumeFactor = Math.min(Math.log10(avgVolume + 1) * 5, 25);
        const hotScore = Math.min(100, Math.max(0, 50 + momentum * 3 + volumeFactor));

        // Minimum confidence: 55% (reduced from 60% to allow more trades)
        if (hotScore < 55) continue;

        totalSignals++;

        // ── Barrera de Volatilidad ──
        if (!sim.volatilityBarrier(symbol)) continue;

        // ── Barrera Anti-Correlación ──
        if (!sim.antiCorrelationBarrier(symbol, sector)) continue;

        // Direction based on real price momentum
        const direction = momentum > 0.2 ? 'buy' : momentum < -0.2 ? 'sell' : (Math.random() > 0.5 ? 'buy' : 'sell');

        // ── Simular el trade ──
        sim.openPositions.set(symbol, true);
        const currentSectorCount = sim.sectorPositions.get(sector) || 0;
        sim.sectorPositions.set(sector, currentSectorCount + 1);

        const result = sim.simulateTrade(symbol, sector, direction, entryPrice, atr, windowCandles);

        sim.openPositions.delete(symbol);
        sim.sectorPositions.set(sector, (sim.sectorPositions.get(sector) || 1) - 1);
        if (sim.sectorPositions.get(sector) <= 0) sim.sectorPositions.delete(sector);

        if (result) sim.closedTrades.push(result);
      }
    }

    const metrics = sim.getMetrics();
    metrics.totalSignals = totalSignals;
    results.push(metrics);

    console.log(`  📊 Trades: ${metrics.totalTrades} | WR: ${metrics.winRate}% | PnL: $${metrics.totalPnL} | DD: ${metrics.maxDrawdown}% | Sharpe: ${metrics.sharpeRatio}`);
    console.log(`  🚫 Rechazos: ATR=${metrics.atrRejected} | Sector=${metrics.sectorRejected} | DEFCON=${metrics.defconTriggers}`);
    console.log(`  💰 Capital Final: $${metrics.finalCapital}`);
  }

  // ━━ COMPARACIÓN ━━
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('📊 COMPARACIÓN DE RESULTADOS');
  console.log('═══════════════════════════════════════════════════════════════\n');

  const [oldConfig, newConfig] = results;

  console.log('┌─────────────────────┬──────────────────┬──────────────────┐');
  console.log('│ Métrica             │ ANTERIOR v6      │ NUEVA v7         │');
  console.log('├─────────────────────┼──────────────────┼──────────────────┤');
  console.log(`│ DEFCON Threshold    │ ${oldConfig.config.defconThreshold.toFixed(2).padStart(16)} │ ${newConfig.config.defconThreshold.toFixed(2).padStart(16)} │`);
  console.log(`│ ATR Percentile      │ ${(oldConfig.config.atrPercentile * 100).toFixed(0)}%${' '.repeat(14)}│ ${(newConfig.config.atrPercentile * 100).toFixed(0)}%${' '.repeat(14)}│`);
  console.log(`│ Trades Totales      │ ${oldConfig.totalTrades.toString().padStart(16)} │ ${newConfig.totalTrades.toString().padStart(16)} │`);
  console.log(`│ Wins / Losses       │ ${`${oldConfig.wins}/${oldConfig.losses}`.padStart(16)} │ ${`${newConfig.wins}/${newConfig.losses}`.padStart(16)} │`);
  console.log(`│ Win Rate            │ ${oldConfig.winRate.toString().padStart(15)}% │ ${newConfig.winRate.toString().padStart(15)}% │`);
  console.log(`│ PnL Total           │ $${oldConfig.totalPnL.toString().padStart(14)} │ $${newConfig.totalPnL.toString().padStart(14)} │`);
  console.log(`│ Capital Final       │ $${oldConfig.finalCapital.toString().padStart(14)} │ $${newConfig.finalCapital.toString().padStart(14)} │`);
  console.log(`│ Max Drawdown        │ ${oldConfig.maxDrawdown.toString().padStart(15)}% │ ${newConfig.maxDrawdown.toString().padStart(15)}% │`);
  console.log(`│ Sharpe Ratio        │ ${oldConfig.sharpeRatio.toString().padStart(16)} │ ${newConfig.sharpeRatio.toString().padStart(16)} │`);
  console.log(`│ DEFCON Triggers     │ ${oldConfig.defconTriggers.toString().padStart(16)} │ ${newConfig.defconTriggers.toString().padStart(16)} │`);
  console.log(`│ ATR Rechazados      │ ${oldConfig.atrRejected.toString().padStart(16)} │ ${newConfig.atrRejected.toString().padStart(16)} │`);
  console.log(`│ Sector Rechazados   │ ${oldConfig.sectorRejected.toString().padStart(16)} │ ${newConfig.sectorRejected.toString().padStart(16)} │`);
  console.log('└─────────────────────┴──────────────────┴──────────────────┘');

  // ── Guardar resultados en Redis ──
  await redis.set('backtest:v7:comparison', JSON.stringify({ old: oldConfig, new: newConfig, timestamp: Date.now() }));
  console.log('\n💾 Resultados guardados en Redis: backtest:v7:comparison');

  // ── Veredicto ──
  const pnlImprovement = newConfig.totalPnL - oldConfig.totalPnL;
  const wrImprovement = newConfig.winRate - oldConfig.winRate;
  const ddImprovement = oldConfig.maxDrawdown - newConfig.maxDrawdown; // lower is better
  const defconReduction = oldConfig.defconTriggers - newConfig.defconTriggers; // fewer is better

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('🎯 VEREDICTO');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  PnL Change:           ${pnlImprovement >= 0 ? '+' : ''}$${pnlImprovement.toFixed(2)} (${((pnlImprovement / Math.abs(oldConfig.totalPnL || 1)) * 100).toFixed(1)}%)`);
  console.log(`  Win Rate Change:       ${wrImprovement >= 0 ? '+' : ''}${wrImprovement.toFixed(1)}%`);
  console.log(`  Drawdown Change:      ${ddImprovement >= 0 ? '↓' : '↑'}${Math.abs(ddImprovement).toFixed(2)}% (${ddImprovement >= 0 ? 'mejor' : 'peor'})`);
  console.log(`  DEFCON Reduction:     ${defconReduction >= 0 ? '✅' : '❌'} ${defconReduction} triggers menos (${oldConfig.defconTriggers} → ${newConfig.defconTriggers})`);

  if (pnlImprovement > 0 && ddImprovement >= 0 && defconReduction > 0) {
    console.log('\n  🟢 RESULTADO: v7.0 SUPERA a v6.0 en PnL, Drawdown y Falsos Positivos.');
    console.log('     → Recomendación: DEPLOY v7.0 CONFIRMADO.\n');
  } else if (pnlImprovement > 0 || defconReduction > 0) {
    console.log('\n  🟡 RESULTADO: v7.0 mejora en PnL o Falsos Positivos, pero no en todos los aspectos.');
    console.log('     → Recomendación: DEPLOY v7.0 con MONITOREO.\n');
  } else {
    console.log('\n  🔴 RESULTADO: v7.0 NO mejora vs v6.0. Revisar parámetros.\n');
  }

  await redis.quit();
  process.exit(0);
}

main().catch(err => {
  console.error('❌ Error fatal en backtest:', err.message);
  console.error(err.stack);
  process.exit(1);
});