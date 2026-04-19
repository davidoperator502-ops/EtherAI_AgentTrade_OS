const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const DEFAULT_RISK = 0.015;
const RISK_LEVELS = [0.01, 0.015, 0.02, 0.025];
const MONTE_CARLO_RUNS = 10;

async function getSymbols() {
  const entries = await redis.keys("signal_entry:*");
  const symbols = new Set();
  for (const key of entries) {
    const symbol = key.split(':')[1];
    symbols.add(symbol);
  }
  return symbols;
}

async function simulateForRiskLevel(symbols, riskPct, seed = null) {
  let totalTrades = 0;
  let totalPnL = 0;
  let capital = 1000;
  let wins = 0;
  let losses = 0;

  const random = seed !== null 
    ? () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    : Math.random;

  for (const symbol of symbols) {
    const entry = parseFloat(await redis.get(`signal_entry:${symbol}`));
    const target = parseFloat(await redis.get(`signal_target:${symbol}`));
    const sl = parseFloat(await redis.get(`signal_sl:${symbol}`));
    const direction = await redis.get(`signal_direction:${symbol}`);

    if (!entry || !target || !sl || entry <= 0) continue;

    totalTrades++;

    const riskAmount = capital * riskPct;
    const distanceToSL = Math.abs(entry - sl);
    const reward = Math.abs(target - entry) / entry;
    const risk = distanceToSL / entry;
    const rr = risk > 0 ? reward / risk : 0;

    const hitTarget = random() < 0.68;
    const pnl = hitTarget 
      ? riskAmount * (rr > 0 ? rr : 1) 
      : -riskAmount;

    if (hitTarget) wins++;
    else losses++;

    capital += pnl;
    totalPnL += pnl;
  }

  const winRate = totalTrades > 0 ? (wins/totalTrades*100).toFixed(1) : 0;
  
  return {
    riskPct,
    totalTrades,
    wins,
    losses,
    winRate,
    capital: parseFloat(capital.toFixed(2)),
    pnl: parseFloat(totalPnL.toFixed(2)),
    rendimiento: parseFloat((totalPnL / 1000 * 100).toFixed(2))
  };
}

function calculateStats(results) {
  const capitals = results.map(r => r.capital);
  const pnls = results.map(r => r.pnl);
  const renders = results.map(r => r.rendimiento);
  const winRates = results.map(r => parseFloat(r.winRate));

  const avg = arr => (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2);
  const min = arr => Math.min(...arr).toFixed(2);
  const max = arr => Math.max(...arr).toFixed(2);

  return {
    capitalAvg: parseFloat(avg(capitals)),
    capitalMin: parseFloat(min(capitals)),
    capitalMax: parseFloat(max(capitals)),
    pnlAvg: parseFloat(avg(pnls)),
    rendimientoAvg: parseFloat(avg(renders)),
    winRateAvg: parseFloat(avg(winRates))
  };
}

async function runMonteCarlo(symbols, riskPct, runs = MONTE_CARLO_RUNS) {
  console.log(`\n🎲 EJECUTANDO MONTE CARLO (${runs} ejecuciones) para riesgo ${(riskPct*100).toFixed(1)}%...\n`);
  
  const results = [];
  for (let i = 0; i < runs; i++) {
    const seed = i + 1;
    const result = await simulateForRiskLevel(symbols, riskPct, seed);
    results.push(result);
  }

  const stats = calculateStats(results);
  
  console.log("─".repeat(60));
  console.log(`📊 MÉTRICAS PROMEDIO (${runs} ejecuciones)`);
  console.log("─".repeat(60));
  console.log(`  Capital Promedio:   $${stats.capitalAvg} (min: $${stats.capitalMin} - max: $${stats.capitalMax})`);
  console.log(`  P&L Promedio:       $${stats.pnlAvg} (min: $${Math.min(...results.map(r=>r.pnl)).toFixed(2)} - max: $${Math.max(...results.map(r=>r.pnl)).toFixed(2)})`);
  console.log(`  Rendimiento:        +${stats.rendimientoAvg}%`);
  console.log(`  Win Rate:           ${stats.winRateAvg}%`);
  
  return stats;
}

async function integrateHistoricalData() {
  console.log("\n📦 INTEGRACIÓN CON DATOS HISTÓRICOS");
  console.log("-".repeat(60));
  
  const historicalKeys = await redis.keys("trade_closed:*");
  const pnlKeys = await redis.keys("trade_pnl:*");
  const closedTimeKeys = await redis.keys("trade_closed_time:*");
  
  console.log(`  Keys trade_closed:*    ${historicalKeys.length}`);
  console.log(`  Keys trade_pnl:*      ${pnlKeys.length}`);
  console.log(`  Keys closed_time:*    ${closedTimeKeys.length}`);
  
  if (historicalKeys.length > 0 || pnlKeys.length > 0) {
    const totalHistoricalPnL = await Promise.all(
      pnlKeys.map(key => redis.get(key).then(v => parseFloat(v) || 0))
    );
    const sumHistorical = totalHistoricalPnL.reduce((a, b) => a + b, 0);
    console.log(`  P&L Histórico Total:  $${sumHistorical.toFixed(2)}`);
  }
  
  const signalKeys = await redis.keys("signal_entry:*");
  console.log(`  Señales activas:      ${signalKeys.length}`);
  
  console.log("\nℹ️  Para integrar datos históricos completos:");
  console.log("   1. Ejecutar backend para generar trades");
  console.log("   2. Los trades cerrados se almacenarán en Redis");
  console.log("   3. Este script podrá leer el historial real");
  
  return { historicalTrades: historicalKeys.length };
}

async function runFullSuite() {
  console.log("🔥 ETHERAI AGENTTRADE OS - SUITE COMPLETA + MONTE CARLO");
  console.log("Configuración: Riesgo DEFAULT: " + (DEFAULT_RISK*100) + "% | Runs: " + MONTE_CARLO_RUNS);
  console.log("Fecha: " + new Date().toLocaleString());
  console.log("=".repeat(70));

  const symbols = await getSymbols();
  console.log(`\n📊 Señales disponibles: ${symbols.size}`);

  console.log("\n" + "=".repeat(70));
  console.log("🧪 CURVA RIESGO-RETORNO (Suite Completa)");
  console.log("=".repeat(70));

  const suiteResults = [];
  for (const riskPct of RISK_LEVELS) {
    const result = await simulateForRiskLevel(symbols, riskPct);
    suiteResults.push(result);
    console.log(`  [${(riskPct*100).toFixed(1)}%] Capital: $${result.capital} | P&L: +$${result.pnl} | Rend: +${result.rendimiento}% | WR: ${result.winRate}%`);
  }

  console.log("\n" + "=".repeat(70));
  console.log("📊 TABLA COMPARATIVA");
  console.log("=".repeat(70));
  console.log("Riesgo | Capital | P&L | Rendimiento | Win Rate");
  console.log("-".repeat(70));
  for (const r of suiteResults) {
    console.log(`${(r.riskPct*100).toFixed(1).padStart(6)}% | $${r.capital.toFixed(2).padStart(9)} | +$${r.pnl.toFixed(2)} | +${r.rendimiento.toFixed(2)}% | ${r.winRate}%`);
  }

  const mcStats = await runMonteCarlo(symbols, DEFAULT_RISK, MONTE_CARLO_RUNS);
  
  await integrateHistoricalData();

  console.log("\n" + "=".repeat(70));
  console.log("📈 ANÁLISIS FINAL");
  console.log("=".repeat(70));
  console.log(`Riesgo predeterminado: ${(DEFAULT_RISK*100)}%`);
  console.log(`Monte Carlo (${MONTE_CARLO_RUNS} runs):`);
  console.log(`  → Capital promedio: $${mcStats.capitalAvg}`);
  console.log(`  → Rango: $${mcStats.capitalMin} - $${mcStats.capitalMax}`);
  console.log(`  → P&L promedio: +$${mcStats.pnlAvg}`);
  console.log(`  → Rendimiento: +${mcStats.rendimientoAvg}%`);

  console.log("\n" + "=".repeat(70));
  console.log("✅ PASOS 1-2 COMPLETADOS (Riesgo + Monte Carlo)");
  console.log("ℹ️  Paso 3: Integrar datos históricos (requiere ejecutar trades en vivo)");
  console.log("=".repeat(70));
}

runFullSuite().then(() => redis.quit());