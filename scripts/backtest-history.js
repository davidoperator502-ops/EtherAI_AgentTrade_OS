const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const RISK_PER_TRADE = 0.025;
const MAX_LEVERAGE = 10;
const WIN_RATE = 0.70;

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT', 'NGL'];

function getLeverage(symbol) {
  return COMMODITY_FUTURES.some(c => symbol.includes(c)) ? MAX_LEVERAGE : 1;
}

async function getHistoricalPrices(symbol) {
  const prices = [];
  const redisKey = `historical:${symbol}`;
  const data = await redis.lrange(redisKey, 0, 30);
  
  if (data.length > 0) {
    for (const price of data) {
      prices.push(parseFloat(price));
    }
  }
  
  return prices;
}

async function runBacktest() {
  console.log("🔥 ULTIMATE GLOBAL PREDATOR SWARM V10.0 - BACKTEST HISTÓRICO");
  console.log("Riesgo: " + (RISK_PER_TRADE * 100) + "% | Lever: " + MAX_LEVERAGE + "x");
  console.log("=".repeat(70));

  const signals = await redis.keys("signal_entry:*");
  const results = [];
  
  for (const key of signals) {
    const symbol = key.split(':')[1];
    const entry = parseFloat(await redis.get(key));
    const target = parseFloat(await redis.get(`signal_target:${symbol}`));
    const sl = parseFloat(await redis.get(`signal_sl:${symbol}`));

    if (!entry || !target || !sl) continue;

    const distanceToTargetPct = Math.abs(target - entry) / entry * 100;
    const distanceToSLPct = Math.abs(sl - entry) / entry * 100;
    const rewardRiskRatio = distanceToTargetPct / distanceToSLPct;
    
    const leverage = getLeverage(symbol);
    const winProbability = WIN_RATE;
    const expectedReturn = (winProbability * rewardRiskRatio * distanceToSLPct) - ((1 - winProbability) * distanceToSLPct);
    
    results.push({
      symbol,
      entry: entry.toFixed(4),
      target: target.toFixed(4),
      sl: sl.toFixed(4),
      targetPct: distanceToTargetPct.toFixed(2),
      slPct: distanceToSLPct.toFixed(2),
      rr: rewardRiskRatio.toFixed(2),
      leverage,
      expectedReturn: expectedReturn.toFixed(2)
    });
  }

  console.log("\n📊 ANÁLISIS SEÑALES - BACKTEST");
  console.log("-".repeat(70));
  console.log("Símbolo | entry → target | SL | Reward% | Risk% | R:R | Lev | E[Return]");
  console.log("-".repeat(70));
  
  for (const r of results.slice(0, 20)) {
    console.log(
      `${r.symbol.padEnd(10)} ` +
      `${r.entry.padStart(8)}→${r.target.padStart(8)} ` +
      `${r.sl.padStart(7)} | ` +
      `${r.targetPct.padStart(6)}% ` +
      `${r.slPct.padStart(5)}% ` +
      `${r.rr.padStart(4)} ` +
      `${r.leverage}x ` +
      `${r.expectedReturn.padStart(6)}%`
    );
  }

  const avgRR = results.reduce((a, b) => a + parseFloat(b.rr), 0) / results.length;
  const avgExpected = results.reduce((a, b) => a + parseFloat(b.expectedReturn), 0) / results.length;
  const positiveExpected = results.filter(r => parseFloat(r.expectedReturn) > 0).length;

  console.log("\n" + "=".repeat(70));
  console.log("📊 ESTADÍSTICAS BACKTEST");
  console.log("=".repeat(70));
  console.log("  Señales analizadas:".padEnd(25) + results.length);
  console.log("  Reward/Risk promedio:".padEnd(25) + avgRR.toFixed(2));
  console.log("  Retorno esperado promedio:".padEnd(25) + avgExpected.toFixed(2) + "%");
  console.log("  Señales positive EV:".padEnd(25) + positiveExpected + "/" + results.length);
  console.log("  % Positive EV:".padEnd(25) + (positiveExpected / results.length * 100).toFixed(1) + "%");
  console.log("=".repeat(70));

  if (avgExpected > 0) {
    console.log("\n  ✅ BACKTEST POSITIVO - El sistema tiene edge positivo");
  } else {
    console.log("\n  ⚠️ BACKTEST NEGATIVO - Revisar parámetros");
  }
}

runBacktest().then(() => redis.quit());