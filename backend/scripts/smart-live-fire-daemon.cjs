#!/usr/bin/env node
const Redis = require('ioredis');
require('dotenv').config({ path: __dirname + '/../.env.local' });
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');

const LEVERAGE = 3;
let MIN_NOTIONAL_USD = parseInt(process.env.LIVEFIRE_NOTIONAL_USD) || 16;
const MIN_QTY = 0.001;
const BANNED = new Set(['ZECUSDT','PIXELUSDT','NEOUSDT','IOTAUSDT','CRVUSDT','AXSUSDT']);

const CHECK_INTERVAL_MS = parseInt(process.env.LIVEFIRE_INTERVAL_MS) || 600000;
const MAX_TRADES_HARD = parseInt(process.env.LIVEFIRE_MAX_TRADES) || 4;
const ATR_ESTIMATE_TTL = 300;

const DEFAULT_TUNING = {
  minHotscore: 35,
  slMult: 1.5,
  tpMult: 2.5,
  cooldownMs: 120000,
  evalInterval: 3,
};

const TRAILING_CHECK_MS = 60000;
const TRAILING_ACTIVATE_ATR = 1.5;
const PROFIT_LOCK_SL_BUFFER_ATR = 0.3;     // PnL > 1.5%
const TRAIL_TIER1_BUFFER_ATR = 0.8;        // PnL > 2.0%
const TRAIL_TIER2_BUFFER_ATR = 0.4;        // PnL > 3.5%
const TRAIL_TIER3_BUFFER_ATR = 0.15;       // PnL > 5.0%
const TRAIL_TIER4_PARABOLIC_ATR = 0.05;    // PnL > 8.0%
const TIME_DECAY_MIN = 30;                 // Red de seguridad de edad
const PEAK_DECAY_MIN = 8;                  // Estrangular si no hay nuevo pico en 8 min
const MIN_24H_VOLUME = 500000;

const ATR_ESTIMATES = [
  { pat: /^BTC|^ETH/, pct: 0.015 },
  { pat: /^SOL|^BNB|^XRP|^ADA|^DOGE|^AVAX|^LINK|^DOT/, pct: 0.025 },
  { pat: /^SUI|^APT|^ARB|^OP|^INJ|^NEAR|^ATOM|^TIA|^SEI/, pct: 0.035 },
  { pat: /.*/, pct: 0.04 },
];

let isShuttingDown = false;
process.on('SIGINT', () => { isShuttingDown = true; });
process.on('SIGTERM', () => { isShuttingDown = true; });

function getPrecision(p) {
  if (p < 0.0001) return 10;
  if (p < 0.01) return 8;
  if (p < 1) return 6;
  if (p < 100) return 4;
  return 2;
}

function log(msg) {
  console.log(`[${new Date().toISOString()}] [LIVEFIRE] ${msg}`);
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getLastFireTime(redis) {
  const ts = await redis.get('livefire:last_fire_ts');
  return ts ? parseInt(ts) : 0;
}

async function setLastFireTime(redis) {
  await redis.set('livefire:last_fire_ts', String(Date.now()));
}

async function getFireCount(redis) {
  const count = await redis.get('livefire:counter');
  return count ? parseInt(count) : 0;
}

async function incrementFireCount(redis) {
  await redis.incr('livefire:counter');
}

async function recordTradeOutcome(redisCmd, tradeId, symbol, direction, entry, exit, pnl, reason) {
  const outcome = {
    tradeId, symbol, direction,
    entry: parseFloat(entry), exit: parseFloat(exit),
    pnl: parseFloat(pnl), reason,
    firedAt: Date.now(),
    resolvedAt: Date.now(),
  };
  await redisCmd.lpush('livefire:history', JSON.stringify(outcome));
  await redisCmd.ltrim('livefire:history', 0, 499);

  const reward = pnl > 0 ? (reason === 'TP_HIT' ? 2.0 : 1.5) : -1.5;
  const qKey = `selflearning:q_table`;
  const qField = `livefire:${symbol}:${direction}`;
  const currentQ = parseFloat(await redisCmd.hget(qKey, qField)) || 0;
  const newQ = currentQ + (reward - currentQ) * 0.3;
  await redisCmd.hset(qKey, qField, newQ.toFixed(4));

  const totalFires = await redisCmd.get('livefire:counter') || '0';
  const wins = pnl > 0 ? 1 : 0;
  await redisCmd.hincrby('livefire:stats', 'totalResolved', 1);
  await redisCmd.hincrby('livefire:stats', pnl > 0 ? 'wins' : 'losses', 1);
  await redisCmd.hincrbyfloat('livefire:stats', 'totalPnl', pnl);
  await redisCmd.hset('livefire:stats', 'lastResolved', new Date().toISOString());
  await redisCmd.hset('livefire:stats', 'lastSymbol', symbol);
  await redisCmd.hset('livefire:stats', 'lastPnl', pnl.toFixed(2));
  await redisCmd.hset('livefire:stats', 'lastReason', reason);

  log(`🧠 Q-Table updated: ${qField} = ${currentQ.toFixed(4)} → ${newQ.toFixed(4)} (reward: ${reward >= 0 ? '+' : ''}${reward.toFixed(1)}, reason: ${reason})`);
  log(`📊 Stats: totalFires=${totalFires} | pnl=$${pnl.toFixed(2)} | reason=${reason}`);
}

async function getTuningParams(redisCmd) {
  const h = await redisCmd.hgetall('livefire:tuning:params');
  return {
    minHotscore: parseFloat(h.minHotscore) || DEFAULT_TUNING.minHotscore,
    slMult: parseFloat(h.slMult) || DEFAULT_TUNING.slMult,
    tpMult: parseFloat(h.tpMult) || DEFAULT_TUNING.tpMult,
    cooldownMs: parseInt(h.cooldownMs) || DEFAULT_TUNING.cooldownMs,
    evalInterval: parseInt(h.evalInterval) || DEFAULT_TUNING.evalInterval,
    lastEvalTradeCount: parseInt(h.lastEvalTradeCount) || 0,
    lastEvalAt: parseInt(h.lastEvalAt) || 0,
  };
}

async function saveTuningParam(redisCmd, key, value) {
  await redisCmd.hset('livefire:tuning:params', key, String(value));
}

async function evaluateTuning(redisCmd) {
  try {
    const params = await getTuningParams(redisCmd);
    const totalResolved = parseInt(await redisCmd.hget('livefire:stats', 'totalResolved')) || 0;
    const lastEvalCount = params.lastEvalTradeCount || 0;

    if (totalResolved - lastEvalCount < params.evalInterval) return;

    const history = await redisCmd.lrange('livefire:history', 0, (params.evalInterval * 2) - 1);
    let wins = 0, losses = 0, slHits = 0, tpHits = 0;
    let totalPnl = 0;

    for (const raw of history) {
      try {
        const h = JSON.parse(raw);
        totalPnl += h.pnl;
        if (h.pnl > 0) wins++;
        else losses++;
        if (h.reason === 'SL_HIT') slHits++;
        else if (h.reason === 'TP_HIT') tpHits++;
      } catch(_) {}
    }

    const total = wins + losses;
    if (total < params.evalInterval) return;

    const wr = wins / total;
    const sr = slHits / total;
    const tpr = tpHits / total;
    const avgPnl = totalPnl / total;
    const changes = [];

    if (wr < 0.40) {
      const newVal = Math.min(80, params.minHotscore + 5);
      if (newVal !== params.minHotscore) {
        await saveTuningParam(redisCmd, 'minHotscore', newVal);
        changes.push(`minHotscore ${params.minHotscore}→${newVal} (WR ${(wr*100).toFixed(0)}% < 40%)`);
        params.minHotscore = newVal;
      }
    } else if (wr > 0.70) {
      const newVal = Math.max(20, params.minHotscore - 2);
      if (newVal !== params.minHotscore) {
        await saveTuningParam(redisCmd, 'minHotscore', newVal);
        changes.push(`minHotscore ${params.minHotscore}→${newVal} (WR ${(wr*100).toFixed(0)}% > 70%)`);
        params.minHotscore = newVal;
      }
    }

    if (sr > 0.50) {
      const newVal = Math.min(3.0, params.slMult + 0.3);
      if (Math.abs(newVal - params.slMult) > 0.01) {
        await saveTuningParam(redisCmd, 'slMult', newVal.toFixed(1));
        changes.push(`slMult ${params.slMult.toFixed(1)}→${newVal.toFixed(1)} (SR ${(sr*100).toFixed(0)}% > 50%)`);
        params.slMult = newVal;
      }
    } else if (sr < 0.20 && params.slMult > 1.2) {
      const newVal = Math.max(1.0, params.slMult - 0.1);
      if (Math.abs(newVal - params.slMult) > 0.01) {
        await saveTuningParam(redisCmd, 'slMult', newVal.toFixed(1));
        changes.push(`slMult ${params.slMult.toFixed(1)}→${newVal.toFixed(1)} (SR ${(sr*100).toFixed(0)}% < 20%)`);
        params.slMult = newVal;
      }
    }

    if (tpr < 0.15) {
      const newVal = Math.min(5.0, params.tpMult + 0.3);
      if (Math.abs(newVal - params.tpMult) > 0.01) {
        await saveTuningParam(redisCmd, 'tpMult', newVal.toFixed(1));
        changes.push(`tpMult ${params.tpMult.toFixed(1)}→${newVal.toFixed(1)} (TPR ${(tpr*100).toFixed(0)}% < 15%)`);
        params.tpMult = newVal;
      }
    } else if (tpr > 0.40) {
      const newVal = Math.max(1.5, params.tpMult - 0.2);
      if (Math.abs(newVal - params.tpMult) > 0.01) {
        await saveTuningParam(redisCmd, 'tpMult', newVal.toFixed(1));
        changes.push(`tpMult ${params.tpMult.toFixed(1)}→${newVal.toFixed(1)} (TPR ${(tpr*100).toFixed(0)}% > 40%)`);
        params.tpMult = newVal;
      }
    }

    await saveTuningParam(redisCmd, 'lastEvalTradeCount', totalResolved);
    await saveTuningParam(redisCmd, 'lastEvalAt', Date.now());

    const snapshot = {
      evaluatedAt: Date.now(), totalResolved, windowTrades: total,
      metrics: { wr: parseFloat(wr.toFixed(3)), sr: parseFloat(sr.toFixed(3)), tpr: parseFloat(tpr.toFixed(3)), avgPnl: parseFloat(avgPnl.toFixed(2)) },
      params: { minHotscore: params.minHotscore, slMult: params.slMult, tpMult: params.tpMult, cooldownMs: params.cooldownMs },
      changes,
    };
    await redisCmd.lpush('livefire:tuning:history', JSON.stringify(snapshot));
    await redisCmd.ltrim('livefire:tuning:history', 0, 99);

    if (changes.length > 0) log(`⚙️ AUTO-TUNING: ${changes.join(' | ')}`);
    log(`📊 AUTO-TUNING: WR=${(wr*100).toFixed(0)}% SR=${(sr*100).toFixed(0)}% TPR=${(tpr*100).toFixed(0)}% avgPnl=$${avgPnl.toFixed(2)} | window=${total}`);
  } catch (e) {
    log(`⚠️ Auto-tuning error: ${e.message}`);
  }
}

async function checkSafetyGates(redisCmd, tuning) {
  const gates = { passed: true, reasons: [] };

  const killSwitch = await redisCmd.get('kill_switch');
  if (killSwitch && killSwitch !== '0' && killSwitch !== 'false') {
    gates.passed = false;
    gates.reasons.push(`KILL_SWITCH=${killSwitch}`);
  }

  const defcon = await redisCmd.get('defcon_level');
  if (defcon && parseInt(defcon) <= 2) {
    gates.passed = false;
    gates.reasons.push(`DEFCON=${defcon}`);
  }

  const macroRegime = await redisCmd.get('macro:regime:btc');
  if (!macroRegime) {
    gates.passed = false;
    gates.reasons.push('NO_MACRO_REGIME');
  }

  const openTrades = await redisCmd.smembers('executor:live:open_trades');
  if (openTrades.length >= MAX_TRADES_HARD) {
    gates.passed = false;
    gates.reasons.push(`MAX_TRADES=${openTrades.length}/${MAX_TRADES_HARD}`);
  }

  const maxConf = await redisCmd.get('max_concurrent_trades:live');
  if (maxConf) {
    const maxFromConfig = parseInt(maxConf);
    if (openTrades.length >= maxFromConfig) {
      gates.passed = false;
      gates.reasons.push(`MAX_CONF=${openTrades.length}/${maxFromConfig}`);
    }
  }

  const tsunami = await redisCmd.get('correlation:tsunami_active');
  if (tsunami === '1' || tsunami === 'true') {
    gates.passed = false;
    gates.reasons.push('CORRELATION_TSUNAMI');
  }

  const lastFire = await getLastFireTime(redisCmd);
  const cooldownMs = tuning.cooldownMs;
  if (lastFire > 0 && (Date.now() - lastFire) < cooldownMs) {
    const remaining = Math.round((cooldownMs - (Date.now() - lastFire)) / 1000);
    gates.passed = false;
    gates.reasons.push(`COOLDOWN=${remaining}s`);
  }

  gates.macroRegime = macroRegime;
  gates.openTradeCount = openTrades.length;
  gates.openTrades = openTrades;
  return gates;
}

async function checkCorrelationTsunamiEnhanced(redisCmd, gates) {
  try {
    const openTrades = gates.openTrades;
    if (!openTrades || openTrades.length < 3) return { passed: true };

    let totalCorr = 0, count = 0;
    for (const raw of openTrades) {
      let trade;
      try { trade = JSON.parse(raw); } catch(_) { continue; }
      const peersRaw = await redisCmd.get(`correlations:peers:${trade.symbol}`);
      if (!peersRaw) continue;
      let peers;
      try { peers = JSON.parse(peersRaw); } catch(_) { continue; }
      const btcPeer = peers.find(p => p.symbol === 'BTCUSDT');
      if (btcPeer) {
        totalCorr += Math.abs(btcPeer.correlation);
        count++;
      }
    }

    if (count < 1) return { passed: true };
    const meanCorr = totalCorr / count;

    if (meanCorr > 0.65) {
      log(`🌊 CORRELATION TSUNAMI ENHANCED: mean correlation ${meanCorr.toFixed(2)} > 0.65 (${count}/${openTrades.length} trades)`);
      return { passed: false, reason: `CORRELATION_TSUNAMI_ENHANCED: mean=${meanCorr.toFixed(2)}` };
    }
    if (meanCorr > 0.55) {
      log(`🌊 Tsunami-WATCH: mean correlation ${meanCorr.toFixed(2)} > 0.55`);
    }
    return { passed: true };
  } catch (e) {
    log(`⚠️ Tsunami check error: ${e.message}`);
    return { passed: true };
  }
}

async function checkFeeTrap(redisCmd, symbol, price, posUSD, target, direction, leverage) {
  try {
    const feeTaker = 0.00035;
    const feeRoundTrip = posUSD * leverage * feeTaker * 2;
    const tpDiff = direction === 'buy' ? Math.abs(target - price) : Math.abs(target - price);
    const projectedProfitUSD = posUSD * (tpDiff / price);
    const feeRatio = feeRoundTrip / projectedProfitUSD;

    log(`   Fee check: roundTrip=$${feeRoundTrip.toFixed(4)} projProfit=$${projectedProfitUSD.toFixed(4)} ratio=${(feeRatio*100).toFixed(1)}%`);

    if (feeRatio > 0.30) {
      log(`⛔ FEE_TRAP: fees ($${feeRoundTrip.toFixed(4)}) > 30% of projected profit ($${projectedProfitUSD.toFixed(4)})`);
      return { passed: false, reason: `FEE_TRAP: ${(feeRatio*100).toFixed(1)}%` };
    }
    return { passed: true };
  } catch (e) {
    log(`⚠️ Fee check error: ${e.message}`);
    return { passed: true };
  }
}

async function checkLiquidityGate(redisCmd, symbol, price) {
  try {
    if (price < 0.01) {
      log(`⛔ LIQUIDITY: price $${price} < $0.01 (potentially illiquid)`);
      return { passed: false, reason: `PRICE_TOO_LOW: $${price}` };
    }
    const hyperliquidSet = await redisCmd.sismember('hyperliquid:symbols', symbol);
    if (!hyperliquidSet) {
      const hlAll = await redisCmd.smembers('hyperliquid:symbols');
      const matched = hlAll.filter(s => s.startsWith(symbol.replace('USDT','')) || s.startsWith(symbol.replace('USDT','/') + '/'));
      if (matched.length === 0) {
        log(`⚠️ ${symbol}: not found in hyperliquid:symbols set`);
      }
    }
    return { passed: true };
  } catch (e) {
    log(`⚠️ Liquidity check error: ${e.message}`);
    return { passed: true };
  }
}

async function checkVolumeGate(redisCmd, symbol) {
  try {
    const smcRaw = await redisCmd.get(`smc:volume:${symbol}`);
    if (smcRaw) {
      let smc;
      try { smc = JSON.parse(smcRaw); } catch(_) { return { passed: true }; }
      const vol = smc.totalVolume || 0;
      if (vol < MIN_24H_VOLUME) {
        const volFormatted = Math.round(vol).toLocaleString();
        log(`⛔ VOLUME: ${symbol} 24h vol $${volFormatted} < $${Math.round(MIN_24H_VOLUME).toLocaleString()}`);
        return { passed: false, reason: `LOW_24H_VOLUME: $${volFormatted}` };
      }
      return { passed: true };
    }

    const apexRaw = await redisCmd.get(`apex:volume:${symbol}`);
    if (apexRaw) {
      let apex;
      try { apex = JSON.parse(apexRaw); } catch(_) { return { passed: true }; }
      const vol = (apex.buyVolume || 0) + (apex.sellVolume || 0);
      if (vol > 0 && vol < MIN_24H_VOLUME) {
        const volFormatted = Math.round(vol).toLocaleString();
        log(`⛔ VOLUME: ${symbol} 24h vol $${volFormatted} < $${Math.round(MIN_24H_VOLUME).toLocaleString()} (apex)`);
        return { passed: false, reason: `LOW_24H_VOLUME_APEX: $${volFormatted}` };
      }
      return { passed: true };
    }

    log(`⚠️ ${symbol}: no volume data (smc/apex), gate passed`);
    return { passed: true };
  } catch (e) {
    log(`⚠️ Volume check error: ${e.message}`);
    return { passed: true };
  }
}

async function findBestCandidate(redisCmd, macroRegime, tuning) {
  let cursor = '0';
  const candidates = [];
  do {
    const [next, keys] = await redisCmd.scan(cursor, 'MATCH', 'hotscore:*', 'COUNT', 200);
    cursor = next;
    for (const k of keys) {
      const sym = k.replace('hotscore:', '');
      if (BANNED.has(sym)) continue;
      const s = parseFloat(await redisCmd.get(k));
      if (!isNaN(s) && s > 0) candidates.push({ symbol: sym, score: s });
    }
  } while (cursor !== '0');

  candidates.sort((a, b) => b.score - a.score);

  for (const c of candidates) {
    if (c.score < tuning.minHotscore) {
      log(`⏭️ ${c.symbol}: hotScore ${c.score.toFixed(1)} < ${tuning.minHotscore} threshold`);
      continue;
    }

    const lockKey = `executor:live:symbol_lock:${c.symbol}`;
    const locked = await redisCmd.exists(lockKey);
    if (locked) {
      log(`⏭️ ${c.symbol}: symbol locked (existing position)`);
      continue;
    }

    const [ps, a5, a1] = await Promise.all([
      redisCmd.get(`current_price:${c.symbol}`),
      redisCmd.get(`atr:5m:${c.symbol}`),
      redisCmd.get(`atr:${c.symbol}`),
    ]);
    const p = parseFloat(ps);
    if (!p || p <= 0) {
      log(`⏭️ ${c.symbol}: sin precio (${ps})`);
      continue;
    }

    let atr = parseFloat(a5) || parseFloat(a1) || 0;
    let atrSource = 'redis';

    if (!atr || atr <= 0) {
      const match = ATR_ESTIMATES.find(e => e.pat.test(c.symbol));
      atr = p * (match ? match.pct : 0.04);
      atrSource = 'estimated';
      await redisCmd.set(`atr:${c.symbol}`, atr.toFixed(8), 'EX', ATR_ESTIMATE_TTL);
      log(`📡 ${c.symbol}: ATR estimado ${(atr/p*100).toFixed(2)}% (${atr.toFixed(6)})`);
    }

    if ((atr / p * 100) < 0.2) {
      log(`⏭️ ${c.symbol}: ATR ${(atr/p*100).toFixed(3)}% < 0.2% (too quiet)`);
      continue;
    }

    c.atrSource = atrSource;

    return { symbol: c.symbol, score: c.score, price: p, atr, atrSource: c.atrSource };
  }

  return null;
}

function decideDirection(macroRegime, hotScore) {
  // [LEY 5] v16.12.0 OMNIDIRECTIONAL: hotScore determina direcci\u00f3n, no solo el r\u00e9gimen
  // BULLISH: hotScore < 45 para sell (se\u00f1al fuerte de venta necesaria para contrarrestar)
  // BEARISH: hotScore > 55 para buy (se\u00f1al fuerte de compra necesaria para contrarrestar)
  // Ambos direcciones permitidas siempre — STRICT_SHORT_ONLY=false
  const sellThreshold = macroRegime === 'BULLISH' ? 45 : 50;
  const buyThreshold = macroRegime === 'BEARISH' ? 55 : 50;
  if (hotScore > buyThreshold) return 'buy';
  if (hotScore < sellThreshold) return 'sell';
  return hotScore > 50 ? 'buy' : 'sell';
}

function calculateSLTP(price, atr, direction, tuning) {
  const stopLoss = direction === 'buy' ? price - (atr * tuning.slMult) : price + (atr * tuning.slMult);
  const target = direction === 'buy' ? price + (atr * tuning.tpMult) : price - (atr * tuning.tpMult);
  return { stopLoss, target };
}

function calculatePosition(price) {
  let qty = MIN_NOTIONAL_USD / price;
  let posUSD = MIN_NOTIONAL_USD;
  if (qty < MIN_QTY) {
    qty = MIN_QTY;
    posUSD = qty * price;
  }
  qty = parseFloat(qty.toFixed(6));
  return { qty, posUSD };
}

function buildPayload(symbol, price, direction, stopLoss, target, atr, hotScore, posUSD, qty) {
  const prec = getPrecision(price);
  const atrP = Math.max(prec, 6);
  const tradeId = `livefire-${Date.now()}-${Math.random().toString(36).substr(2,6)}`;

  const signal = {
    tradeId, symbol,
    price: price.toFixed(prec), volume: 0,
    entry: price.toFixed(prec),
    target: target.toFixed(prec),
    stopLoss: stopLoss.toFixed(prec),
    hotScore: hotScore.toFixed(1), direction,
    atr: atr.toFixed(atrP), depthMetrics: null,
    timestamp: Date.now(), source: 'smart-live-fire-daemon',
  };

  return {
    ...signal,
    direction,
    entry: price.toFixed(prec),
    target: target.toFixed(prec),
    stopLoss: stopLoss.toFixed(prec),
    atr: atr.toFixed(atrP),
    atrSource: 'redis',
    slDistance: Math.abs(price - stopLoss).toFixed(prec),
    tpDistance: Math.abs(target - price).toFixed(prec),
    volatilityRank: Math.round(hotScore),
    timestamp: Date.now(),
    positionSizeUSD: posUSD, qty,
    kellyFraction: 1.0, atrFactor: 1.0, availableBalance: 0,
    takeProfit: target.toFixed(prec),
    entryPrice: price.toFixed(prec),
    side: direction,
    qtyCalculationInfo: `LiveFire: $${posUSD.toFixed(2)} / $${price.toFixed(prec)} = ${qty} coins`,
  };
}

async function stampRedisKeys(redisCmd, symbol, payload, price, direction, prec) {
  const atrP = Math.max(prec, 6);
  await Promise.all([
    redisCmd.set(`signal_entry:${symbol}`, payload.entry),
    redisCmd.set(`signal_target:${symbol}`, payload.target),
    redisCmd.set(`signal_sl:${symbol}`, payload.stopLoss),
    redisCmd.set(`hotscore:${symbol}`, payload.hotScore),
    redisCmd.set(`atr:${symbol}`, payload.atr),
    redisCmd.set(`signal_time:${symbol}`, new Date().toLocaleTimeString()),
    redisCmd.set(`signal_direction:${symbol}`, direction),
    redisCmd.set(`current_price:${symbol}`, price.toFixed(prec)),
    redisCmd.set(`signal_ts:${symbol}`, String(Date.now())),
  ]);
}

async function checkResolvedTrades(redisCmd, redisPub, tuning) {
  try {
    const raw = await redisCmd.lrange('livefire:pending_trades', 0, -1);
    if (!raw.length) return;

    const openTrades = await redisCmd.smembers('executor:live:open_trades');
    const openSymbols = new Set();
    for (const t of openTrades) {
      try { const parsed = JSON.parse(t); openSymbols.add(parsed.symbol); } catch(_) {}
    }

    for (const entry of raw) {
      let record;
      try { record = JSON.parse(entry); } catch(_) { continue; }
      if (openSymbols.has(record.symbol)) continue;

      const lockKey = `executor:live:symbol_lock:${record.symbol}`;
      const stillLocked = await redisCmd.exists(lockKey);
      if (stillLocked) continue;

      const priceKey = `current_price:${record.symbol}`;
      const currentPrice = parseFloat(await redisCmd.get(priceKey)) || record.entry;
      const pnl = record.direction === 'buy'
        ? ((currentPrice - record.entry) / record.entry) * record.positionSizeUSD
        : ((record.entry - currentPrice) / record.entry) * record.positionSizeUSD;

      const entryPrice = record.entry;
      let reason = 'UNKNOWN';
      if (record.direction === 'buy') {
        if (currentPrice >= record.target) reason = 'TP_HIT';
        else if (currentPrice <= record.stopLoss) reason = 'SL_HIT';
        else reason = 'MANUAL_CLOSE';
      } else {
        if (currentPrice <= record.target) reason = 'TP_HIT';
        else if (currentPrice >= record.stopLoss) reason = 'SL_HIT';
        else reason = 'MANUAL_CLOSE';
      }

      await recordTradeOutcome(redisCmd, record.tradeId, record.symbol, record.direction, entryPrice, currentPrice, pnl, reason);
      await redisCmd.lrem('livefire:pending_trades', 0, entry);
      log(`📊 Trade resuelto: ${record.symbol} | PnL: $${pnl.toFixed(2)} | Razón: ${reason}`);
      await evaluateTuning(redisCmd);
    }
  } catch (e) {
    log(`⚠️ Error checking resolved trades: ${e.message}`);
  }
}

async function trailingStopLoop() {
  const redis = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  let firstRun = true;

  while (!isShuttingDown) {
    try {
      const raw = await redis.lrange('livefire:pending_trades', 0, -1);
      if (!raw.length) {
        if (firstRun) { log('🔍 Trailing stop: no pending trades'); firstRun = false; }
        await sleep(TRAILING_CHECK_MS);
        continue;
      }
      firstRun = false;

      for (const entry of raw) {
        let trade;
        try { trade = JSON.parse(entry); } catch(_) { continue; }
        const currentPrice = parseFloat(await redis.get(`current_price:${trade.symbol}`));
        if (!currentPrice || currentPrice <= 0) continue;

        // Memoria de Pico e Inicialización
        trade.maxPnLReached = trade.maxPnLReached || 0;
        trade.lastPeakTime = trade.lastPeakTime || trade.firedAt;

        const atr = trade.atr || currentPrice * 0.025;
        const prec = getPrecision(trade.entry);
        let currentSL = parseFloat(await redis.get(`signal_sl:${trade.symbol}`)) || trade.stopLoss;
        let bestSL = currentSL;

        // Cálculo de PnL Levered Actual
        let pnlLevered = 0;
        if (trade.direction === 'buy') {
          pnlLevered = ((currentPrice - trade.entry) / trade.entry) * LEVERAGE * 100;
        } else {
          pnlLevered = ((trade.entry - currentPrice) / trade.entry) * LEVERAGE * 100;
        }

        // Actualización de High-Water Mark
        if (pnlLevered > trade.maxPnLReached) {
          trade.maxPnLReached = pnlLevered;
          trade.lastPeakTime = Date.now();
        }

        // Asignación Asintótica de Tier (Basada en el PICO)
        let activeBuffer = null;
        if (trade.maxPnLReached > 8.0) activeBuffer = TRAIL_TIER4_PARABOLIC_ATR;
        else if (trade.maxPnLReached > 5.0) activeBuffer = TRAIL_TIER3_BUFFER_ATR;
        else if (trade.maxPnLReached > 3.5) activeBuffer = TRAIL_TIER2_BUFFER_ATR;
        else if (trade.maxPnLReached > 2.0) activeBuffer = TRAIL_TIER1_BUFFER_ATR;
        else if (trade.maxPnLReached > 1.5) activeBuffer = PROFIT_LOCK_SL_BUFFER_ATR;

        // Aplicación del Ratchet (Efecto Trinquete)
        if (activeBuffer !== null) {
          let newSL;
          if (trade.direction === 'buy') {
            newSL = currentPrice - (atr * activeBuffer);
            if (newSL > bestSL + (atr * 0.01)) bestSL = newSL;
          } else {
            newSL = currentPrice + (atr * activeBuffer);
            if (newSL < bestSL - (atr * 0.01)) bestSL = newSL;
          }
        }

        // Castigo Peak-Decay
        const peakAgeMin = (Date.now() - trade.lastPeakTime) / 60000;
        if (peakAgeMin > PEAK_DECAY_MIN) {
          const decayBuffer = (activeBuffer || TRAIL_TIER1_BUFFER_ATR) * 0.8;
          let decaySL;
          if (trade.direction === 'buy') {
            decaySL = currentPrice - (atr * decayBuffer);
            if (decaySL > bestSL + (atr * 0.01)) bestSL = decaySL;
          } else {
            decaySL = currentPrice + (atr * decayBuffer);
            if (decaySL < bestSL - (atr * 0.01)) bestSL = decaySL;
          }
        }

        // Persistencia Redis si hay cambios
        if (Math.abs(bestSL - currentSL) > (atr * 0.001) || trade.maxPnLReached > (trade.prevMaxPnL || 0)) {
          const slChanged = Math.abs(bestSL - currentSL) > (atr * 0.01);
          
          if (slChanged) {
            await redis.set(`signal_sl:${trade.symbol}`, bestSL.toFixed(prec));
          }

          const updated = { 
            ...trade, 
            stopLoss: bestSL, 
            lastTrailedAt: Date.now(),
            prevMaxPnL: trade.maxPnLReached 
          };

          await redis.lrem('livefire:pending_trades', 0, entry);
          await redis.lpush('livefire:pending_trades', JSON.stringify(updated));
          await redis.ltrim('livefire:pending_trades', 0, 49);

          if (slChanged) {
            const age = (Date.now() - trade.firedAt) / 60000;
            log(`🔒 RATCHET ${trade.symbol}: $${currentSL.toFixed(prec)}→$${bestSL.toFixed(prec)} | Peak=${trade.maxPnLReached.toFixed(2)}% | Buffer=${activeBuffer || 'N/A'} | Age=${age.toFixed(0)}min`);

            await redis.publish('panopticon:alerts', JSON.stringify({
              severity: 'WARNING', source: 'EtherAI-SmartLiveFire',
              message: `🔒 ADAPTIVE SL: ${trade.symbol} $${currentSL.toFixed(prec)}→$${bestSL.toFixed(prec)} | Peak: ${trade.maxPnLReached.toFixed(2)}% | Age: ${age.toFixed(0)}min`,
            }));
          }
        }
      }
    } catch (e) {
      log(`⚠️ Trailing stop error: ${e.message}`);
    }
    await sleep(TRAILING_CHECK_MS);
  }
  await redis.quit();
  log('🔌 Trailing stop loop closed.');
}

async function mainLoop() {
  const redisCmd = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true, maxRetriesPerRequest: 3 });
  const redisPub = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true, maxRetriesPerRequest: 1 });
  await Promise.all([redisCmd.connect(), redisPub.connect()]);

  const initialTuning = await getTuningParams(redisCmd);
  log(`══════════════════════════════════════════════════`);
  log(`  ETHERAI SMART LIVEFIRE DAEMON v2.0 AUTO-TUNING`);
  log(`  Modo: ${EXECUTOR_MODE}`);
  log(`  Intervalo: ${CHECK_INTERVAL_MS/1000}s | Max Trades: ${MAX_TRADES_HARD}`);
  log(`  Min HotScore: ${initialTuning.minHotscore} | SL: ${initialTuning.slMult}×ATR | TP: ${initialTuning.tpMult}×ATR`);
  log(`  Cooldown: ${initialTuning.cooldownMs/60000}min | Eval: cada ${initialTuning.evalInterval} trades`);
  log(`══════════════════════════════════════════════════`);

  let cycleCount = 0;

  while (!isShuttingDown) {
    cycleCount++;
    const cycleStart = Date.now();
    const tuning = await getTuningParams(redisCmd);
    const notionalRedis = await redisCmd.get('livefire:notional_usd');
    if (notionalRedis) MIN_NOTIONAL_USD = parseInt(notionalRedis);
    try {
      log(`🔄 Ciclo #${cycleCount}`);

      const gates = await checkSafetyGates(redisCmd, tuning);
      await checkResolvedTrades(redisCmd, redisPub, tuning);

      if (!gates.passed) {
        log(`⛔ Safety gates: ${gates.reasons.join(', ')}`);
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      const macroRegime = gates.macroRegime;
      log(`✅ Safety gates passed | Macro: ${macroRegime} | Open: ${gates.openTradeCount}/${MAX_TRADES_HARD}`);

      const candidate = await findBestCandidate(redisCmd, macroRegime, tuning);
      if (!candidate) {
        log(`⏭️ No candidate meets all criteria`);
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      const { symbol, score: hotScore, price, atr, atrSource } = candidate;
      const direction = decideDirection(macroRegime, hotScore);
      const { stopLoss, target } = calculateSLTP(price, atr, direction, tuning);
      const { qty, posUSD } = calculatePosition(price);
      const prec = getPrecision(price);
      const dEmoji = direction === 'buy' ? '🟢 LONG' : '🔴 SHORT';

      const tsunamiGate = await checkCorrelationTsunamiEnhanced(redisCmd, gates);
      if (!tsunamiGate.passed) {
        log(`⛔ Tsunami enhanced blocked: ${tsunamiGate.reason}`);
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      const feeGate = await checkFeeTrap(redisCmd, symbol, price, posUSD, target, direction, LEVERAGE);
      if (!feeGate.passed) {
        log(`⛔ Fee trap blocked: ${feeGate.reason}`);
        await redisCmd.incr('metrics:livefire_fee_trap_blocked');
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      const liqGate = await checkLiquidityGate(redisCmd, symbol, price);
      if (!liqGate.passed) {
        log(`⛔ Liquidity gate blocked: ${liqGate.reason}`);
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      const volGate = await checkVolumeGate(redisCmd, symbol);
      if (!volGate.passed) {
        log(`⛔ Volume gate blocked: ${volGate.reason}`);
        await redisCmd.incr('metrics:livefire_volume_gate_blocked');
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      if (stopLoss <= 0 || target <= 0) {
        log(`⏭️ ${symbol}: SL/TP inválido (stopLoss=${stopLoss}, target=${target})`);
        await sleep(CHECK_INTERVAL_MS);
        continue;
      }

      log(`🎯 DISPARANDO: ${symbol} ${dEmoji} @ $${price.toFixed(prec)}`);
      log(`   HotScore: ${hotScore.toFixed(1)} | ATR: ${(atr/price*100).toFixed(3)}% (${atrSource})`);
      log(`   SL: $${stopLoss.toFixed(prec)} | TP: $${target.toFixed(prec)} | R:R: ${(tuning.tpMult/tuning.slMult).toFixed(2)}`);
      log(`   QTY: ${qty} | Nocional: $${posUSD.toFixed(2)} @ ${LEVERAGE}x`);

      try {
        const payload = buildPayload(symbol, price, direction, stopLoss, target, atr, hotScore, posUSD, qty);

        await redisPub.publish('RISK_DECISION', JSON.stringify(payload));
        await stampRedisKeys(redisCmd, symbol, payload, price, direction, prec);
        await setLastFireTime(redisCmd);
        await incrementFireCount(redisCmd);

        const pendingRecord = {
          tradeId: payload.tradeId,
          symbol, direction,
          entry: price,
          stopLoss, target,
          positionSizeUSD: posUSD,
          qty, atr,
          hotScore, macroRegime,
          firedAt: Date.now(),
        };
        await redisCmd.lpush('livefire:pending_trades', JSON.stringify(pendingRecord));
        await redisCmd.ltrim('livefire:pending_trades', 0, 49);

        const slPct = ((stopLoss - price) / price * 100);
        const tpPct = ((target - price) / price * 100);
        await redisCmd.hset('livefire:stats', 'lastFire', new Date().toISOString());
        await redisCmd.hset('livefire:stats', 'lastSymbol', symbol);
        await redisCmd.hset('livefire:stats', 'lastDirection', direction);
        await redisCmd.hset('livefire:stats', 'lastEntry', price.toFixed(prec));
        await redisCmd.hset('livefire:stats', 'lastSL', stopLoss.toFixed(prec));
        await redisCmd.hset('livefire:stats', 'lastTP', target.toFixed(prec));
        await redisCmd.hset('livefire:stats', 'totalFires', String(await getFireCount(redisCmd)));

        const alertPayload = {
          type: 'LIVEFIRE_TRADE',
          symbol, direction,
          entry: price.toFixed(prec),
          stopLoss: stopLoss.toFixed(prec),
          target: target.toFixed(prec),
          slPct: slPct.toFixed(2),
          tpPct: tpPct.toFixed(2),
          posUSD: posUSD.toFixed(2),
          qty,
          hotScore: hotScore.toFixed(1),
          macroRegime,
          tradeId: payload.tradeId,
          timestamp: new Date().toISOString(),
        };
        await redisPub.publish('panopticon:alerts', JSON.stringify({
          severity: 'INFO',
          source: 'EtherAI-SmartLiveFire',
          message: `🎯 LIVEFIRE ${dEmoji} ${symbol} @ $${price.toFixed(prec)} | SL: $${stopLoss.toFixed(prec)} (${slPct.toFixed(2)}%) | TP: $${target.toFixed(prec)} (${tpPct.toFixed(2)}%) | $${posUSD.toFixed(2)} @ ${LEVERAGE}x | HotScore: ${hotScore.toFixed(1)} | Macro: ${macroRegime}`,
          data: alertPayload,
        }));

        log(`✅ Señal inyectada: ${payload.tradeId} | ${symbol} ${dEmoji}`);
      } catch (innerErr) {
        log(`🛡️ [AUTONOMOUS-CATCH] Error inyectando señal para ${symbol}: ${innerErr.message}`);
      }

    } catch (e) {
      log(`❌ Error en ciclo #${cycleCount}: ${e.message}`);
    }

    const elapsed = Date.now() - cycleStart;
    const waitTime = Math.max(5000, CHECK_INTERVAL_MS - elapsed);
    await sleep(waitTime);
  }

  log('🛑 Daemon shutting down...');
  await Promise.all([redisCmd.quit(), redisPub.quit()]);
  log('🔌 Conexiones cerradas.');
}

Promise.all([
  mainLoop(),
  trailingStopLoop(),
]).catch(e => {
  console.error(`[LIVEFIRE] Fatal: ${e.message}`);
  process.exit(1);
});
