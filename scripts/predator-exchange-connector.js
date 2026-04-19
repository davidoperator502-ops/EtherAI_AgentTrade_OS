const Binance = require('binance-api-node').default;

const CONFIG = {
  binance: {
    apiKey: process.env.BINANCE_API_KEY || '',
    apiSecret: process.env.BINANCE_API_SECRET || '',
    testnet: true
  },
  bybit: {
    apiKey: process.env.BYBIT_API_KEY || '',
    apiSecret: process.env.BYBIT_API_SECRET || '',
    testnet: true
  },
  maxSpread: 0.001,
  minNotional: 10
};

class ExchangeConnector {
  constructor() {
    this.binance = null;
    this.bybit = null;
    this.prices = {};
    this.connected = false;
  }

  async connect() {
    console.log('🔗 CONECTANDO CON EXCHANGES...\n');
    
    if (CONFIG.binance.apiKey) {
      try {
        this.binance = Binance({
          apiKey: CONFIG.binance.apiKey,
          apiSecret: CONFIG.binance.apiSecret,
          testnet: CONFIG.binance.testnet
        });
        
        const time = await this.binance.ping();
        console.log('✅ Binance: CONECTADO');
        this.prices.binance = {};
      } catch (e) {
        console.log('⚠️ Binance: Fallo -', e.message);
      }
    } else {
      console.log('⚠️ Binance: No configurado (usa BINANCE_API_KEY)');
    }
    
    console.log('\n📊 Exchanges disponibles: Binance');
    
    this.connected = true;
    return this.connected;
  }

  async fetchPrices(symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) {
    if (!this.binance) {
      console.log('⚠️ No hay conexión a Binance');
      return {};
    }
    
    console.log('📡 Obteniendo precios de Binance...');
    
    const prices = {};
    
    try {
      const tickers = await this.binance.prices(symbols);
      
      for (const symbol of symbols) {
        const price = parseFloat(tickers[symbol]);
        if (price) {
          prices[symbol] = {
            price,
            exchange: 'binance',
            timestamp: Date.now()
          };
        }
      }
      
      console.log('✅ Precios obtenidos: ' + Object.keys(prices).length);
    } catch (e) {
      console.log('❌ Error:', e.message);
    }
    
    return prices;
  }

  async fetchOrderBook(symbol, depth = 20) {
    if (!this.binance) return null;
    
    try {
      const orderBook = await this.binance.book(symbol, depth);
      return orderBook;
    } catch (e) {
      console.log('❌ Error OrderBook:', e.message);
      return null;
    }
  }

  async fetchOHLCV(symbol, interval = '15m', limit = 100) {
    if (!this.binance) return [];
    
    try {
      const candles = await this.binance.candles({
        symbol,
        interval,
        limit
      });
      
      return candles.map(c => ({
        openTime: c.openTime,
        open: parseFloat(c.open),
        high: parseFloat(c.high),
        low: parseFloat(c.low),
        close: parseFloat(c.close),
        volume: parseFloat(c.volume)
      }));
    } catch (e) {
      console.log('❌ Error OHLCV:', e.message);
      return [];
    }
  }

  async placeOrder(symbol, side, quantity, price = null) {
    if (!this.binance) {
      return { success: false, error: 'No conectado' };
    }
    
    try {
      const order = await this.binance.order({
        symbol,
        side,
        quantity,
        price,
        type: price ? 'LIMIT' : 'MARKET'
      });
      
      console.log('✅ ORDEN COLOCADA: ' + order.orderId);
      return { success: true, order };
    } catch (e) {
      console.log('❌ Error orden:', e.message);
      return { success: false, error: e.message };
    }
  }

  async getBalance() {
    if (!this.binance) return null;
    
    try {
      const balances = await this.binance.balance();
      
      const result = {};
      for (const [asset, balance] of Object.entries(balances)) {
        if (parseFloat(balance.available) > 0) {
          result[asset] = {
            available: parseFloat(balance.available),
            locked: parseFloat(balance.locked)
          };
        }
      }
      
      return result;
    } catch (e) {
      console.log('❌ Error balance:', e.message);
      return null;
    }
  }

  async getOpenOrders() {
    if (!this.binance) return [];
    
    try {
      const orders = await this.binance.openOrders();
      return orders;
    } catch (e) {
      return [];
    }
  }

  getSpread(symbol) {
    const bid = this.prices.binance?.[symbol]?.bid;
    const ask = this.prices.binance?.[symbol]?.ask;
    
    if (bid && ask) {
      return (ask - bid) / ask * 100;
    }
    return null;
  }

  isHealthy() {
    return this.connected && this.binance !== null;
  }
}

async function testExchangeConnection() {
  console.log('🧪 PREDATOR V10.0 - TEST DE CONEXIÓN A EXCHANGES');
  console.log('============================================================\n');
  
  const connector = new ExchangeConnector();
  await connector.connect();
  
  if (!connector.isHealthy()) {
    console.log('\n⚠️ No hay conexión activa');
    console.log('💡 Configura BINANCE_API_KEY y BINANCE_API_SECRET en .env.local');
    return;
  }
  
  const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'];
  const prices = await connector.fetchPrices(symbols);
  
  console.log('\n📊 PRECIOS ACTUALES:');
  for (const [symbol, data] of Object.entries(prices)) {
    console.log('  ' + symbol.padEnd(10) + '$' + data.price.toLocaleString());
  }
  
  const balance = await connector.getBalance();
  if (balance) {
    console.log('\n💰 BALANCE (Testnet):');
    const main = ['USDT', 'BTC', 'ETH', 'BNB'];
    for (const asset of main) {
      if (balance[asset]) {
        console.log('  ' + asset.padEnd(6) + balance[asset].available.toFixed(4));
      }
    }
  }
  
  console.log('\n✅ CONEXIÓN A EXCHANGES EXITOSA');
  console.log('\n💡 Para trading real:');
  console.log('   1. Configura BINANCE_API_KEY y BINANCE_API_SECRET');
  console.log('   2. Pon testnet: false en .env');
  console.log('   3. Ejecuta predator-live-trading.js');
}

testExchangeConnection().catch(console.error);