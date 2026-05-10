#!/usr/bin/env node
'use strict';

/**
 * ETHERAGENT v16.9.0 - OPERATION OMNI-RECOVERY & FORENSICS
 * ---------------------------------------------------------
 * [LEY 1] LIVE-ONLY: this script reads MODE from get-mode-prefix.cjs (hard-locked LIVE).
 * [LEY 5] Critical blocks include explicit law references in comments.
 * [LEY 6] Adoption includes anti-duplicate matching (L1 vs Redis) to prevent data bleed / ghost drift.
 *
 * PHASE 1:
 *   Adopt orphan Hyperliquid positions into livefire:pending_trades.
 *
 * PHASE 2:
 *   Print three forensic tables:
 *   A) Capture Efficiency (history)
 *   B) Live Chokehold Status (pending trades)
 *   C) Active Shields (risk metrics)
 */

const fs = require('fs');
const path = require('path');
const ccxt = require('ccxt');
const Redis = require('ioredis');
const Table = require('cli-table3');
const dotenv = require('dotenv');
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');

const ENV_PATH = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH });
} else {
  dotenv.config();
}

const SCRIPT_TAG = 'OMEGA-RECOVERY-AUDIT';
const LIVEFIRE_PENDING_KEY = 'livefire:pending_trades';
const LIVEFIRE_HISTORY_KEY = 'livefire:history';
const MAX_PENDING_RECORDS = 50;
const DEFAULT_ATR_PCT = 0.025;
const DEFAULT_SL_MULT = 1.5;
const DEFAULT_TP_MULT = 2.5;

function log(message) {
  console.log(`[${new Date().toISOString()}] [${SCRIPT_TAG}] ${message}`);
}

function parseNumber(value, fallback = NaN) {
  const n = typeof value === 'string' ? parseFloat(value) : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function normalizeBaseSymbol(raw) {
  if (!raw) return '';
  let s = String(raw).trim().toUpperCase();
  s = s.replace(/:\w+$/, '');
  if (s.includes('/')) {
    s = s.split('/')[0];
  }
  s = s.replace(/[^A-Z0-9]/g, '');
  if (s.endsWith('USDT') || s.endsWith('USDC')) {
    return s.slice(0, -4);
  }
  return s;
}

function toRedisSymbol(raw) {
  const base = normalizeBaseSymbol(raw);
  return base ? `${base}USDT` : '';
}

function toCanonicalSymbol(raw) {
  return toRedisSymbol(raw);
}

function normalizeTradeSide(side, direction) {
  const s = String(side || '').trim().toUpperCase();
  if (s === 'LONG' || s === 'BUY') return 'LONG';
  if (s === 'SHORT' || s === 'SELL') return 'SHORT';

  const d = String(direction || '').trim().toLowerCase();
  if (d === 'buy' || d === 'long') return 'LONG';
  if (d === 'sell' || d === 'short') return 'SHORT';
  return 'LONG';
}

function sideToDirection(side) {
  return side === 'SHORT' ? 'sell' : 'buy';
}

function clampPositive(value, fallback = NaN) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function calcDistanceToSlPct(side, currentPrice, stopLoss) {
  if (!(currentPrice > 0) || !(stopLoss > 0)) return NaN;
  if (side === 'LONG') return ((currentPrice - stopLoss) / currentPrice) * 100;
  return ((stopLoss - currentPrice) / currentPrice) * 100;
}

function fmtNum(value, decimals = 4, empty = 'N/A') {
  const n = parseNumber(value, NaN);
  return Number.isFinite(n) ? n.toFixed(decimals) : empty;
}

function fmtPct(value, decimals = 2, empty = 'N/A') {
  const n = parseNumber(value, NaN);
  return Number.isFinite(n) ? `${n.toFixed(decimals)}%` : empty;
}

function createRedisClient() {
  return new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
}

async function createHyperliquidClient() {
  const walletAddress = process.env.HYPERLIQUID_WALLET_ADDRESS;
  const privateKey = process.env.HYPERLIQUID_PRIVATE_KEY;

  if (!walletAddress || !privateKey) {
    throw new Error('Missing HYPERLIQUID_WALLET_ADDRESS or HYPERLIQUID_PRIVATE_KEY in .env.local');
  }

  const exchange = new ccxt.hyperliquid({
    walletAddress,
    privateKey,
    enableRateLimit: true,
  });

  await exchange.loadMarkets();
  return exchange;
}

function extractOpenPositions(rawPositions) {
  const open = [];

  for (const pos of rawPositions || []) {
    const rawSymbol = pos?.symbol || pos?.info?.coin || pos?.info?.symbol || '';
    const redisSymbol = toRedisSymbol(rawSymbol);
    const canonicalSymbol = toCanonicalSymbol(redisSymbol);
    if (!redisSymbol || !canonicalSymbol) continue;

    const sizeSigned = parseNumber(pos?.contracts ?? pos?.size ?? pos?.info?.szi, 0);
    const size = Math.abs(sizeSigned);
    if (!(size > 0)) continue;

    let sideRaw = String(pos?.side || pos?.info?.side || '').toLowerCase();
    if (!sideRaw) sideRaw = sizeSigned < 0 ? 'short' : 'long';
    const side = sideRaw.includes('short') || sideRaw.includes('sell') ? 'SHORT' : 'LONG';

    const entryPrice = parseNumber(pos?.entryPrice ?? pos?.info?.entryPx ?? pos?.average, NaN);
    const markPrice = parseNumber(
      pos?.markPrice ?? pos?.info?.markPx ?? pos?.lastPrice ?? pos?.info?.midPx,
      NaN
    );
    const leverage = parseNumber(pos?.leverage ?? pos?.info?.leverage?.value ?? pos?.info?.leverage, NaN);
    const stopLoss = parseNumber(pos?.stopLoss ?? pos?.info?.stopLossPx, NaN);
    const takeProfit = parseNumber(pos?.takeProfit ?? pos?.info?.takeProfitPx, NaN);
    const unrealizedPnl = parseNumber(pos?.unrealizedPnl ?? pos?.unrealisedPnl ?? pos?.info?.unrealizedPnl, NaN);

    const notionalFromPos = parseNumber(pos?.notional ?? pos?.info?.positionValue ?? pos?.info?.notional, NaN);
    const priceForNotional = clampPositive(markPrice, clampPositive(entryPrice, NaN));
    const estimatedNotional = Number.isFinite(priceForNotional) ? priceForNotional * size : NaN;
    const notional = clampPositive(notionalFromPos, estimatedNotional);

    open.push({
      rawSymbol,
      redisSymbol,
      canonicalSymbol,
      side,
      direction: sideToDirection(side),
      size,
      entryPrice,
      markPrice,
      leverage: clampPositive(leverage, 1),
      stopLoss,
      takeProfit,
      unrealizedPnl,
      notional,
    });
  }

  return open;
}

async function getPendingTrades(redis) {
  const rawEntries = await redis.lrange(LIVEFIRE_PENDING_KEY, 0, -1);
  const parsed = [];
  const knownSymbols = new Set();

  for (const raw of rawEntries) {
    const data = safeJsonParse(raw);
    if (!data || typeof data !== 'object') continue;
    const redisSymbol = toRedisSymbol(data.symbol);
    const canonicalSymbol = toCanonicalSymbol(redisSymbol);
    if (canonicalSymbol) knownSymbols.add(canonicalSymbol);
    parsed.push({ raw, data, redisSymbol, canonicalSymbol });
  }

  return { rawEntries, parsed, knownSymbols };
}

// [LEY 6] Adoption routine prevents duplicate symbol injection (L1 vs Redis canonical set).
async function adoptOrphanPositions(redis, hlPositions, knownSymbols) {
  const adopted = [];
  const adoptedSymbols = [];

  for (const pos of hlPositions) {
    if (!pos?.canonicalSymbol || knownSymbols.has(pos.canonicalSymbol)) continue;

    const entryPrice = clampPositive(pos.entryPrice, clampPositive(pos.markPrice, NaN));
    if (!(entryPrice > 0)) {
      log(`Skip ${pos.redisSymbol}: invalid entry price from L1`);
      continue;
    }

    const atrRedis = parseNumber(await redis.get(`atr:${pos.redisSymbol}`), NaN);
    const atr = clampPositive(atrRedis, entryPrice * DEFAULT_ATR_PCT);

    let stopLoss = clampPositive(pos.stopLoss, NaN);
    if (!(stopLoss > 0)) {
      stopLoss = pos.side === 'LONG'
        ? entryPrice - (atr * DEFAULT_SL_MULT)
        : entryPrice + (atr * DEFAULT_SL_MULT);
    }
    if (!(stopLoss > 0)) {
      stopLoss = pos.side === 'LONG' ? entryPrice * 0.985 : entryPrice * 1.015;
    }

    let target = clampPositive(pos.takeProfit, NaN);
    if (!(target > 0)) {
      target = pos.side === 'LONG'
        ? entryPrice + (atr * DEFAULT_TP_MULT)
        : entryPrice - (atr * DEFAULT_TP_MULT);
    }
    if (!(target > 0)) {
      target = pos.side === 'LONG' ? entryPrice * 1.015 : entryPrice * 0.985;
    }

    const now = Date.now();
    const tradeId = `adopted-${now}-${pos.redisSymbol}-${adopted.length + 1}`;

    const adoptedTrade = {
      // Strict requested format:
      tradeId,
      symbol: pos.redisSymbol,
      side: pos.side, // LONG | SHORT
      entryPrice,
      leverage: clampPositive(pos.leverage, 1),
      status: 'OPEN',
      maxPnLReached: 0,

      // Compatibility fields used by SmartLiveFire daemon:
      direction: pos.direction, // buy | sell
      entry: entryPrice,
      stopLoss,
      target,
      positionSizeUSD: clampPositive(pos.notional, entryPrice * pos.size),
      qty: clampPositive(pos.size, 0),
      atr,
      hotScore: 0,
      macroRegime: 'ADOPTED_L1_RECOVERY',
      firedAt: now,
      lastPeakTime: now,
      exchange: 'hyperliquid',
      source: 'omega-recovery-audit',
    };

    await redis.lpush(LIVEFIRE_PENDING_KEY, JSON.stringify(adoptedTrade));
    await redis.ltrim(LIVEFIRE_PENDING_KEY, 0, MAX_PENDING_RECORDS - 1);

    // [LEY 6] Mirror adoption into executor LIVE state to avoid ghost purges and symbol over-trading.
    const openTradeMember = JSON.stringify({
      tradeId,
      symbol: pos.redisSymbol,
      openedAt: now,
      executorMode: EXECUTOR_MODE,
    });
    const executorOrderPayload = {
      tradeId,
      symbol: pos.redisSymbol,
      side: adoptedTrade.direction,
      size: adoptedTrade.qty,
      positionSizeUSD: adoptedTrade.positionSizeUSD,
      marginUsed: adoptedTrade.positionSizeUSD / Math.max(adoptedTrade.leverage || 1, 1),
      leverage: adoptedTrade.leverage,
      entryPrice,
      entryFee: 0,
      stopLoss,
      takeProfit: target,
      atr,
      executorMode: EXECUTOR_MODE,
      executionMode: EXECUTOR_MODE,
      success: true,
      timestamp: now,
      exchange: 'hyperliquid',
      source: 'omega-recovery-audit',
    };
    await Promise.all([
      redis.sadd(`${MODE_PREFIX}:open_trades`, openTradeMember),
      redis.set(`${MODE_PREFIX}:order:${tradeId}`, JSON.stringify(executorOrderPayload)),
      redis.set(`${MODE_PREFIX}:symbol_lock:${pos.redisSymbol}`, '1', 'PX', 86400000),
    ]);

    // [LEY 2] Never inject N/A prices: signal/current prices are only set from validated numeric values.
    await Promise.all([
      redis.set(`signal_sl:${pos.redisSymbol}`, String(stopLoss)),
      redis.set(`signal_direction:${pos.redisSymbol}`, adoptedTrade.direction),
      redis.set(`current_price:${pos.redisSymbol}`, String(clampPositive(pos.markPrice, entryPrice))),
    ]).catch(() => {});

    adopted.push(adoptedTrade);
    adoptedSymbols.push(pos.redisSymbol);
    knownSymbols.add(pos.canonicalSymbol);
    log(`Adopting ${pos.redisSymbol} (${pos.side}) @ ${entryPrice.toFixed(6)} lev=${adoptedTrade.leverage.toFixed(2)}x`);
  }

  return { adopted, adoptedSymbols };
}

function printTableA(historyRows) {
  console.log('\n=== TABLE A: Eficiencia de Captura (Historial, ultimos 10) ===');
  const table = new Table({
    head: ['#', 'Symbol', 'ExitReason', 'maxPnLReached', 'pnl', 'Retencion'],
  });

  if (historyRows.length === 0) {
    table.push(['-', '-', '-', '-', '-', '-']);
    console.log(table.toString());
    return;
  }

  historyRows.forEach((row, idx) => {
    const symbol = toRedisSymbol(row.symbol || row.asset || row.ticker) || 'N/A';
    const exitReason = row.exitReason || row.reason || row.closeReason || 'N/A';
    const maxPnLReached = parseNumber(row.maxPnLReached, NaN);
    const pnl = parseNumber(row.pnl ?? row.realizedPnl ?? row.netPnl, NaN);
    const retention = (pnl > 0 && maxPnLReached > 0)
      ? (pnl / maxPnLReached) * 100
      : NaN;

    table.push([
      idx + 1,
      symbol,
      exitReason,
      fmtNum(maxPnLReached, 3),
      fmtNum(pnl, 3),
      fmtPct(retention, 2),
    ]);
  });

  console.log(table.toString());
}

async function printTableB(redis, pendingRows, hlPositionMap) {
  console.log('\n=== TABLE B: Estrangulamiento en Vivo (pending_trades) ===');
  const table = new Table({
    head: ['Symbol', 'Side', 'Entry', 'Mark', 'LivePnL(lev%)', 'LivePnL($)', 'maxPnLReached', 'Dist->SL(%)', 'SL', 'HL'],
  });

  if (pendingRows.length === 0) {
    table.push(['-', '-', '-', '-', '-', '-', '-', '-', '-', '-']);
    console.log(table.toString());
    return;
  }

  const symbols = [...new Set(
    pendingRows
      .map((r) => toRedisSymbol(r.data.symbol))
      .filter((s) => Boolean(s))
  )];

  const signalSlKeys = symbols.map((s) => `signal_sl:${s}`);
  const currentPxKeys = symbols.map((s) => `current_price:${s}`);
  const [signalSlValues, currentPxValues] = await Promise.all([
    signalSlKeys.length ? redis.mget(signalSlKeys) : [],
    currentPxKeys.length ? redis.mget(currentPxKeys) : [],
  ]);

  const signalSlBySymbol = {};
  const currentPxBySymbol = {};
  symbols.forEach((s, i) => {
    signalSlBySymbol[s] = parseNumber(signalSlValues[i], NaN);
    currentPxBySymbol[s] = parseNumber(currentPxValues[i], NaN);
  });

  for (const row of pendingRows) {
    const trade = row.data;
    const redisSymbol = toRedisSymbol(trade.symbol);
    const canonical = toCanonicalSymbol(redisSymbol);
    const hlPos = canonical ? hlPositionMap.get(canonical) : null;

    const side = normalizeTradeSide(trade.side, trade.direction || hlPos?.direction);
    const entry = clampPositive(
      parseNumber(trade.entryPrice ?? trade.entry, NaN),
      clampPositive(hlPos?.entryPrice, NaN)
    );

    const mark = clampPositive(
      parseNumber(hlPos?.markPrice, NaN),
      clampPositive(currentPxBySymbol[redisSymbol], NaN)
    );

    const leverage = clampPositive(
      parseNumber(trade.leverage, NaN),
      clampPositive(parseNumber(hlPos?.leverage, NaN), 1)
    );

    let livePnlLevPct = NaN;
    let livePnlUsd = NaN;
    if (entry > 0 && mark > 0) {
      const spotPnlPct = side === 'LONG'
        ? ((mark - entry) / entry) * 100
        : ((entry - mark) / entry) * 100;

      livePnlLevPct = spotPnlPct * leverage;

      const posUsd = clampPositive(
        parseNumber(trade.positionSizeUSD, NaN),
        clampPositive(parseNumber(hlPos?.notional, NaN), NaN)
      );

      if (Number.isFinite(hlPos?.unrealizedPnl)) {
        livePnlUsd = hlPos.unrealizedPnl;
      } else if (Number.isFinite(posUsd)) {
        livePnlUsd = posUsd * (spotPnlPct / 100);
      }
    }

    const maxPnLReached = parseNumber(trade.maxPnLReached, NaN);
    const stopLoss = clampPositive(
      parseNumber(signalSlBySymbol[redisSymbol], NaN),
      clampPositive(parseNumber(trade.stopLoss, NaN), clampPositive(parseNumber(hlPos?.stopLoss, NaN), NaN))
    );

    const distToSl = calcDistanceToSlPct(side, mark, stopLoss);

    table.push([
      redisSymbol || 'N/A',
      side,
      fmtNum(entry, 6),
      fmtNum(mark, 6),
      fmtPct(livePnlLevPct, 2),
      fmtNum(livePnlUsd, 3),
      fmtPct(maxPnLReached, 2),
      fmtPct(distToSl, 3),
      fmtNum(stopLoss, 6),
      hlPos ? 'YES' : 'NO',
    ]);
  }

  console.log(table.toString());
}

async function printTableC(redis) {
  console.log('\n=== TABLE C: Escudos Activos ===');
  const table = new Table({
    head: ['Metric', 'Value'],
  });

  const [volumeGateBlocked, feeIntelVetoCount] = await Promise.all([
    redis.get('metrics:livefire_volume_gate_blocked'),
    redis.get('metrics:fee_intel_veto_count'),
  ]);

  table.push(
    ['metrics:livefire_volume_gate_blocked', volumeGateBlocked || '0'],
    ['metrics:fee_intel_veto_count', feeIntelVetoCount || '0']
  );

  console.log(table.toString());
}

async function main() {
  let redis = null;
  let exchange = null;

  try {
    log(`Booting with EXECUTOR_MODE=${EXECUTOR_MODE} MODE_PREFIX=${MODE_PREFIX}`);
    redis = createRedisClient();
    await redis.ping();
    log('Redis connected');

    exchange = await createHyperliquidClient();
    log('Hyperliquid client connected');

    // PHASE 1: ADOPTION
    console.log('\n=== PHASE 1: L1 Adoption (Orphan Recovery) ===');
    const [pendingBefore, hlRawPositionsBefore] = await Promise.all([
      getPendingTrades(redis),
      exchange.fetchPositions(),
    ]);

    const hlOpenBefore = extractOpenPositions(hlRawPositionsBefore);
    log(`L1 open positions=${hlOpenBefore.length} | Redis pending entries=${pendingBefore.parsed.length}`);

    const { adopted, adoptedSymbols } = await adoptOrphanPositions(
      redis,
      hlOpenBefore,
      pendingBefore.knownSymbols
    );

    if (adopted.length > 0) {
      log(`Adopted ${adopted.length} orphan position(s): ${adoptedSymbols.join(', ')}`);
    } else {
      log('No orphan positions detected. Redis and L1 are already aligned for tracked symbols.');
    }

    // PHASE 2: FORENSIC TABLES
    console.log('\n=== PHASE 2: Deep Forensic Scanner ===');

    const historyRaw = await redis.lrange(LIVEFIRE_HISTORY_KEY, 0, 9);
    const historyRows = historyRaw.map(safeJsonParse).filter((x) => x && typeof x === 'object');
    printTableA(historyRows);

    const [pendingAfter, hlRawPositionsAfter] = await Promise.all([
      getPendingTrades(redis),
      exchange.fetchPositions(),
    ]);
    const hlOpenAfter = extractOpenPositions(hlRawPositionsAfter);
    const hlPositionMap = new Map();
    for (const pos of hlOpenAfter) {
      if (pos.canonicalSymbol && !hlPositionMap.has(pos.canonicalSymbol)) {
        hlPositionMap.set(pos.canonicalSymbol, pos);
      }
    }

    await printTableB(redis, pendingAfter.parsed, hlPositionMap);
    await printTableC(redis);

    log('Recovery + forensic audit completed.');
  } catch (error) {
    console.error(`[${SCRIPT_TAG}] FATAL: ${error?.stack || error?.message || error}`);
    process.exitCode = 1;
  } finally {
    if (exchange && typeof exchange.close === 'function') {
      try { await exchange.close(); } catch (_) {}
    }
    if (redis) {
      try { await redis.quit(); } catch (_) {}
    }
  }
}

main();
