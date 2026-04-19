const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const RISK_LEVELS = [0.015, 0.02, 0.025, 0.03];
const MAX_LEVERAGE = 10;
const WIN_RATE = 0.70;
const MONTE_CARLO_RUNS = 5;

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT', 'NGL'];

function getLeverage(symbol) {
  return COMMODITY_FUTURES.some(c => symbol.includes(c)) ? MAX_LEVERAGE : 1;
}

function seededRandom(seed) {
  return () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
}

async function runSimulation(riskPct, seed = null) {
  const signals = await redis.keys("signal_entry:*");
  let totalTrades = 0;
  let totalPnL = 0;
  let capital = 1000;
  let wins = 0;
  let losses = 0;
  const random = seed !== null ? seededRandom(seed) : Math.random;

  for (const key of signals) {
    const symbol = key.split(':')[1];
    const entry = parseFloat(await redis.get(key));
    const target = parseFloat(await redis.get(`signal_target:${symbol}`));
    const sl = parseFloat(await redis.get(`signal_sl:${symbol}`));

    if (!entry || !target || !sl || entry <= 0) continue;

    totalTrades++;

    const riskAmount = capital * riskPct;
    const distanceToSL = Math.abs(entry - sl);
    const leverage = getLeverage(symbol);
    const positionSize = (riskAmount * leverage) / (distanceToSL / entry);

    const hitTarget = random() < WIN_RATE;
    const reward = Math.abs(target - entry) / entry;
    const risk = distanceToSL / entry;
    const rr = risk > 0 ? reward / risk : 1;
    const pnl = hitTarget ? riskAmount * rr : -riskAmount;

    if (hitTarget) wins++;
    else losses++;

    capital += pnl;
    totalPnL += pnl;
  }

  return {
    trades: totalTrades,
    wins,
    losses,
    winRate: totalTrades > 0 ? (wins / totalTrades * 100).toFixed(1) : 0,
    capital: parseFloat(capital.toFixed(2)),
    pnl: parseFloat(totalPnL.toFixed(2)),
    rendimiento: parseFloat((totalPnL / 1000 * 100).toFixed(2))
  };
}

async function runFullSuite() {
  console.log("🔥 ULTIMATE GLOBAL PREDATOR SWARM V10.0 - SUITE DE RIESGO");
  console.log("Runs: " + MONTE_CARLO_RUNS + " | Win rate: " + (WIN_RATE * 100) + "%");
  console.log("=".repeat(70));

  console.log("\n📊 CURVA RIESGO-RETORNO\n");

  const results = [];
  for (const riskPct of RISK_LEVELS) {
    let capitalTotal = 0;
    let pnlTotal = 0;
    let winsTotal = 0;
    let tradesTotal = 0;

    for (let i = 0; i < MONTE_CARLO_RUNS; i++) {
      const result = await runSimulation(riskPct, i + 1);
      capitalTotal += result.capital;
      pnlTotal += result.pnl;
      winsTotal += result.wins;
      tradesTotal += result.trades;
    }

    const avgCapital = (capitalTotal / MONTE_CARLO_RUNS).toFixed(2);
    const avgPnL = (pnlTotal / MONTE_CARLO_RUNS).toFixed(2);
    const avgRend = ((parseFloat(avgPnL) / 1000) * 100).toFixed(2);
    const avgWR = (winsTotal / tradesTotal * 100).toFixed(1);

    results.push({ risk: riskPct * 100, capital: avgCapital, pnl: avgPnL, rendimiento: avgRend, winRate: avgWR });
    console.log(`  [${(riskPct * 100).toFixed(1)}%] Capital: $${avgCapital} | P&L: +$${avgPnL} | Rend: +${avgRend}% | WR: ${avgWR}%`);
  }

  console.log("\n" + "=".repeat(70));
  console.log("📊 TABLA COMPARATIVA");
  console.log("=".repeat(70));
  console.log("Riesgo | Capital Promedio | P&L Promedio | Rendimiento | Win Rate");
  console.log("-".repeat(70));
  for (const r of results) {
    console.log(`${r.risk.toFixed(1).padStart(6)}% | $${r.capital.padStart(14)} | +$${r.pnl.padStart(11)} | +${r.rendimiento.padStart(9)}% | ${r.winRate}%`);
  }

  const best = results.reduce((a, b) => (parseFloat(a.capital) > parseFloat(b.capital) ? a : b));
  console.log("\n" + "=".repeat(70));
  console.log("✅ MEJOR OPCIÓN: " + best.risk + "% - Capital promedio: $" + best.capital);
  console.log("=".repeat(70));
}

runFullSuite().then(() => redis.quit());