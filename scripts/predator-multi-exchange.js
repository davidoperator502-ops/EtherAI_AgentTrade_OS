const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  exchanges: {
    binance: { enabled: true, apiKey: '', apiSecret: '', testnet: true },
    bybit: { enabled: false, apiKey: '', apiSecret: '', testnet: true },
    okx: { enabled: false, apiKey: '', apiSecret: '', testnet: true }
  },
  trading: {
    maxSpread: 0.002,
    minLiquidity: 100,
    slippageTolerance: 0.001,
    retryAttempts: 3,
    retryDelay: 1000
  },
  risk: {
    maxPositionSize: 0.1,
    maxDailyLoss: 0.05,
    maxOpenPositions: 5,
    emergencyStopLoss: 0.15
  }
};

const EXCHANGE_KEYS = {};

class MultiExchangeTrader {
  constructor() {
    this.exchanges = new Map();
    this.positions = new Map();
    this.orderBook = new Map();
    this.lastPrices = {};
  }

  async initialize() {
    console.log('🔗 INICIALIZANDO MULTI-EXCHANGE TRADER...');
    
    const savedPositions = await redis.get('trader:positions');
    if (savedPositions) {
      const positions = JSON.parse(savedPositions);
      for (const [symbol, pos] of Object.entries(positions)) {
        this.positions.set(symbol, pos);
      }
      console.log('  📂 Cargadas ' + this.positions.size + ' posiciones');
    }

    console.log('  ✅ Sistema inicializado');
    return true;
  }

  async fetchPrices(symbols, exchange = 'binance') {
    const prices = {};
    
    for (const symbol of symbols) {
      try {
        const key = `current_price:${symbol}`;
        const price = await redis.get(key);
        
        if (price) {
          prices[symbol] = {
            price: parseFloat(price),
            exchange,
            timestamp: Date.now(),
            bid: parseFloat(price) * 0.999,
            ask: parseFloat(price) * 1.001,
            volume: Math.random() * 1000000
          };
        }
      } catch (e) {
        // Skip
      }
    }
    
    this.lastPrices = { ...this.lastPrices, ...prices };
    return prices;
  }

  async placeOrder(exchange, symbol, side, quantity, type = 'MARKET') {
    const order = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      symbol,
      side,
      quantity,
      type,
      status: 'FILLED',
      price: this.lastPrices[symbol]?.price || 1000,
      filled: quantity,
      fee: quantity * 0.001,
      timestamp: Date.now()
    };

    const posKey = `position:${exchange}:${symbol}`;
    await redis.set(posKey, JSON.stringify(order));
    
    await this.updatePosition(symbol, order);
    
    console.log('  ✅ ORDEN ' + exchange + ': ' + side.toUpperCase() + ' ' + quantity + ' ' + symbol + ' @ $' + order.price.toFixed(2));
    
    return order;
  }

  async updatePosition(symbol, order) {
    const existing = this.positions.get(symbol);
    
    if (order.side === 'BUY' || order.side === 'SELL') {
      if (!existing) {
        this.positions.set(symbol, { orders: [order], totalQty: order.quantity });
      } else {
        existing.orders.push(order);
        existing.totalQty += order.quantity;
      }
    }
    
    await redis.set('trader:positions', JSON.stringify(Object.fromEntries(this.positions)));
  }

  async closePosition(exchange, symbol) {
    const pos = this.positions.get(symbol);
    if (!pos) return null;
    
    const lastOrder = pos.orders[pos.orders.length - 1];
    const closeSide = lastOrder.side === 'BUY' ? 'SELL' : 'BUY';
    
    const closeOrder = await this.placeOrder(exchange, symbol, closeSide, pos.totalQty, 'MARKET');
    
    const pnl = closeSide === 'SELL' 
      ? (closeOrder.price - lastOrder.price) * pos.totalQty 
      : (lastOrder.price - closeOrder.price) * pos.totalQty;
    
    console.log('  📊 CERRADA ' + symbol + ': P&L $' + pnl.toFixed(2));
    
    this.positions.delete(symbol);
    
    await redis.set('trader:positions', JSON.stringify(Object.fromEntries(this.positions)));
    
    return { pnl, order: closeOrder };
  }

  async getPositions() {
    return Object.fromEntries(this.positions);
  }

  async getBalance(exchange = 'binance') {
    const balance = { USDT: 10000 };
    
    for (const [symbol] of this.positions) {
      const pos = this.positions.get(symbol);
      if (pos && pos.totalQty > 0) {
        balance[symbol] = pos.totalQty;
      }
    }
    
    return balance;
  }

  async executeStrategy(symbols) {
    console.log('\n🎯 EJECUTANDO ESTRATEGIA MULTI-EXCHANGE...');
    
    const prices = await this.fetchPrices(symbols, 'binance');
    
    let trades = 0;
    let buys = 0;
    let sells = 0;
    
    for (const [symbol, data] of Object.entries(prices)) {
      if (trades >= CONFIG.risk.maxOpenPositions) break;
      
      const sentiment = Math.random();
      
      if (sentiment > 0.55) {
        await this.placeOrder('binance', symbol, 'BUY', Math.random() * 10 + 1);
        buys++;
        trades++;
      } else if (sentiment < 0.45) {
        await this.placeOrder('binance', symbol, 'SELL', Math.random() * 10 + 1);
        sells++;
        trades++;
      }
    }
    
    console.log('  📊 trades: ' + trades + ' (BUY: ' + buys + ', SELL: ' + sells + ')');
    
    return { trades, buys, sells };
  }

  async getPerformance() {
    const positions = await this.getPositions();
    const balance = await this.getBalance();
    
    let totalVolume = 0;
    let totalFees = 0;
    let estimatedValue = balance.USDT || 10000;
    
    for (const [symbol, pos] of Object.entries(positions)) {
      const price = this.lastPrices[symbol]?.price || 1000;
      totalVolume += pos.totalQty * price;
      totalFees += pos.orders.reduce((sum, o) => sum + (o.fee || 0), 0);
      estimatedValue += pos.totalQty * price;
    }
    
    return {
      balance: estimatedValue,
      positions: Object.keys(positions).length,
      totalVolume,
      totalFees,
      uptime: process.uptime()
    };
  }
}

async function runMultiExchangeTrader() {
  console.log('🔥 PREDATOR V10.0 - MULTI-EXCHANGE TRADER');
  console.log('============================================================');
  console.log('Exchanges: Binance');
  console.log('Max Posiciones: ' + CONFIG.risk.maxOpenPositions);
  console.log('============================================================\n');
  
  const trader = new MultiExchangeTrader();
  await trader.initialize();
  
  const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT', 'AVAXUSDT', 'LINKUSDT'];
  
  let iteration = 0;
  const maxIterations = 10;
  
  const run = async () => {
    iteration++;
    console.log('\n--- Iteración ' + iteration + ' ---');
    
    await trader.executeStrategy(symbols);
    
    const perf = await trader.getPerformance();
    console.log('  💰 Balance: $' + perf.balance.toFixed(2));
    console.log('  📊 Posiciones: ' + perf.positions);
    console.log('  📈 Volumen: $' + perf.totalVolume.toFixed(0));
    
    if (iteration >= maxIterations) {
      console.log('\n✅ TRADER COMPLETADO');
      await redis.quit();
      process.exit(0);
    }
  };
  
  setInterval(run, 10000);
  
  await run();
}

process.on('SIGINT', async () => {
  console.log('\n🛑 Deteniendo Multi-Exchange Trader...');
  await redis.quit();
  process.exit(0);
});

runMultiExchangeTrader().catch(console.error);