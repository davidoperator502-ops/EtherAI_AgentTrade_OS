#!/usr/bin/env node
'use strict';

/**
 * OMEGA SYNC GUARD v1.0
 * ------------------------------------------------------------
 * [LEY 1] LIVE-ONLY via get-mode-prefix.cjs.
 * [LEY 5] Critical guards are explicitly tagged.
 * [LEY 6] Continuous mitigation against drift (data bleed / ghost states).
 *
 * Purpose:
 *  - Keep Hyperliquid positions synchronized with:
 *    1) livefire:pending_trades
 *    2) executor:live:open_trades + order:* + symbol_lock:*
 *
 * This script is intentionally idempotent and defensive.
 */

const fs = require('fs');
const path = require('path');
const ccxt = require('ccxt');
const Redis = require('ioredis');
const dotenv = require('dotenv');
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');

const ENV_LOCAL = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(ENV_LOCAL)) dotenv.config({ path: ENV_LOCAL });
else dotenv.config();

const TAG = 'OMEGA-SYNC-GUARD';
const PENDING_KEY = 'livefire:pending_trades';
const OPEN_SET = `${MODE_PREFIX}:open_trades`;
const LOOP_MS = parseInt(process.env.OMEGA_SYNC_GUARD_INTERVAL_MS || '60000', 10);
const MAX_PENDING = 50;

const DEFAULT_ATR_PCT = 0.025;
const DEFAULT_SL_MULT = 1.5;
const DEFAULT_TP_MULT = 2.5;

let isRunning = false;
let shutdown = false;

function log(msg) {
  console.log(`[${new Date().toISOString()}] [${TAG}] ${msg}`);
}

function n(v, fallback = NaN) {
  const x = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(x) ? x : fallback;
}

function safeParse(s) {
  try { return JSON.parse(s); } catch (_) { return null; }
}

function normalizeBase(raw) {
  let s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  s = s.replace(/:\w+$/, '');
  if (s.includes('/')) s = s.split('/')[0];
  s = s.replace(/[^A-Z0-9]/g, '');
  if (s.endsWith('USDT') || s.endsWith('USDC')) s = s.slice(0, -4);
  return s;
}

function toUsdt(raw) {
  const b = normalizeBase(raw);
  return b ? `${b}USDT` : '';
}

function sideNorm(side, direction) {
  const s = String(side || '').toUpperCase();
  if (s === 'LONG' || s === 'BUY') return 'LONG';
  if (s === 'SHORT' || s === 'SELL') return 'SHORT';
  const d = String(direction || '').toLowerCase();
  if (d === 'sell' || d === 'short') return 'SHORT';
  return 'LONG';
}

function directionOf(side) {
  return side === 'SHORT' ? 'sell' : 'buy';
}

function positive(v, fallback = NaN) {
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function canonical(raw) {
  return toUsdt(raw);
}

async function buildClients() {
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
  });

  const walletAddress = process.env.HYPERLIQUID_WALLET_ADDRESS;
  const privateKey = process.env.HYPERLIQUID_PRIVATE_KEY;
  if (!walletAddress || !privateKey) {
    throw new Error('Missing HYPERLIQUID_WALLET_ADDRESS or HYPERLIQUID_PRIVATE_KEY');
  }

  const exchange = new ccxt.hyperliquid({
    walletAddress,
    privateKey,
    enableRateLimit: true,
  });
  await exchange.loadMarkets();

  return { redis, exchange };
}

function extractOpen(positions) {
  const out = [];
  for (const p of positions || []) {
    const sizeSigned = n(p?.contracts ?? p?.size ?? p?.info?.szi, 0);
    const size = Math.abs(sizeSigned);
    if (!(size > 0)) continue;

    const raw = p?.symbol || p?.info?.coin || '';
    const symbol = toUsdt(raw);
    if (!symbol) continue;

    const sideRaw = String(p?.side || (sizeSigned < 0 ? 'short' : 'long')).toLowerCase();
    const side = sideRaw.includes('short') ? 'SHORT' : 'LONG';

    const entryPrice = n(p?.entryPrice ?? p?.info?.entryPx, NaN);
    const markPrice = n(p?.markPrice ?? p?.info?.markPx, entryPrice);
    const leverage = n(p?.leverage ?? p?.info?.leverage?.value ?? p?.info?.leverage, 1);
    const stopLoss = n(p?.stopLoss ?? p?.info?.stopLossPx, NaN);
    const takeProfit = n(p?.takeProfit ?? p?.info?.takeProfitPx, NaN);
    const unrealizedPnl = n(p?.unrealizedPnl ?? p?.unrealisedPnl ?? p?.info?.unrealizedPnl, NaN);
    const notional = positive(
      n(p?.notional ?? p?.info?.positionValue, NaN),
      positive(markPrice, entryPrice) * size
    );

    if (positive(notional, 0) < 5.0) continue; // [v19.7] Dust filter: skip positions < $5

    out.push({
      symbol,
      canonical: canonical(symbol),
      side,
      direction: directionOf(side),
      size,
      entryPrice,
      markPrice,
      leverage: positive(leverage, 1),
      stopLoss,
      takeProfit,
      unrealizedPnl,
      notional,
    });
  }
  return out;
}

async function readPending(redis) {
  const raw = await redis.lrange(PENDING_KEY, 0, -1);
  const parsed = [];
  const bySymbol = new Map();
  for (const r of raw) {
    const t = safeParse(r);
    if (!t) continue;
    const sym = canonical(t.symbol);
    if (!sym) continue;
    parsed.push({ raw: r, trade: t, symbol: sym });
    if (!bySymbol.has(sym)) bySymbol.set(sym, []);
    bySymbol.get(sym).push({ raw: r, trade: t });
  }
  return { raw, parsed, bySymbol };
}

async function readOpenSet(redis) {
  const raw = await redis.smembers(OPEN_SET);
  const parsed = [];
  const bySymbol = new Map();
  for (const r of raw) {
    const t = safeParse(r);
    if (!t) continue;
    const sym = canonical(t.symbol);
    if (!sym) continue;
    parsed.push({ raw: r, trade: t, symbol: sym });
    bySymbol.set(sym, { raw: r, trade: t });
  }
  return { raw, parsed, bySymbol };
}

function adoptedObjectFromPosition(pos, atr) {
  const entry = positive(pos.entryPrice, pos.markPrice);
  const sl = positive(
    pos.stopLoss,
    pos.side === 'LONG' ? entry - (atr * DEFAULT_SL_MULT) : entry + (atr * DEFAULT_SL_MULT)
  );
  const tp = positive(
    pos.takeProfit,
    pos.side === 'LONG' ? entry + (atr * DEFAULT_TP_MULT) : entry - (atr * DEFAULT_TP_MULT)
  );
  const now = Date.now();
  const tradeId = `guard-${now}-${pos.symbol}`;

  return {
    tradeId,
    symbol: pos.symbol,
    side: pos.side,
    entryPrice: entry,
    leverage: positive(pos.leverage, 1),
    status: 'OPEN',
    maxPnLReached: 0,

    direction: pos.direction,
    entry,
    stopLoss: positive(sl, entry * 0.985),
    target: positive(tp, entry * 1.015),
    positionSizeUSD: positive(pos.notional, entry * pos.size),
    qty: positive(pos.size, 0),
    atr: positive(atr, entry * DEFAULT_ATR_PCT),
    hotScore: 0,
    macroRegime: 'OMEGA_SYNC_GUARD',
    firedAt: now,
    lastPeakTime: now,
    exchange: 'hyperliquid',
    source: 'omega-sync-guard',
  };
}

async function ensureExecutorMirror(redis, trade, logFn) {
  const symbol = canonical(trade.symbol);

  // [v19.7] Anti-ghost circuit breaker: max 3 mirror attempts/hora por símbolo
  const attemptKey = `guard:mirror_attempt:${symbol}`;
  const attempts = parseInt(await redis.get(attemptKey) || '0', 10);
  if (attempts >= 3) {
    const logFn2 = logFn || log;
    logFn2(`⏭️ [MIRROR] Saltado (${attempts} intentos/hora): ${symbol} — ghost blocklist activo`);
    return false;
  }

  const member = JSON.stringify({
    tradeId: trade.tradeId,
    symbol,
    openedAt: trade.firedAt || Date.now(),
    executorMode: EXECUTOR_MODE,
  });

  const order = {
    tradeId: trade.tradeId,
    symbol,
    side: trade.direction || 'buy',
    size: trade.qty || 0,
    positionSizeUSD: trade.positionSizeUSD || 0,
    marginUsed: (trade.positionSizeUSD || 0) / Math.max(trade.leverage || 1, 1),
    leverage: trade.leverage || 1,
    entryPrice: trade.entryPrice || trade.entry || 0,
    entryFee: 0,
    stopLoss: trade.stopLoss || 0,
    takeProfit: trade.target || trade.takeProfit || 0,
    atr: trade.atr || 0,
    executorMode: EXECUTOR_MODE,
    executionMode: EXECUTOR_MODE,
    success: true,
    timestamp: trade.firedAt || Date.now(),
    exchange: 'hyperliquid',
    source: 'omega-sync-guard',
  };

  await Promise.all([
    redis.sadd(OPEN_SET, member),
    redis.set(`${MODE_PREFIX}:order:${trade.tradeId}`, JSON.stringify(order)),
    redis.set(`${MODE_PREFIX}:symbol_lock:${symbol}`, '1', 'PX', 86400000),
  ]);

  // [v19.7] Increment mirror attempt counter with 1h sliding window
  await redis.set(attemptKey, String(attempts + 1), 'EX', 3600);
  return true;
}

async function loop(clients) {
  if (shutdown || isRunning) return;
  isRunning = true;

  const { redis, exchange } = clients;
  try {
    const rawPositions = await exchange.fetchPositions();
    const hlOpen = extractOpen(rawPositions);
    const hlBySymbol = new Map(hlOpen.map((p) => [p.canonical, p]));

    const pending = await readPending(redis);
    const openSet = await readOpenSet(redis);

    let adopted = 0;
    let mirrored = 0;
    let healedLocks = 0;

    // [LEY 6] If L1 has a position but pending doesn't, adopt it.
    // [v19.3-reactived] Reactivado con doble filtro anti-fantasma:
    //   1. Dust filter: skip positions < $1 USD (mantenido de v18.6)
    //   2. Micro-ghost filter: skip positions < 3% of effective capital
    // El executorAgent.js ahora también corre L1→REDIS INJECTION siempre,
    // incluso cuando OPEN_TRADES_SET está vacío. Este adoption loop es el
    // respaldo (safety net) para que omega-sync-guard también pueda rescatar.
    for (const pos of hlOpen) {
      if (!pending.bySymbol.has(pos.canonical)) {
        const notional = positive(pos.notional, pos.entryPrice * pos.size);
        // [v19.7] Anti-fantasma: skip micro-posiciones residuales (< $10)
        if (!notional || notional < 10.0) {
          log(`⏭️ [ADOPT] Saltado (micro-fantasma): ${pos.symbol} — notional $${(notional || 0).toFixed(2)}`);
          continue;
        }
        const atrRedis = n(await redis.get(`atr:${pos.symbol}`), NaN);
        const atr = positive(atrRedis, positive(pos.entryPrice, pos.markPrice) * DEFAULT_ATR_PCT);
        const adoptedTrade = adoptedObjectFromPosition(pos, atr);
        await redis.lpush(PENDING_KEY, JSON.stringify(adoptedTrade));
        await redis.ltrim(PENDING_KEY, 0, MAX_PENDING - 1);
        await Promise.all([
          redis.set(`signal_sl:${pos.symbol}`, String(adoptedTrade.stopLoss)),
          redis.set(`signal_direction:${pos.symbol}`, adoptedTrade.direction),
          redis.set(`current_price:${pos.symbol}`, String(positive(pos.markPrice, adoptedTrade.entryPrice))),
        ]);
        pending.bySymbol.set(pos.canonical, [{ trade: adoptedTrade }]);
        adopted++;
        log(`🔧 [ADOPT] Adoptado: ${pos.symbol} — notional $${notional.toFixed(2)}`);
      }
    }

    // [LEY 6] Ensure each pending trade has executor mirror + lock.
    for (const row of pending.parsed) {
      const symbol = row.symbol;
      const trade = row.trade;
      if (!openSet.bySymbol.has(symbol)) {
        const mirroredNow = await ensureExecutorMirror(redis, trade, log);
        if (mirroredNow) mirrored++;
      }
      const lockKey = `${MODE_PREFIX}:symbol_lock:${symbol}`;
      const lockExists = await redis.exists(lockKey);
      if (!lockExists) {
        await redis.set(lockKey, '1', 'PX', 86400000);
        healedLocks++;
      }
    }

    // Non-destructive drift telemetry for orphan pending (not currently on HL)
    const orphanPending = pending.parsed.filter((row) => !hlBySymbol.has(row.symbol)).length;

    if (adopted || mirrored || healedLocks) {
      const msg = `SYNC_HEAL adopted=${adopted} mirrored=${mirrored} healedLocks=${healedLocks} orphanPending=${orphanPending}`;
      log(msg);
      await redis.publish('panopticon:alerts', JSON.stringify({
        severity: 'WARNING',
        source: 'EtherAI-OmegaSyncGuard',
        message: msg,
        data: {
          adopted,
          mirrored,
          healedLocks,
          orphanPending,
          hlOpen: hlOpen.length,
          pending: pending.parsed.length,
          openSet: openSet.parsed.length,
        },
      })).catch(() => {});
    } else {
      log(`SYNC_OK hlOpen=${hlOpen.length} pending=${pending.parsed.length} openSet=${openSet.parsed.length} orphanPending=${orphanPending}`);
    }

    await redis.set('omega_sync_guard:heartbeat', String(Date.now()), 'EX', 120);
  } catch (e) {
    log(`ERROR ${e.message}`);
  } finally {
    isRunning = false;
  }
}

async function main() {
  log(`Booting mode=${EXECUTOR_MODE} prefix=${MODE_PREFIX} intervalMs=${LOOP_MS}`);
  const clients = await buildClients();
  log('Redis + Hyperliquid connected');

  process.on('SIGINT', async () => {
    shutdown = true;
    try { await clients.redis.quit(); } catch (_) {}
    try { await clients.exchange.close(); } catch (_) {}
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    shutdown = true;
    try { await clients.redis.quit(); } catch (_) {}
    try { await clients.exchange.close(); } catch (_) {}
    process.exit(0);
  });

  await loop(clients);
  setInterval(() => { loop(clients); }, LOOP_MS);
}

main().catch((e) => {
  console.error(`[${TAG}] FATAL ${e.message}`);
  process.exit(1);
});
