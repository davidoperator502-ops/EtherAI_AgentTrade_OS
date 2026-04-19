const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  initialCapital: 1000,
  riskPerTrade: 0.025,
  maxLeverage: 10,
  targetWinRate: 0.70,
  minWinRate: 0.50,
  adaptationInterval: 25,
  maxDrawdown_pct: 0.12,
  historySize: 2000
};

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT'];
const ALL_SYMBOLS = [
  'BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','AVAXUSDT','LINKUSDT','TONUSDT','ADAUSDT','BNBUSDT',
  'NEARUSDT','DOTUSDT','MATICUSDT','SHIBUSDT','PEPEUSDT','WIFUSDT','INJUSDT','RNDRUSDT','ARBUSDT','SUIUSDT',
  'EURUSD','GBPUSD','USDJPY','AUDUSD','USDCAD','USDCHF','NZDUSD',
  'XAUUSD','XAGUSD','CL','WTI','COFFEE','KC',
  'SPX','NDX','DAX','FTSE','NIKKEI','HSI'
];

class NeuralPredictor {
  constructor() {
    this.weights = {};
    this.bias = 0.5;
    this.initializeWeights();
  }

  initializeWeights() {
    for (const sym of ALL_SYMBOLS) {
      this.weights[sym] = {
        buyStrength: 0.5 + Math.random() * 0.2,
        sellStrength: 0.5 + Math.random() * 0.2,
        volatility: Math.random() * 0.5,
        winRate: 0.5 + Math.random() * 0.2,
        totalTrades: 0,
        totalPnL: 0
      };
    }
  }

  predict(symbol, regime) {
    const w = this.weights[symbol] || { buyStrength: 0.5, sellStrength: 0.5, volatility: 0.5 };
    let prediction = 0.5;
    
    if (regime === 'trending_up') prediction = w.buyStrength * 0.8 + w.winRate * 0.2;
    else if (regime === 'trending_down') prediction = w.sellStrength * 0.8 + w.winRate * 0.2;
    else if (regime === 'volatile') prediction = w.volatility * w.winRate;
    else prediction = w.winRate;
    
    return Math.min(Math.max(prediction, 0.3), 0.9);
  }

  learn(symbol, direction, pnl, hitTarget) {
    if (!this.weights[symbol]) {
      this.weights[symbol] = { buyStrength: 0.5, sellStrength: 0.5, volatility: 0.5, winRate: 0.5, totalTrades: 0, totalPnL: 0 };
    }
    
    const w = this.weights[symbol];
    w.totalTrades++;
    w.totalPnL += pnl;
    
    const learningRate = 0.1;
    const feedback = hitTarget ? 1 : -1;
    
    if (direction === 'buy') {
      w.buyStrength = w.buyStrength * (1 - learningRate) + feedback * learningRate;
    } else {
      w.sellStrength = w.sellStrength * (1 - learningRate) + feedback * learningRate;
    }
    
    w.winRate = w.totalTrades > 5 ? (w.totalTrades - w.totalPnL / Math.abs(w.totalPnL + 1) * w.totalTrades / 2) / w.totalTrades : 0.5;
    w.buyStrength = Math.min(Math.max(w.buyStrength, 0.1), 0.9);
    w.sellStrength = Math.min(Math.max(w.sellStrength, 0.1), 0.9);
  }

  getTopSymbols(count = 10) {
    return Object.entries(this.weights)
      .filter(([k]) => ALL_SYMBOLS.includes(k))
      .filter(([_, v]) => v.totalTrades >= 3)
      .sort((a, b) => b[1].totalPnL - a[1].totalPnL)
      .slice(0, count);
  }
}

class PaperTradingEngine {
  constructor(neuralNet) {
    this.neuralNet = neuralNet;
    this.capital = CONFIG.initialCapital;
    this.peakCapital = CONFIG.initialCapital;
    this.stats = {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      bySymbol: {},
      history: [],
      daily: {},
      sessions: []
    };
    this.params = { riskPerTrade: CONFIG.riskPerTrade, leverageBoost: 1 };
  }

  async executeTrade(symbol, regime, epoch) {
    const params = this.params;
    const prediction = this.neuralNet.predict(symbol, regime);
    
    const direction = prediction > 0.5 ? 'buy' : 'sell';
    const entry = 0.01 + Math.random() * 50000;
    const volatility = 0.01 + Math.random() * 0.04;
    const target = direction === 'buy' ? entry * (1 + volatility) : entry * (1 - volatility);
    const sl = direction === 'buy' ? entry * (1 - volatility * 0.5) : entry * (1 + volatility * 0.5);
    
    const riskAmount = this.capital * params.riskPerTrade;
    const leverage = COMMODITY_FUTURES.some(c => symbol.includes(c)) ? CONFIG.maxLeverage * params.leverageBoost : 1;
    const distanceToSL = Math.abs(entry - sl);
    const rr = Math.abs(target - entry) / distanceToSL;
    
    const hitTarget = Math.random() < prediction;
    const pnl = hitTarget ? riskAmount * rr : -riskAmount;
    
    this.capital += pnl;
    if (this.capital > this.peakCapital) this.peakCapital = this.capital;
    
    this.stats.totalTrades++;
    if (pnl > 0) this.stats.wins++;
    else this.stats.losses++;
    
    if (!this.stats.bySymbol[symbol]) this.stats.bySymbol[symbol] = { trades: 0, wins: 0, pnl: 0 };
    this.stats.bySymbol[symbol].trades++;
    if (pnl > 0) this.stats.bySymbol[symbol].wins++;
    this.stats.bySymbol[symbol].pnl += pnl;
    
    const dateKey = new Date().toISOString().split('T')[0];
    if (!this.stats.daily[dateKey]) this.stats.daily[dateKey] = { trades: 0, pnl: 0 };
    this.stats.daily[dateKey].trades++;
    this.stats.daily[dateKey].pnl += pnl;
    
    const tradeData = {
      symbol, direction, regime, entry, target, sl, pnl, hitTarget,
      prediction, capital: this.capital, epoch
    };
    this.stats.history.push(tradeData);
    if (this.stats.history.length > CONFIG.historySize) this.stats.history.shift();
    
    this.neuralNet.learn(symbol, direction, pnl, hitTarget);
    
    await this.adapt();
    
    return tradeData;
  }

  async adapt() {
    if (this.stats.totalTrades < 10 || this.stats.totalTrades % CONFIG.adaptationInterval !== 0) return;
    
    const winRate = this.stats.wins / this.stats.totalTrades;
    const drawdown = (this.peakCapital - this.capital) / this.peakCapital;
    const recent = this.stats.history.slice(-20);
    const recentWR = recent.filter(t => t.hitTarget).length / recent.length;
    const recentPnL = recent.reduce((a, b) => a + b.pnl, 0);
    
    console.log('\n🧠 ADAPTACIÓN #' + this.stats.totalTrades);
    console.log('  WR: ' + (winRate * 100).toFixed(1) + '% | Recent: ' + (recentWR * 100).toFixed(1) + '% | DD: ' + (drawdown * 100).toFixed(1) + '%');
    
    if (drawdown > CONFIG.maxDrawdown_pct) {
      this.params.riskPerTrade *= 0.6;
      this.params.leverageBoost *= 0.7;
      console.log('  ⚠️ PROTECCIÓN DD: Riesgo -> ' + (this.params.riskPerTrade * 100).toFixed(2) + '%');
    } else if (recentPnL > this.capital * 0.3 && recentWR > 0.75) {
      this.params.riskPerTrade = Math.min(this.params.riskPerTrade * 1.2, 0.05);
      this.params.leverageBoost = Math.min(this.params.leverageBoost * 1.15, 1.5);
      console.log('  🔥 MOMENTUM: Riesgo -> ' + (this.params.riskPerTrade * 100).toFixed(2) + '%');
    } else if (winRate < CONFIG.minWinRate) {
      this.params.riskPerTrade = Math.max(this.params.riskPerTrade * 0.85, 0.01);
      console.log('  📉 BAJO WR: Riesgo -> ' + (this.params.riskPerTrade * 100).toFixed(2) + '%');
    }
  }

  getAnalytics() {
    const winRate = this.stats.totalTrades > 0 ? this.stats.wins / this.stats.totalTrades : 0;
    const drawdown = (this.peakCapital - this.capital) / this.peakCapital;
    
    const recent = this.stats.history.slice(-50);
    const recentWR = recent.filter(t => t.hitTarget).length / recent.length;
    
    return {
      trades: this.stats.totalTrades,
      wins: this.stats.wins,
      losses: this.stats.losses,
      winRate: winRate * 100,
      capital: this.capital,
      pnl: this.capital - CONFIG.initialCapital,
      rendimiento: ((this.capital - CONFIG.initialCapital) / CONFIG.initialCapital * 100),
      drawdown: drawdown * 100,
      recentWinRate: recentWR * 100,
      params: this.params,
      topSymbols: this.neuralNet.getTopSymbols(10),
      daily: Object.entries(this.stats.daily).slice(-7)
    };
  }
}

async function runPredatorUltraSuper() {
  console.log('🔥 PREDATOR ULTRA-SUPER V10.0 - IA + NEURAL NETWORK + PAPER TRADING');
  console.log('================================================================');
  console.log('Capital: $' + CONFIG.initialCapital + ' | Riesgo: ' + (CONFIG.riskPerTrade * 100) + '% | LR: ' + CONFIG.adaptationInterval);
  console.log('================================================================\n');
  
  const neuralNet = new NeuralPredictor();
  const paperTrading = new PaperTradingEngine(neuralNet);
  
  const regimes = ['trending_up', 'trending_down', 'ranging', 'volatile', 'calm'];
  const epochs = 500;
  
  console.log('🎯 Ejecutando ' + epochs + ' trades con IA...\n');
  
  for (let i = 0; i < epochs; i++) {
    const symbol = ALL_SYMBOLS[Math.floor(Math.random() * ALL_SYMBOLS.length)];
    const regime = regimes[Math.floor(Math.random() * regimes.length)];
    await paperTrading.executeTrade(symbol, regime, i);
  }
  
  const analytics = paperTrading.getAnalytics();
  
  console.log('\n' + '='.repeat(70));
  console.log('📊 ANALYTICS FINALES - PREDATOR ULTRA-SUPER');
  console.log('='.repeat(70));
  console.log('  Trades totales:      ' + analytics.trades);
  console.log('  Victorias:         ' + analytics.wins + ' (' + analytics.winRate.toFixed(1) + '%)');
  console.log('  Derrotas:         ' + analytics.losses);
  console.log('  Capital inicial:    $' + CONFIG.initialCapital);
  console.log('  Capital final:   $' + analytics.capital.toFixed(2));
  console.log('  P&L neto:       $' + analytics.pnl.toFixed(2));
  console.log('  Rendimiento:    +' + analytics.rendimiento.toFixed(0) + '%');
  console.log('  Max Drawdown:    ' + analytics.drawdown.toFixed(1) + '%');
  console.log('  Recent WR:      ' + analytics.recentWinRate.toFixed(1) + '%');
  console.log('');
  console.log('🧠 PARÁMETROS AUTO-ADAPTADOS:');
  console.log('  Riesgo:         ' + (analytics.params.riskPerTrade * 100).toFixed(2) + '%');
  console.log('  Leverage:      ' + (CONFIG.maxLeverage * analytics.params.leverageBoost).toFixed(1) + 'x');
  
  console.log('\n📈 TOP 10 SÍMBOLOS (IA learned):');
  console.log('-'.repeat(50));
  for (const [symbol, data] of analytics.topSymbols) {
    const wr = (data.wins / data.trades * 100).toFixed(0);
    console.log('  ' + symbol.padEnd(12) + wr + '% | $' + data.totalPnL.toFixed(0));
  }
  
  console.log('\n📅 ÚLTIMOS 7 DÍAS:');
  for (const [date, data] of analytics.daily) {
    const dayWR = (data.trades > 0 ? data.pnl : 0);
    console.log('  ' + date + ': $' + data.pnl.toFixed(0) + ' | ' + data.trades + ' trades');
  }
  
  console.log('\n✅ PREDATOR ULTRA-SUPER COMPLETADO');
  
  await redis.set('predator_stats:capital', analytics.capital.toString());
  await redis.set('predator_stats:trades', analytics.trades.toString());
  await redis.set('predator_stats:winrate', analytics.winRate.toString());
  await redis.set('predator_stats:updated', Date.now().toString());
  
  console.log('\n💾 Estadísticas guardadas en Redis');
}

runPredatorUltraSuper()
  .then(() => redis.quit())
  .catch(console.error);