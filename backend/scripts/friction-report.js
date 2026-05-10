#!/usr/bin/env node
/**
 * EtherAI v7.1 - REPORTE DE FRICCIÓN FORENSE
 * Muestra el impacto real de comisiones y slippage en LIVE
 */

import Redis from 'ioredis';
import chalk from 'chalk';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });
const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();

async function main() {
  console.clear();
  console.log(chalk.cyan.bold('╔══════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan.bold('║       REPORTE DE FRICCIÓN FORENSE - ETHERAI v7.1              ║'));
  console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════════════════════╝'));
  console.log('');

  await redis.connect();

  // Extraer orders con fees
  let cursor = '0';
  let totalFees = 0;
  let totalSlippage = 0;
  let totalPnLRaw = 0;
  let totalPnLNet = 0;
  let liveOrders = 0;

  do {
    const [newCursor, keys] = await redis.scan(cursor, 'MATCH', `executor:${MODE_PREFIX}:order:*`, 'COUNT', 100);
    cursor = newCursor;
    
    for (const key of keys) {
      try {
        const data = await redis.get(key);
        const order = JSON.parse(data);
        if (order.executionMode === 'LIVE') {
          liveOrders++;
          totalFees += parseFloat(order.entryFee) || 0;
          totalSlippage += order.rawEntryPrice 
            ? Math.abs(parseFloat(order.entryPrice) - parseFloat(order.rawEntryPrice)) * parseFloat(order.size)
            : 0;
        }
      } catch {}
    }
  } while (cursor !== '0');

  // Extraer receipts con PnL
  cursor = '0';
  let receipts = 0;
  
  do {
    const [newCursor, keys] = await redis.scan(cursor, 'MATCH', 'audit:trade_history:live', 'COUNT', 50);
    cursor = newCursor;
    
    for (const key of keys) {
      try {
        const data = await redis.lrange(key, 0, 49);
        for (const receipt of data) {
          try {
            const r = JSON.parse(receipt);
            receipts++;
            totalPnLRaw += parseFloat(r.pnlAbsoluteRaw) || 0;
            totalPnLNet += parseFloat(r.pnlAbsolute) || 0;
            totalFees += parseFloat(r.feesSimulated) || 0;
          } catch {}
        }
      } catch {}
    }
  } while (cursor !== '0');

  console.log(chalk.white.bold('📊 IMPACTO DE FRICCIÓN'));
  console.log(chalk.gray('─'.repeat(62)));
  console.log('');
  console.log(chalk.white(`  Órdenes LIVE abiertas: ${liveOrders}`));
  console.log(chalk.white(`  Trades cerradas: ${receipts}`));
  console.log('');
  console.log(chalk.yellow('  ━━ COMISIONES ━━'));
  console.log(chalk.white(`    Total fees (0.2% por trade): $${totalFees.toFixed(4)}`));
  console.log('');
  console.log(chalk.yellow('  ━━ SLIPPAGE ━━'));
  console.log(chalk.white(`    Total slippage: $${totalSlippage.toFixed(4)}`));
  console.log('');
  console.log(chalk.yellow('  ━━ PnL COMPARADO ━━'));
  console.log(chalk.white(`    PnL bruto (sin fricción): $${totalPnLRaw.toFixed(4)}`));
  console.log(chalk.cyan(`    PnL neto (con fricción): $${totalPnLNet.toFixed(4)}`));
  const diff = totalPnLNet - totalPnLRaw;
  console.log(chalk.red(`    Diferencia: $${diff.toFixed(4)}`) + (diff < 0 ? ' (pérdida por fricción)' : ' (ganancia)'));
  console.log('');
  
  // Comparación teórica
  console.log(chalk.gray('─'.repeat(62)));
  console.log(chalk.white.bold('  ANÁLISIS:'));
  if (totalFees + totalSlippage > 0) {
    const costPerTrade = (totalFees + totalSlippage) / (liveOrders + receipts);
    console.log(chalk.white(`    Costo por trade: $${costPerTrade.toFixed(4)}`));
    console.log(chalk.white(`    Equivale a: ${(costPerTrade / 100 * 100).toFixed(2)}% del capital`));
  }
  console.log('');
  
  console.log(chalk.green('✅ Reporte generado'));

  await redis.quit();
  process.exit(0);
}

main();