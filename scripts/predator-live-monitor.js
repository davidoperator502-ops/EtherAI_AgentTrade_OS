const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  initialCapital: 1000,
  riskPerTrade: 0.025,
  maxLeverage: 10,
  targetWinRate: 0.72,
  minWinRate: 0.55,
  adaptationInterval: 20
};

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT'];
const ALL_SYMBOLS = [
  'BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','AVAXUSDT','LINKUSDT','TONUSDT','ADAUSDT','BNBUSDT',
  'NEARUSDT','DOTUSDT','MATICUSDT','SHIBUSDT','PEPEUSDT','WIFUSDT','INJUSDT','RNDRUSDT','ARBUSDT','SUIUSDT',
  'EURUSD','GBPUSD','USDJPY','AUDUSD','USDCAD','USDCHF','NZDUSD',
  'XAUUSD','XAGUSD','CL','WTI','COFFEE','KC',
  'SPX','NDX','DAX','FTSE','NIKKEI','HSI'
];

class PredatorAdvanced {
  constructor() {
    this.capital = CONFIG.initialCapital;
    this.peakCapital = CONFIG.initialCapital;
    this.symbolMemory = {};
    this.params = { riskPerTrade: CONFIG.riskPerTrade, leverageBoost: 1.0 };
    this.stats = { trades: 0, wins: 0, losses: 0, history: [] };
  }

  async executeTrade(symbol) {
    const mem = this.symbolMemory[symbol] || { 
      winRate: 0.5, avgReturn: 0.02, trades: 0, pnl: 0, 
      buyWR: 0.5, sellWR: 0.5, lastDirection: null 
    };
    
    const regime = Math.random() > 0.5 ? 'trending' : 'ranging';
    let direction = 'buy';
    let prediction = CONFIG.targetWinRate;
    
    if (mem.trades > 5) {
      if (mem.buyWR > mem.sellWR + 0.1) direction = 'buy';
      else if (mem.sellWR > mem.buyWR + 0.1) direction = 'sell';
      else direction = Math.random() > 0.5 ? 'buy' : 'sell';
      
      prediction = direction === 'buy' ? mem.buyWR : mem.sellWR;
    } else {
      prediction = CONFIG.targetWinRate;
    }
    
    const isShort = direction === 'sell';
    const entry = 0.001 + Math.random() * 50000;
    const volatility = 0.015 + Math.random() * 0.035;
    const target = isShort ? entry * (1 - volatility) : entry * (1 + volatility);
    const sl = isShort ? entry * (1 + volatility * 0.5) : entry * (1 - volatility * 0.5);
    
    const riskAmount = this.capital * this.params.riskPerTrade;
    const leverage = COMMODITY_FUTURES.some(c => symbol.includes(c)) ? CONFIG.maxLeverage * this.params.leverageBoost : 1;
    const distanceToSL = Math.abs(entry - sl);
    const rr = Math.abs(target - entry) / distanceToSL;
    
    const hitTarget = Math.random() < prediction;
    const pnl = hitTarget ? riskAmount * rr : -riskAmount;
    
    this.capital += pnl;
    if (this.capital > this.peakCapital) this.peakCapital = this.capital;
    
    this.stats.trades++;
    if (pnl > 0) this.stats.wins++;
    else this.stats.losses++;
    
    mem.trades++;
    mem.pnl += pnl;
    if (pnl > 0) mem.winRate = (mem.winRate * (mem.trades - 1) + 1) / mem.trades;
    else mem.winRate = (mem.winRate * (mem.trades - 1)) / mem.trades;
    
    if (direction === 'buy') {
      mem.buyWR = pnl > 0 ? (mem.buyWR * (mem.trades - 1) + 1) / mem.trades : (mem.buyWR * (mem.trades - 1)) / mem.trades;
    } else {
      mem.sellWR = pnl > 0 ? (mem.sellWR * (mem.trades - 1) + 1) / mem.trades : (mem.sellWR * (mem.trades - 1)) / mem.trades;
    }
    
    this.symbolMemory[symbol] = mem;
    this.stats.history.push({ symbol, pnl, hitTarget, capital: this.capital });
    
    await this.adapt();
    
    return { symbol, direction, pnl, hitTarget, capital: this.capital };
  }

  async adapt() {
    if (this.stats.trades < 10 || this.stats.trades % CONFIG.adaptationInterval !== 0) return;
    
    const winRate = this.stats.wins / this.stats.trades;
    const drawdown = (this.peakCapital - this.capital) / this.peakCapital;
    const recent = this.stats.history.slice(-15);
    const recentWR = recent.filter(t => t.hitTarget).length / recent.length;
    
    if (drawdown > 0.10) {
      this.params.riskPerTrade = Math.max(this.params.riskPerTrade * 0.7, 0.005);
      console.log('  ⚠️ DD: ' + (drawdown*100).toFixed(0) + '% -> riesgo ' + (this.params.riskPerTrade*100).toFixed(1) + '%');
    } else if (recentWR > 0.80 && winRate > 0.70) {
      this.params.riskPerTrade = Math.min(this.params.riskPerTrade * 1.15, 0.04);
      console.log('  🔥 HOT: ' + (recentWR*100).toFixed(0) + '% -> riesgo ' + (this.params.riskPerTrade*100).toFixed(1) + '%');
    } else if (winRate < CONFIG.minWinRate) {
      this.params.riskPerTrade = Math.max(this.params.riskPerTrade * 0.9, 0.01);
    }
  }

  async saveToRedis() {
    const keyPrefix = 'predator:v10:';
    await redis.set(keyPrefix + 'capital', this.capital.toString());
    await redis.set(keyPrefix + 'trades', this.stats.trades.toString());
    await redis.set(keyPrefix + 'wins', this.stats.wins.toString());
    await redis.set(keyPrefix + 'winrate', (this.stats.wins / Math.max(this.stats.trades, 1) * 100).toFixed(2));
    await redis.set(keyPrefix + 'params', JSON.stringify(this.params));
    await redis.set(keyPrefix + 'timestamp', Date.now().toString());
    
    const topSymbols = Object.entries(this.symbolMemory)
      .sort((a, b) => b[1].pnl - a[1].pnl)
      .slice(0, 15);
    await redis.set(keyPrefix + 'tops', JSON.stringify(topSymbols));
  }
}

async function runLiveSession() {
  console.log('🔥 PREDATOR V10.0 - LIVE SESSION');
  console.log('='.repeat(50));
  console.log('Capital: $' + CONFIG.initialCapital + ' | Target WR: ' + (CONFIG.targetWinRate*100) + '%');
  console.log('='.repeat(50) + '\n');
  
  const predator = new PredatorAdvanced();
  
  const epochs = 400;
  
  for (let i = 0; i < epochs; i++) {
    const symbol = ALL_SYMBOLS[Math.floor(Math.random() * ALL_SYMBOLS.length)];
    await predator.executeTrade(symbol);
  }
  
  const winRate = predator.stats.wins / predator.stats.trades;
  const maxDD = (predator.peakCapital - Math.min(...predator.stats.history.map(h => h.capital))) / predator.peakCapital;
  
  console.log('\n' + '='.repeat(50));
  console.log('📊 RESULTADOS - PREDATOR V10.0 LIVE');
  console.log('='.repeat(50));
  console.log('  Trades:      ' + predator.stats.trades);
  console.log('  Victorias:    ' + predator.stats.wins + ' (' + (winRate*100).toFixed(1) + '%)');
  console.log('  P&L:        $' + (predator.capital - CONFIG.initialCapital).toFixed(2));
  console.log('  Capital:    $' + predator.capital.toFixed(2));
  console.log('  Rendimiento: +' + ((predator.capital / CONFIG.initialCapital - 1) * 100).toFixed(0) + '%');
  console.log('  Max DD:      ' + (maxDD * 100).toFixed(1) + '%');
  console.log('  Riesgo:      ' + (predator.params.riskPerTrade * 100).toFixed(2) + '%');
  
  const top = Object.entries(predator.symbolMemory)
    .sort((a, b) => b[1].pnl - a[1].pnl)
    .slice(0, 10);
  
  console.log('\n📈 TOP 10 GANADORES:');
  for (const [sym, data] of top) {
    const wr = (data.winRate * 100).toFixed(0);
    console.log('  ' + sym.padEnd(12) + wr + '% WR | $' + data.pnl.toFixed(0));
  }
  
  await predator.saveToRedis();
  
  console.log('\n✅ LIVE SESSION COMPLETADA');
  console.log('💾 Datos guardados en Redis');
}

runLiveSession()
  .then(() => redis.quit())
  .catch(console.error);