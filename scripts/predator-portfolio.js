const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const PREDATOR_KEY = 'predator:v10:';

const CONFIG = {
  totalCapital: 10000,
  maxPositions: 8,
  minAllocation: 0.08,
  maxAllocation: 0.25
};

async function runPortfolioOptimizer() {
  console.log('🎯 PREDATOR V10.0 - PORTFOLIO OPTIMIZER');
  console.log('============================================================');
  
  const topsStr = await redis.get(PREDATOR_KEY + 'tops');
  if (!topsStr) {
    console.log('⚠️ No hay datos. Ejecuta predator-live-monitor.js primero');
    return;
  }
  
  const rawData = JSON.parse(topsStr);
  
  const validData = rawData
    .filter(([_, data]) => data && typeof data === 'object' && data.pnl !== undefined)
    .map(([symbol, data]) => ({
      symbol,
      trades: data.trades || 1,
      wins: data.wins || 0,
      pnl: data.pnl || 0
    }))
    .filter(d => d.trades > 0)
    .sort((a, b) => b.pnl - a.pnl);
  
  console.log('\n📊 Activos válidos: ' + validData.length);
  
  const totalScore = validData.reduce((sum, d) => sum + (d.trades > 0 ? d.wins / d.trades : 0.5) * (1 + d.pnl / 10000), 0);
  
  console.log('\n🎯 ASIGNACIÓN ÓPTIMA ($' + CONFIG.totalCapital.toLocaleString() + '):');
  console.log('-'.repeat(70));
  console.log('#   │ SÍMBOLO       │ TRADES │ WIN RATE │    P&L    │ PESO │ ASIGNADO');
  console.log('├───┼──────────────┼────────┼──────────┼──────────┼──────┼──────────┤');
  
  const allocations = [];
  
  for (let i = 0; i < Math.min(validData.length, CONFIG.maxPositions); i++) {
    const d = validData[i];
    const winRate = d.trades > 0 ? d.wins / d.trades : 0.5;
    const score = winRate * (1 + d.pnl / 10000);
    const weight = Math.min(Math.max(score / totalScore, CONFIG.minAllocation), CONFIG.maxAllocation);
    const allocated = CONFIG.totalCapital * weight;
    
    allocations.push({
      symbol: d.symbol,
      trades: d.trades,
      winRate: winRate * 100,
      pnl: d.pnl,
      weight: weight * 100,
      allocated
    });
    
    console.log(
      ' ' + (i + 1).toString().padStart(2) + ' │ ' + 
      d.symbol.padEnd(11) + ' │ ' + 
      d.trades.toString().padStart(7) + ' │ ' + 
      (winRate * 100).toFixed(0).padStart(7) + '% │ $' + 
      d.pnl.toFixed(0).padStart(8) + ' │' + 
      (weight * 100).toFixed(1).padStart(5) + '% │ $' + 
      allocated.toFixed(0).padStart(7)
    );
  }
  
  const totalAllocated = allocations.reduce((sum, a) => sum + a.allocated, 0);
  const weightedWR = allocations.reduce((sum, a) => sum + a.winRate * a.weight, 0) / allocations.reduce((sum, a) => sum + a.weight, 0);
  const expectedReturn = allocations.reduce((sum, a) => sum + (a.pnl / d.trades || 0) * a.weight / 100, 0);
  
  console.log('\n📊 RESUMEN DEL PORTFOLIO:');
  console.log('='.repeat(70));
  console.log('  Capital total:    $' + totalAllocated.toFixed(0) + ' / $' + CONFIG.totalCapital);
  console.log('  Win rate medio:   ' + weightedWR.toFixed(1) + '%');
  console.log('  Posiciones:      ' + allocations.length);
  console.log('  Diversificación:' + (allocations.length / CONFIG.maxPositions * 100).toFixed(0) + '%');
  
  await redis.set('predator:portfolio:allocations', JSON.stringify(allocations));
  
  console.log('\n✅ Portfolio optimizado y guardado en Redis');
}

runPortfolioOptimizer()
  .then(() => redis.quit())
  .catch(console.error);