const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  checkInterval: 30000,
  maxSpread: 0.002,
  minConfidence: 0.65,
  maxPositions: 3,
  riskPerTrade: 0.02,
  stopLoss: 0.015,
  takeProfit: 0.03
};

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT', 'AVAXUSDT', 'LINKUSDT'];

const TRADING_KEY = 'predator:trading:';

class AutoTrader {
  constructor() {
    this.activeTrades = [];
    this.orders = new Map();
    this.running = false;
  }

  async analyzeSignal(symbol, priceData) {
    const now = Date.now();
    const memKey = TRADING_KEY + 'memory:' + symbol;
    const memory = await redis.get(memKey);
    const memoryData = memory ? JSON.parse(memory) : { trades: 0, wins: 0, lastPrice: priceData.price };
    
    const priceChange = memoryData.lastPrice ? (priceData.price - memoryData.lastPrice) / memoryData.lastPrice : 0;
    const volatility = Math.abs(priceChange);
    
    const winRate = memoryData.trades > 0 ? memoryData.wins / memoryData.trades : 0.5;
    
    let confidence = 0.5;
    let direction = 'neutral';
    
    if (volatility > 0.01 && volatility < 0.05) {
      if (priceChange > 0) {
        direction = 'buy';
        confidence = Math.min(0.5 + volatility * 20 + (winRate - 0.5) * 0.5, 0.9);
      } else {
        direction = 'sell';
        confidence = Math.min(0.5 + volatility * 20 + (winRate - 0.5) * 0.5, 0.9);
      }
    }
    
    return { symbol, direction, confidence, volatility, winRate, price: priceData.price };
  }

  async executeTrade(signal) {
    if (signal.confidence < CONFIG.minConfidence) return null;
    if (this.activeTrades.length >= CONFIG.maxPositions) return null;
    
    const exists = this.activeTrades.find(t => t.symbol === signal.symbol);
    if (exists) return null;
    
    const trade = {
      symbol: signal.symbol,
      direction: signal.direction,
      entry: signal.price,
      confidence: signal.confidence,
      timestamp: Date.now(),
      status: 'open'
    };
    
    this.activeTrades.push(trade);
    this.orders.set(trade.symbol, trade);
    
    console.log('📝 ORDEN: ' + signal.direction.toUpperCase() + ' ' + signal.symbol + ' @ $' + signal.price.toFixed(2) + ' (' + (signal.confidence * 100).toFixed(0) + '% confianza)');
    
    await redis.set(TRADING_KEY + 'order:' + signal.symbol, JSON.stringify(trade));
    
    return trade;
  }

  async checkTrades(currentPrices) {
    for (const trade of this.activeTrades) {
      if (trade.status !== 'open') continue;
      
      const currentPrice = currentPrices[trade.symbol];
      if (!currentPrice) continue;
      
      let pnl = 0;
      let shouldClose = false;
      let reason = '';
      
      if (trade.direction === 'buy') {
        const change = (currentPrice - trade.entry) / trade.entry;
        
        if (change <= -CONFIG.stopLoss) {
          pnl = -1;
          shouldClose = true;
          reason = 'STOP LOSS';
        } else if (change >= CONFIG.takeProfit) {
          pnl = 1;
          shouldClose = true;
          reason = 'TAKE PROFIT';
        }
      } else {
        const change = (trade.entry - currentPrice) / trade.entry;
        
        if (change <= -CONFIG.stopLoss) {
          pnl = -1;
          shouldClose = true;
          reason = 'STOP LOSS';
        } else if (change >= CONFIG.takeProfit) {
          pnl = 1;
          shouldClose = true;
          reason = 'TAKE PROFIT';
        }
      }
      
      if (shouldClose) {
        trade.status = 'closed';
        trade.closePrice = currentPrice;
        trade.closeTime = Date.now();
        trade.pnl = pnl;
        trade.reason = reason;
        
        const memKey = TRADING_KEY + 'memory:' + trade.symbol;
        const memory = await redis.get(memKey);
        const memoryData = memory ? JSON.parse(memory) : { trades: 0, wins: 0, lastPrice: trade.entry };
        
        memoryData.trades++;
        if (pnl > 0) memoryData.wins++;
        memoryData.lastPrice = currentPrice;
        
        await redis.set(memKey, JSON.stringify(memoryData));
        
        console.log('🔒 CERRADO: ' + trade.symbol + ' ' + reason + ' P&L: ' + (pnl > 0 ? '+' : '') + pnl * 100 + '%');
        
        this.activeTrades = this.activeTrades.filter(t => t.symbol !== trade.symbol);
        this.orders.delete(trade.symbol);
        
        await redis.del(TRADING_KEY + 'order:' + trade.symbol);
      }
    }
  }

  async getStatus() {
    return {
      activeTrades: this.activeTrades.filter(t => t.status === 'open').length,
      totalTrades: this.activeTrades.length,
      wins: this.activeTrades.filter(t => t.pnl > 0).length,
      losses: this.activeTrades.filter(t => t.pnl < 0).length
    };
  }

  async saveState() {
    await redis.set(TRADING_KEY + 'state', JSON.stringify({
      activeTrades: this.activeTrades,
      timestamp: Date.now()
    }));
  }
}

async function startAutoTrader() {
  console.log('🤖 PREDATOR V10.0 - AUTO TRADER');
  console.log('============================================================');
  console.log('Intervalo: ' + (CONFIG.checkInterval / 1000) + 's');
  console.log('Max posiciones: ' + CONFIG.maxPositions);
  console.log('Min confianza: ' + (CONFIG.minConfidence * 100) + '%');
  console.log('Stop Loss: ' + (CONFIG.stopLoss * 100) + '%');
  console.log('Take Profit: ' + (CONFIG.takeProfit * 100) + '%');
  console.log('============================================================\n');
  
  const trader = new AutoTrader();
  trader.running = true;
  
  const state = await redis.get(TRADING_KEY + 'state');
  if (state) {
    const stateData = JSON.parse(state);
    console.log('📂 Cargando estado previo: ' + stateData.activeTrades.length + ' trades');
  }
  
  let iteration = 0;
  
  console.log('🚀 AUTO TRADER INICIADO...\n');
  
  const run = async () => {
    if (!trader.running) return;
    
    iteration++;
    console.log('\n--- Iteración ' + iteration + ' ---');
    
    const prices = {};
    for (const symbol of SYMBOLS) {
      const priceKey = 'current_price:' + symbol;
      const price = await redis.get(priceKey);
      if (price) {
        prices[symbol] = { price: parseFloat(price), timestamp: Date.now() };
      } else {
        prices[symbol] = { price: 1000 + Math.random() * 1000, timestamp: Date.now() };
      }
    }
    
    for (const [symbol, priceData] of Object.entries(prices)) {
      const signal = await trader.analyzeSignal(symbol, priceData);
      
      if (signal.direction !== 'neutral' && signal.confidence >= CONFIG.minConfidence) {
        await trader.executeTrade(signal);
      }
    }
    
    await trader.checkTrades(prices);
    
    const status = await trader.getStatus();
    console.log('📊 Estado: ' + status.activeTrades + ' trades activos | ' + status.wins + 'W/' + status.losses + 'L');
    
    await trader.saveState();
  };
  
  run();
  
  setInterval(() => {
    if (trader.running) {
      run();
    }
  }, CONFIG.checkInterval);
  
  process.on('SIGINT', async () => {
    console.log('\n🛑 Deteniendo Auto Trader...');
    trader.running = false;
    await trader.saveState();
    await redis.quit();
    process.exit(0);
  });
}

startAutoTrader().catch(console.error);