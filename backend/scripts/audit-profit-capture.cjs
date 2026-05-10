#!/usr/bin/env node

const Redis = require('ioredis');
const Table = require('cli-table3');

const DEFAULT_LEVERAGE = 3;
const CHOKE_THRESHOLD = 1.5;
const LIVEFIRE_PENDING_KEY = 'livefire:pending_trades';

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
};

function resolveSide(trade) {
  if (trade.side === 'LONG' || trade.side === 'SHORT') return trade.side;
  if (trade.direction === 'buy') return 'LONG';
  if (trade.direction === 'sell') return 'SHORT';
  return null;
}

function calcPnLLevered(side, entry, current, leverage) {
  if (side === 'LONG') return ((current - entry) / entry) * leverage * 100;
  return ((entry - current) / entry) * leverage * 100;
}

function calcChokeDistance(side, current, sl) {
  if (!sl || sl <= 0 || !current || current <= 0) return null;
  if (side === 'LONG') return ((current - sl) / current) * 100;
  return ((sl - current) / current) * 100;
}

function assetShort(symbol) {
  return (symbol || '').replace('USDT', '').replace('USD', '');
}

async function main() {
  const redis = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });
  await redis.connect();

  let exitCode = 0;
  try {
    const raw = await redis.lrange(LIVEFIRE_PENDING_KEY, 0, -1);

    if (!raw || raw.length === 0) {
      console.log(`\n${colors.yellow}⚠️  Sin posiciones activas en ${LIVEFIRE_PENDING_KEY}${colors.reset}\n`);
      process.exit(0);
    }

    const trades = [];
    const skipped = [];

    for (const entry of raw) {
      try {
        const t = JSON.parse(entry);
        const side = resolveSide(t);
        if (!side) {
          skipped.push({ symbol: t.symbol || '?', reason: 'side/direction missing' });
          continue;
        }

        const entryPrice = parseFloat(t.entryPrice || t.entry);
        if (!(entryPrice > 0)) {
          skipped.push({ symbol: t.symbol || '?', reason: 'entryPrice missing or invalid' });
          continue;
        }

        const leverage = parseInt(t.leverage) || DEFAULT_LEVERAGE;
        const symbol = t.symbol;

        const currentPrice = parseFloat(await redis.get(`current_price:${symbol}`));
        if (!(currentPrice > 0)) {
          skipped.push({ symbol, reason: 'current_price missing' });
          continue;
        }

        let signalSl = parseFloat(await redis.get(`signal_sl:${symbol}`));
        if (!(signalSl > 0)) signalSl = parseFloat(t.stopLoss);

        const livePnL = calcPnLLevered(side, entryPrice, currentPrice, leverage);
        const maxPnLMem = Math.max(t.maxPnLReached || 0, livePnL);

        const chokeDist = calcChokeDistance(side, currentPrice, signalSl);
        const isChoking = chokeDist !== null && chokeDist < CHOKE_THRESHOLD;

        trades.push({
          symbol,
          asset: assetShort(symbol),
          side,
          entryPrice,
          currentPrice,
          leverage,
          signalSl,
          livePnL,
          maxPnLMem,
          chokeDist,
          isChoking,
        });
      } catch (e) {
        skipped.push({ symbol: 'parse-error', reason: e.message });
      }
    }

    console.log(`\n${colors.cyan}╔══════════════════════════════════════════════════════════════════════════════╗`);
    console.log(`║  ${colors.bright}PROFIT CAPTURE SCANNER ${colors.reset}${colors.cyan}— ANÁLISIS DE ESTRANGULAMIENTO NEURO-CHOKEHOLD          ║`);
    console.log(`╚══════════════════════════════════════════════════════════════════════════════╝${colors.reset}\n`);

    const table = new Table({
      head: [
        `${colors.bright}Asset${colors.reset}`,
        `${colors.bright}Side${colors.reset}`,
        `${colors.bright}Live PnL%${colors.reset}`,
        `${colors.bright}Max PnL Mem.${colors.reset}`,
        `${colors.bright}Dist. SL%${colors.reset}`,
        `${colors.bright}Trailing${colors.reset}`,
      ],
      style: { head: [], border: ['cyan'] },
      colWidths: [14, 8, 14, 16, 14, 22],
    });

    for (const tr of trades) {
      const pnlColor = tr.livePnL >= 0 ? colors.green : colors.red;
      const pnlStr = `${tr.livePnL >= 0 ? '+' : ''}${tr.livePnL.toFixed(2)}%`;

      const maxStr = `+${tr.maxPnLMem.toFixed(2)}%`;

      let chokeStr;
      if (tr.chokeDist !== null) {
        chokeStr = tr.chokeDist.toFixed(2) + '%';
      } else {
        chokeStr = 'N/A';
      }

      const isActive = tr.isChoking;
      const chokeDisplay = isActive
        ? `${colors.red}${colors.bright}${chokeStr}${colors.reset}`
        : `${colors.yellow}${chokeStr}${colors.reset}`;

      const statusDisplay = isActive
        ? `${colors.red}${colors.bright}🔒 ESTRANGULANDO${colors.reset}`
        : `${colors.green}🔄 RASTREANDO${colors.reset}`;

      const sideDisplay = tr.side === 'LONG'
        ? `${colors.green}${colors.bright}LONG ${colors.reset}`
        : `${colors.red}${colors.bright}SHORT${colors.reset}`;

      table.push([
        tr.asset,
        sideDisplay,
        `${pnlColor}${pnlStr}${colors.reset}`,
        `${colors.cyan}${maxStr}${colors.reset}`,
        chokeDisplay,
        statusDisplay,
      ]);
    }

    console.log(table.toString());

    const choking = trades.filter(t => t.isChoking).length;
    const avgChoke = trades
      .filter(t => t.chokeDist !== null)
      .reduce((sum, t, _, arr) => sum + (t.chokeDist / arr.length), 0);

    const totalPnl = trades.reduce((sum, t) => sum + t.livePnL, 0);
    const avgPnl = totalPnl / trades.length;

    console.log(`\n${colors.cyan}═══════════════════════  R E S U M E N  ═══════════════════════${colors.reset}`);
    console.log(`  ${colors.bright}Total posiciones:${colors.reset}       ${trades.length}`);
    console.log(`  ${colors.bright}ESTRANGULANDO:${colors.reset}           ${choking > 0 ? colors.red : colors.green}${choking}${colors.reset} / ${trades.length}`);
    console.log(`  ${colors.bright}Choke medio:${colors.reset}             ${avgChoke >= 0 ? colors.yellow : colors.red}${avgChoke.toFixed(2)}%${colors.reset}`);
    console.log(`  ${colors.bright}PnL Promedio (apalancado):${colors.reset} ${avgPnl >= 0 ? colors.green : colors.red}${avgPnl >= 0 ? '+' : ''}${avgPnl.toFixed(2)}%${colors.reset}`);
    console.log(`  ${colors.bright}PnL Total (apalancado):${colors.reset}   ${totalPnl >= 0 ? colors.green : colors.red}${totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}%${colors.reset}`);

    if (skipped.length > 0) {
      console.log(`\n${colors.yellow}⚠️  Omitidos: ${skipped.length}${colors.reset}`);
      for (const s of skipped) {
        console.log(`    ${colors.dim}${s.symbol}: ${s.reason}${colors.reset}`);
      }
    }

    console.log();
  } catch (err) {
    console.error(`${colors.red}❌ Error fatal: ${err.message}${colors.reset}`);
    exitCode = 1;
  } finally {
    await redis.quit();
    process.exit(exitCode);
  }
}

main();
