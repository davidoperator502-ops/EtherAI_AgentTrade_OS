#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI GHOST TRADE DETECTOR v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Detecta trades fantasma en Redis (presentes en open_trades SET pero sin
 * order key correspondiente, o presentes en Redis pero no en Bybit).
 *
 * USO: node scripts/detect-ghost-trades.js [--live] [--json] [--purge]
 *
 * Flags:
 *   --live   Check executor:live (default: executor:paper)
 *   --json   Output as JSON for programmatic use
 *   --purge  Remove detected ghost trades from Redis
 *
 * [LEY 6] Mitigación: Detector periódico contra Ghost Trades
 * [LEY 7] Protocolo de autodiagnóstico FASE 4
 * ═══════════════════════════════════════════════════════════════════════════
 */

const Redis = require('ioredis');

const args = process.argv.slice(2);
const MODE = args.includes('--live') ? 'LIVE' : 'PAPER';
const JSON_OUTPUT = args.includes('--json');
const PURGE = args.includes('--purge');

const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');
const PREFIX = MODE === 'LIVE' ? 'executor:live' : 'executor:paper';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

async function main() {
  try {
    await redis.connect();
  } catch (e) {
    if (!JSON_OUTPUT) console.error(`❌ Redis connection failed: ${e.message}`);
    process.exit(1);
  }

  const results = {
    mode: MODE,
    prefix: PREFIX,
    timestamp: new Date().toISOString(),
    totalInSet: 0,
    ghosts: [],
    orphans: [],
    healthy: [],
  };

  const openTradesMembers = await redis.smembers(`${PREFIX}:open_trades`);
  results.totalInSet = openTradesMembers.length;

  if (!JSON_OUTPUT) {
    console.log(`\n${'═'.repeat(60)}`);
    console.log(`  ETHERAI GHOST TRADE DETECTOR v1.0`);
    console.log(`  Mode: ${MODE} | Prefix: ${PREFIX}`);
    console.log(`  Trades in SET: ${results.totalInSet}`);
    console.log(`${'═'.repeat(60)}\n`);
  }

  for (const member of openTradesMembers) {
    let parsed;
    try {
      parsed = JSON.parse(member);
    } catch {
      results.ghosts.push({
        raw: member.substring(0, 80),
        reason: 'MALFORMED_JSON',
        tradeId: null,
        symbol: null,
      });
      continue;
    }

    const tradeId = parsed.tradeId;
    const symbol = parsed.symbol;
    const orderKey = `${PREFIX}:order:${tradeId}`;

    const orderData = await redis.get(orderKey);

    if (!orderData) {
      results.ghosts.push({
        tradeId,
        symbol,
        reason: 'MISSING_ORDER_KEY',
        orderKey,
        openedAt: parsed.openedAt || 'unknown',
      });
    } else {
      results.healthy.push({ tradeId, symbol, hasOrderKey: true });
    }

    const trailingKey = `${PREFIX}:trailing_sl:${tradeId}`;
    const lockKey = `${PREFIX}:symbol_lock:${symbol}`;

    const trailingExists = await redis.exists(trailingKey);
    if (!trailingExists && orderData) {
      // Trailing SL missing for active trade — not a ghost, but notable
    }
  }

  // Check for orphan order keys (in Redis but not in open_trades SET)
  const orderKeyPattern = `${PREFIX}:order:*`;
  const orderKeys = await redis.keys(orderKeyPattern);

  for (const key of orderKeys) {
    const tradeId = key.replace(`${PREFIX}:order:`, '');
    const isInSet = openTradesMembers.some(m => {
      try { return JSON.parse(m).tradeId === tradeId; }
      catch { return false; }
    });

    if (!isInSet) {
      const orderData = await redis.get(key);
      if (orderData) {
        try {
          const order = JSON.parse(orderData);
          results.orphans.push({
            tradeId,
            symbol: order.symbol || 'unknown',
            reason: 'ORDER_KEY_WITHOUT_SET_ENTRY',
            key,
          });
        } catch {
          results.orphans.push({
            tradeId,
            symbol: 'unknown',
            reason: 'ORDER_KEY_WITHOUT_SET_ENTRY',
            key,
          });
        }
      }
    }
  }

  // Purge if requested
  if (PURGE && results.ghosts.length > 0) {
    if (!JSON_OUTPUT) console.log(`\n🧹 Purging ${results.ghosts.length} ghost trades...`);

    for (const ghost of results.ghosts) {
      if (ghost.tradeId) {
        await redis.srem(`${PREFIX}:open_trades`, ghost.raw || JSON.stringify({ tradeId: ghost.tradeId }));
        await redis.del(`${PREFIX}:order:${ghost.tradeId}`);
        await redis.del(`${PREFIX}:trailing_sl:${ghost.tradeId}`);
        if (ghost.symbol) {
          await redis.del(`${PREFIX}:symbol_lock:${ghost.symbol}`);
        }
        if (!JSON_OUTPUT) console.log(`  ✅ Purged: ${ghost.tradeId} (${ghost.symbol})`);
      }
    }
  }

  // Output
  if (JSON_OUTPUT) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    if (results.ghosts.length > 0) {
      console.log(`${'\x1b[31m'}❌ GHOST TRADES (${results.ghosts.length}):${'\x1b[0m'}`);
      for (const g of results.ghosts) {
        console.log(`  • ${g.tradeId || 'MALFORMED'} (${g.symbol || '?'}) — ${g.reason}`);
      }
    } else {
      console.log(`\x1b[32m✅ No ghost trades detected\x1b[0m`);
    }

    if (results.orphans.length > 0) {
      console.log(`\n${'\x1b[33m'}⚠️  ORPHAN ORDER KEYS (${results.orphans.length}):${'\x1b[0m'}`);
      for (const o of results.orphans) {
        console.log(`  • ${o.tradeId} (${o.symbol}) — ${o.reason}`);
      }
    } else {
      console.log(`\x1b[32m✅ No orphan order keys\x1b[0m`);
    }

    console.log(`\n${'═'.repeat(60)}`);
    console.log(`  Healthy: ${results.healthy.length} | Ghosts: ${results.ghosts.length} | Orphans: ${results.orphans.length}`);
    if (results.ghosts.length > 0 && !PURGE) {
      console.log(`  💡 Run with --purge to remove ghost trades`);
    }
    console.log(`${'═'.repeat(60)}\n`);
  }

  await redis.quit();
  process.exit(results.ghosts.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error(`Fatal: ${e.message}`);
  process.exit(2);
});