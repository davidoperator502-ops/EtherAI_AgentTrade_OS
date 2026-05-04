#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// FEE INTELLIGENCE v11.4.0 — 7-Day Simulation Script
// Simulates the fee-viability filter and maker preference against historical
// trade data to project fee savings before live deployment.
//
// Usage:
//   node scripts/sim-fee-intelligence.cjs          # PAPER mode (default)
//   node scripts/sim-fee-intelligence.cjs --live   # LIVE mode
//   node scripts/sim-fee-intelligence.cjs --days 7 # Specify number of days
//   node scripts/sim-fee-intelligence.cjs --verbose # Show per-trade details
//
// Reads from: audit:trade_history:{mode}
// Writes: simulation report to console (no Redis writes)
// [LEY 1] Mode-aware: reads correct history key based on EXECUTOR_MODE
// ═══════════════════════════════════════════════════════════════════════════

const Redis = require('ioredis');
const path = require('path');

// Parse args
const args = process.argv.slice(2);
const IS_LIVE = args.includes('--live');
const VERBOSE = args.includes('--verbose');
const DAYS_ARG = args.indexOf('--days');
const SIMULATE_DAYS = DAYS_ARG >= 0 ? parseInt(args[DAYS_ARG + 1]) || 7 : 7;

const MODE = IS_LIVE ? 'live' : 'paper';
const HISTORY_KEY = `audit:trade_history:${MODE}`;

const FEE_TAKER = parseFloat(process.env.TRADE_FEE_TAKER) || 0.00055;
const FEE_MAKER = parseFloat(process.env.TRADE_FEE_MAKER) || 0.0002;
const MAX_LEVERAGE = parseInt(process.env.MAX_LEVERAGE) || 10;
const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD) || 50;

// Fee Intelligence thresholds (same as feeIntelligence.js)
const FEE_VIABILITY_MIN_MULTIPLIER = 3.0;
const MAKER_LIMIT_TIMEOUT_MS = 5000;

async function simulate() {
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    maxRetriesPerRequest: 3,
    lazyConnect: true
  });

  await redis.connect();
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  FEE INTELLIGENCE v11.4.0 — ${SIMULATE_DAYS}-Day Simulation`);
  console.log(`  Mode: ${MODE.toUpperCase()} | History Key: ${HISTORY_KEY}`);
  console.log(`  Taker: ${(FEE_TAKER * 100).toFixed(3)}% | Maker: ${(FEE_MAKER * 100).toFixed(3)}%`);
  console.log(`${'═'.repeat(70)}\n`);

  // Fetch trade history
  const historyRaw = await redis.lrange(HISTORY_KEY, 0, 999);
  if (!historyRaw || historyRaw.length === 0) {
    console.log('❌ No trade history found. Run the bot for a few days first.');
    await redis.quit();
    return;
  }

  const trades = historyRaw.map(h => { try { return JSON.parse(h); } catch (_) { return null; } }).filter(Boolean);
  const cutoffTime = Date.now() - (SIMULATE_DAYS * 86400000);
  const recentTrades = trades.filter(t => {
    const ts = t.timestamp || t.closedAt || t.openedAt || 0;
    return ts > cutoffTime;
  });

  console.log(`📊 Analyzing ${recentTrades.length} trades from last ${SIMULATE_DAYS} days\n`);

  // Simulate
  let totalTrades = recentTrades.length;
  let feeTrapVetoed = 0;
  let makerAttemtped = 0;
  let makerFilled = 0;
  let marketFallback = 0;
  let totalFeesOld = 0;
  let totalFeesNew = 0;
  let totalProfitOld = 0;
  let totalProfitNew = 0;
  let feeRatioSum = 0;
  let blacklistedSymbols = new Set();

  for (const trade of recentTrades) {
    const symbol = trade.symbol || trade.pair || 'UNKNOWN';
    const pnl = parseFloat(trade.pnl || trade.profit || 0);
    const size = parseFloat(trade.positionSizeUSD || trade.size || POSITION_SIZE_USD);
    const leverage = parseFloat(trade.leverage || MAX_LEVERAGE);
    const entryPrice = parseFloat(trade.entryPrice || trade.price || 100);
    const pnlPct = size > 0 ? (pnl / size) * 100 : 0;

    // Calculate current fees (taker round-trip)
    const feeTakerRoundTrip = size * leverage * FEE_TAKER * 2;
    const feeMakerRoundTrip = size * leverage * FEE_MAKER * 2;
    
    // Fee-Viability Check
    const projectedProfit = Math.abs(pnl); // What we actually made
    const feeRatio = feeTakerRoundTrip > 0 ? (projectedProfit / feeTakerRoundTrip) : Infinity;
    feeRatioSum += feeRatio;

    // Would this trade be vetoed by fee-viability filter?
    const minMultiplier = FEE_VIABILITY_MIN_MULTIPLIER;
    if (projectedProfit > 0 && feeRatio < minMultiplier) {
      feeTrapVetoed++;
      if (VERBOSE) {
        console.log(`  🚫 FEE-TRAP: ${symbol} | PnL: $${pnl.toFixed(2)} | Fees: $${feeTakerRoundTrip.toFixed(2)} | Ratio: ${feeRatio.toFixed(1)}x (need ${minMultiplier}x)`);
      }
      // Skip this trade in "new" calculation (it was vetoed)
      blacklistedSymbols.add(symbol);
      continue;
    }

    // Maker Preference Check (simplified)
    const savings = feeTakerRoundTrip - feeMakerRoundTrip;
    const isBetterAsMaker = savings > 0 && size > 50; // MIN_POSITION_FOR_MAKER
    let tradeFeeNew = feeTakerRoundTrip; // Default: taker

    if (isBetterAsMaker && pnl > 0) {
      // Assume ~30% of profitable low-vol trades could fill as maker
      const atm = trade.atr || 0;
      const price = entryPrice;
      const volRatio = atm > 0 && price > 0 ? (atm / price) : 1;
      
      if (volRatio < 0.05) {
        makerFilled++;
        tradeFeeNew = feeMakerRoundTrip; // Maker fill
      } else {
        marketFallback++;
      }
      makerAttemtped++;
    }

    totalFeesOld += feeTakerRoundTrip;
    totalFeesNew += tradeFeeNew;
    totalProfitOld += pnl;
    totalProfitNew += pnl - tradeFeeNew + feeTakerRoundTrip; // Recalculate with new fees
  }

  // Calculate adaptive fee multiplier (from history)
  const feeTrapCount = recentTrades.filter(t => {
    const pnl = Math.abs(parseFloat(t.pnl || t.profit || 0));
    const size = parseFloat(t.positionSizeUSD || t.size || POSITION_SIZE_USD);
    const leverage = parseFloat(t.leverage || MAX_LEVERAGE);
    const feeRoundTrip = size * leverage * FEE_TAKER * 2;
    return pnl > 0 && pnl < feeRoundTrip * 3;
  }).length;
  const trapRatio = recentTrades.length > 0 ? (feeTrapCount / recentTrades.length) : 0;
  const recommendedMultiplier = trapRatio > 0.3 ? 4.0 : trapRatio > 0.15 ? 3.5 : trapRatio < 0.05 ? 2.5 : 3.0;

  // Fee savings per symbol
  const symbolFeeStats = {};
  for (const trade of recentTrades) {
    const sym = trade.symbol || trade.pair || 'UNKNOWN';
    const pnl = parseFloat(trade.pnl || trade.profit || 0);
    const size = parseFloat(trade.positionSizeUSD || trade.size || POSITION_SIZE_USD);
    const leverage = parseFloat(trade.leverage || MAX_LEVERAGE);
    const feeTaker = size * leverage * FEE_TAKER * 2;
    const feeMaker = size * leverage * FEE_MAKER * 2;
    
    if (!symbolFeeStats[sym]) symbolFeeStats[sym] = { trades: 0, totalFees: 0, makerSavings: 0, pnl: 0 };
    symbolFeeStats[sym].trades++;
    symbolFeeStats[sym].totalFees += feeTaker;
    symbolFeeStats[sym].makerSavings += (feeTaker - feeMaker);
    symbolFeeStats[sym].pnl += pnl;
  }

  // Print Report
  console.log(`${'─'.repeat(70)}`);
  console.log(`  SIMULATION RESULTS (v11.4.0 Fee Intelligence)`);
  console.log(`${'─'.repeat(70)}\n`);
  
  console.log(`  📊 TRADE STATISTICS`);
  console.log(`     Total trades analyzed:     ${totalTrades}`);
  console.log(`     Fee-trap vetoed:           ${feeTrapVetoed} (${((feeTrapVetoed/totalTrades)*100).toFixed(1)}%)`);
  console.log(`     Maker preference attempts: ${makerAttemtped}`);
  console.log(`     Maker fills:              ${makerFilled} (${makerAttemtped > 0 ? ((makerFilled/makerAttemtped)*100).toFixed(1) : 0}%)`);
  console.log(`     Market fallbacks:          ${marketFallback}`);
  console.log(`\n  💰 FEE ANALYSIS`);
  console.log(`     Current fees (all taker):  $${totalFeesOld.toFixed(2)}`);
  console.log(`     Projected fees (mixed):    $${totalFeesNew.toFixed(2)}`);
  console.log(`     Fee savings:               $${(totalFeesOld - totalFeesNew).toFixed(2)} (${totalFeesOld > 0 ? (((totalFeesOld - totalFeesNew)/totalFeesOld)*100).toFixed(1) : 0}%)`);
  console.log(`     Avg fee ratio (PnL/Fees):  ${(totalTrades > 0 ? (feeRatioSum/totalTrades).toFixed(2) : 'N/A')}x`);
  console.log(`\n  🎯 SELF-LEARNING RECOMMENDATIONS`);
  console.log(`     Fee-viability trap ratio:  ${(trapRatio * 100).toFixed(1)}%`);
  console.log(`     Recommended multiplier:    ${recommendedMultiplier}x`);
  console.log(`     Blacklisted symbols:       ${[...blacklistedSymbols].join(', ') || 'None'}`);
  console.log(`\n  📈 PER-SYMBOL FEE BREAKDOWN (Top 10 by fee)`);
  
  const sortedSymbols = Object.entries(symbolFeeStats)
    .sort((a, b) => b[1].totalFees - a[1].totalFees)
    .slice(0, 10);

  console.log(`     ${'Symbol'.padEnd(12)} ${'Trades'.padEnd(8)} ${'Total Fees'.padEnd(13)} ${'Maker Savings'.padEnd(15)} ${'PnL'.padEnd(10)}`);
  console.log(`     ${'─'.repeat(58)}`);
  for (const [sym, stats] of sortedSymbols) {
    console.log(`     ${sym.padEnd(12)} ${String(stats.trades).padEnd(8)} $${stats.totalFees.toFixed(2).padEnd(11)} $${stats.makerSavings.toFixed(2).padEnd(13)} $${stats.pnl.toFixed(2).padEnd(8)}`);
  }

  console.log(`\n${'─'.repeat(70)}`);
  console.log(`  Fee Intelligence v11.4.0 Simulation Complete`);
  console.log(`  Run: node scripts/sim-fee-intelligence.cjs --live --verbose for detailed LIVE simulation`);
  console.log(`${'─'.repeat(70)}\n`);

  await redis.quit();
}

simulate().catch(err => {
  console.error('Simulation error:', err.message);
  process.exit(1);
});