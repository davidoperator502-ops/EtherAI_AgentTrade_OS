const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  totalCapital: 10000,
  targetWeights: {},
  minWeight: 0.05,
  maxWeight: 0.25,
  rebalanceThreshold: 0.05,
  autoRebalance: true,
  checkInterval: 300000
};

const SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT',
  'XRPUSDT', 'AVAXUSDT', 'LINKUSDT', 'DOTUSDT', 'MATICUSDT'
];

class PortfolioRebalancer {
  constructor() {
    this.targetWeights = {};
    this.positions = {};
    this.balance = CONFIG.totalCapital;
  }

  initializeWeights() {
    for (const sym of SYMBOLS) {
      this.targetWeights[sym] = 1 / SYMBOLS.length;
    }
  }

  calculateCurrentWeights(prices) {
    const currentWeights = {};
    let totalValue = 0;

    for (const [symbol, pos] of Object.entries(this.positions)) {
      const price = prices[symbol] || 1000;
      const value = pos.qty * price;
      currentWeights[symbol] = value;
      totalValue += value;
    }

    if (totalValue === 0) {
      this.initializeWeights();
      return this.targetWeights;
    }

    for (const symbol of Object.keys(currentWeights)) {
      currentWeights[symbol] /= totalValue;
    }

    return currentWeights;
  }

  calculateRebalanceActions(currentWeights, prices) {
    const actions = [];
    const totalValue = Object.entries(this.positions).reduce((sum, [s, p]) => {
      return sum + (p.qty * (prices[s] || 1000));
    }, 0);

    for (const [symbol, targetWeight] of Object.entries(this.targetWeights)) {
      const currentWeight = currentWeights[symbol] || 0;
      const diff = targetWeight - currentWeight;

      if (Math.abs(diff) > CONFIG.rebalanceThreshold) {
        const dollarDiff = diff * totalValue;
        const price = prices[symbol] || 1000;
        const qtyDiff = dollarDiff / price;

        if (qtyDiff > 0.01) {
          actions.push({
            action: 'BUY',
            symbol,
            qty: qtyDiff,
            reason: `${(diff * 100).toFixed(1)}% sobre peso objetivo`,
            priority: Math.abs(diff)
          });
        } else if (qtyDiff < -0.01) {
          actions.push({
            action: 'SELL',
            symbol,
            qty: Math.abs(qtyDiff),
            reason: `${(diff * 100).toFixed(1)}% bajo peso objetivo`,
            priority: Math.abs(diff)
          });
        }
      }
    }

    return actions.sort((a, b) => b.priority - a.priority);
  }

  async executeRebalance(actions, prices) {
    console.log('\n🔄 EJECUTANDO REBALANCE...');

    let trades = 0;

    for (const action of actions.slice(0, 5)) {
      const price = prices[action.symbol] || 1000;
      const value = action.qty * price;

      if (!this.positions[action.symbol]) {
        this.positions[action.symbol] = { qty: 0, avgPrice: 0 };
      }

      const pos = this.positions[action.symbol];

      if (action.action === 'BUY') {
        const newQty = pos.qty + action.qty;
        pos.avgPrice = (pos.qty * pos.avgPrice + action.qty * price) / newQty;
        pos.qty = newQty;
        console.log(`  ✅ BUY ${action.qty.toFixed(4)} ${action.symbol} @ $${price.toFixed(2)} (${action.reason})`);
        trades++;
      } else if (action.action === 'SELL') {
        const sellQty = Math.min(action.qty, pos.qty);
        pos.qty -= sellQty;
        console.log(`  🔻 SELL ${sellQty.toFixed(4)} ${action.symbol} @ $${price.toFixed(2)} (${action.reason})`);
        trades++;
      }
    }

    console.log('\n📊 Posiciones después del rebalance:');
    for (const [symbol, pos] of Object.entries(this.positions)) {
      if (pos.qty > 0) {
        const price = prices[symbol] || 1000;
        const value = pos.qty * price;
        const weight = value / CONFIG.totalCapital * 100;
        console.log(`   ${symbol.padEnd(10)}: ${pos.qty.toFixed(4)} ($ ${value.toFixed(0)}) - ${weight.toFixed(1)}%`);
      }
    }

    return trades;
  }

  async optimizeWeights(performance) {
    console.log('\n🧮 OPTIMIZANDO PESOS...');

    const sortedSymbols = Object.entries(performance)
      .sort((a, b) => b[1] - a[1]);

    let totalScore = sortedSymbols.reduce((sum, [, score]) => sum + Math.max(score, 0.1), 0);

    for (let i = 0; i < sortedSymbols.length; i++) {
      const [symbol, score] = sortedSymbols[i];
      const baseWeight = 1 / sortedSymbols.length;
      const performanceFactor = score / totalScore;
      const adjustedWeight = Math.min(
        Math.max(baseWeight * (1 + performanceFactor * 0.5), CONFIG.minWeight),
        CONFIG.maxWeight
      );
      this.targetWeights[symbol] = adjustedWeight;
    }

    console.log('\n📊 Pesos optimizados:');
    for (const [symbol, weight] of Object.entries(this.targetWeights)) {
      console.log(`   ${symbol.padEnd(10)}: ${(weight * 100).toFixed(1)}%`);
    }
  }

  async getStatus(prices) {
    const currentWeights = this.calculateCurrentWeights(prices);
    const totalValue = Object.entries(this.positions).reduce((sum, [s, p]) => {
      return sum + (p.qty * (prices[s] || 1000));
    }, 0);

    return {
      totalValue,
      positions: Object.keys(this.positions).length,
      targetWeights: this.targetWeights,
      currentWeights,
      drift: Object.entries(currentWeights).reduce((sum, [s, w]) => {
        return sum + Math.abs(w - (this.targetWeights[s] || 0));
      }, 0)
    };
  }
}

async function runPortfolioRebalancer() {
  console.log('⚖️ PREDATOR V10.0 - PORTFOLIO REBALANCER');
  console.log('============================================================\n');

  const rebalancer = new PortfolioRebalancer();
  rebalancer.initializeWeights();

  const prices = {};
  for (const sym of SYMBOLS) {
    prices[sym] = 1000 + Math.random() * 50000;
  }

  rebalancer.positions = {
    BTCUSDT: { qty: 0.1, avgPrice: 45000 },
    ETHUSDT: { qty: 2, avgPrice: 2500 },
    SOLUSDT: { qty: 50, avgPrice: 100 },
    ADAUSDT: { qty: 1000, avgPrice: 0.5 }
  };

  console.log('📊 Estado inicial:');
  for (const [symbol, pos] of Object.entries(rebalancer.positions)) {
    const value = pos.qty * prices[symbol];
    console.log(`   ${symbol.padEnd(10)}: ${pos.qty.toFixed(4)} units ($ ${value.toFixed(0)})`);
  }

  const current = rebalancer.calculateCurrentWeights(prices);
  const actions = rebalancer.calculateRebalanceActions(current, prices);

  if (actions.length > 0) {
    await rebalancer.executeRebalance(actions, prices);
  } else {
    console.log('\n✅ Portfolio balanceado - no hay acciones necesarias');
  }

  const performance = {
    BTCUSDT: 1.2,
    ETHUSDT: 1.1,
    SOLUSDT: 0.9,
    ADAUSDT: 0.85,
    XRPUSDT: 0.95
  };

  await rebalancer.optimizeWeights(performance);

  const status = await rebalancer.getStatus(prices);
  console.log('\n📊 Estado final:');
  console.log('   Valor total: $' + status.totalValue.toFixed(0));
  console.log('   Posiciones: ' + status.positions);
  console.log('   Drift: ' + (status.drift * 100).toFixed(1) + '%');

  console.log('\n✅ REBALANCER COMPLETADO');

  await redis.set('predator:rebalancer:weights', JSON.stringify(rebalancer.targetWeights));
}

runPortfolioRebalancer().then(() => redis.quit()).catch(console.error);