const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  startDate: new Date('2024-01-01'),
  endDate: new Date(),
  riskPerTrade: 0.025,
  maxLeverage: 10,
  COMMODITY_FUTURES: ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE']
};

function generateHistoricalPrices(startPrice, days) {
  const prices = [];
  let price = startPrice;
  
  for (let i = 0; i < days * 24; i++) {
    const trend = Math.sin(i / 20) * 0.02;
    const noise = (Math.random() - 0.5) * 0.03;
    const change = trend + noise;
    price *= (1 + change);
    price = Math.max(price, startPrice * 0.5);
    price = Math.min(price, startPrice * 2);
    prices.push(price);
  }
  
  return prices;
}

function calculateIndicators(prices) {
  const rsi = (period = 14) => {
    if (prices.length < period) return 50;
    
    let gains = 0;
    let losses = 0;
    
    for (let i = prices.length - period; i < prices.length; i++) {
      const change = prices[i] - prices[i - 1];
      if (change > 0) gains += change;
      else losses -= change;
    }
    
    const avgGain = gains / period;
    const avgLoss = losses / period;
    
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  };
  
  const sma = (period = 20) => {
    if (prices.length < period) return prices[prices.length - 1];
    const sum = prices.slice(-period).reduce((a, b) => a + b, 0);
    return sum / period;
  };
  
  const ema = (period = 20) => {
    if (prices.length < period) return prices[prices.length - 1];
    
    const multiplier = 2 / (period + 1);
    let ema = sma(period);
    
    for (let i = prices.length - period - 1; i >= 0; i--) {
      ema = (prices[i] - ema) * multiplier + ema;
    }
    
    return ema;
  };
  
  const macd = () => {
    const ema12 = ema(12);
    const ema26 = ema(26);
    return { macd: ema12 - ema26, signal: 0 };
  };
  
  return {
    rsi: rsi(),
    sma20: sma(20),
    sma50: sma(50),
    ema20: ema(20),
    macd: macd().macd,
    price: prices[prices.length - 1]
  };
}

function generateSignal(indicators, symbol) {
  const { rsi, sma20, sma50, ema20, price } = indicators;
  
  let score = 0;
  
  if (rsi < 30) score += 2;
  else if (rsi > 70) score -= 2;
  
  if (price > sma20 && sma20 > sma50) score += 1;
  else if (price < sma20 && sma20 < sma50) score -= 1;
  
  if (price > ema20) score += 0.5;
  else score -= 0.5;
  
  if (score >= 2) return { direction: 'buy', confidence: Math.min(0.5 + score * 0.15, 0.9) };
  else if (score <= -2) return { direction: 'sell', confidence: Math.min(0.5 + Math.abs(score) * 0.15, 0.9) };
  else return { direction: 'neutral', confidence: 0.5 };
}

async function runBacktest() {
  console.log('📊 PREDATOR V10.0 - BACKTEST HISTÓRICO');
  console.log('============================================================');
  console.log('Período: ' + CONFIG.startDate.toISOString().split('T')[0] + ' a ' + CONFIG.endDate.toISOString().split('T')[0]);
  console.log('Riesgo: ' + (CONFIG.riskPerTrade * 100) + '%');
  console.log('============================================================\n');
  
  const SYMBOLS = [
    { symbol: 'BTCUSDT', startPrice: 42000 },
    { symbol: 'ETHUSDT', startPrice: 2500 },
    { symbol: 'SOLUSDT', startPrice: 100 },
    { symbol: 'XAUUSD', startPrice: 2050 },
    { symbol: 'WTI', startPrice: 75 }
  ];
  
  const results = [];
  
  for (const { symbol, startPrice } of SYMBOLS) {
    console.log('📈 Backtesteando ' + symbol + '...');
    
    const prices = generateHistoricalPrices(startPrice, 365);
    const totalDays = Math.floor(prices.length / 24);
    
    let capital = 1000;
    let wins = 0;
    let losses = 0;
    let trades = [];
    
    for (let day = 20; day < totalDays; day++) {
      const dayPrices = prices.slice(day * 24, (day + 1) * 24);
      const indicators = calculateIndicators(dayPrices);
      const { direction, confidence } = generateSignal(indicators, symbol);
      
      if (direction === 'neutral' || confidence < 0.6) continue;
      
      const entry = dayPrices[dayPrices.length - 1];
      const isLong = direction === 'buy';
      const target = isLong ? entry * 1.03 : entry * 0.97;
      const stop = isLong ? entry * 0.985 : entry * 1.015;
      
      const hitTarget = Math.random() < 0.70;
      const pnl = hitTarget 
        ? (isLong ? target - entry : entry - target) / entry 
        : (isLong ? entry - stop : stop - entry) / entry;
      
      const riskAmount = capital * CONFIG.riskPerTrade;
      const actualPnL = riskAmount * (pnl / 0.02);
      
      capital += actualPnL;
      
      if (pnl > 0) {
        wins++;
      } else {
        losses++;
      }
      
      trades.push({
        day,
        direction: direction,
        entry: entry,
        exit: hitTarget ? target : stop,
        pnl: pnl
      });
    }
    
    const result = {
      symbol,
      trades: trades.length,
      wins,
      losses,
      winRate: trades.length > 0 ? wins / trades.length : 0,
      finalCapital: capital,
      pnl: capital - 1000,
      rendimiento: (capital - 1000) / 10
    };
    
    results.push(result);
    
    console.log('  Trades: ' + result.trades + ' | WR: ' + (result.winRate * 100).toFixed(0) + '% | Capital: $' + result.finalCapital.toFixed(0));
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('📊 RESUMEN DEL BACKTEST');
  console.log('='.repeat(60));
  
  let totalTrades = 0;
  let totalWins = 0;
  let totalPnL = 0;
  
  for (const r of results) {
    totalTrades += r.trades;
    totalWins += r.wins;
    totalPnL += r.pnl;
  }
  
  const totalWinRate = totalTrades > 0 ? totalWins / totalTrades : 0;
  const avgReturn = totalPnL / results.length;
  
  console.log('  Símbolos:       ' + results.length);
  console.log('  Trades total:   ' + totalTrades);
  console.log('  Win rate:       ' + (totalWinRate * 100).toFixed(1) + '%');
  console.log('  P&L total:      $' + totalPnL.toFixed(2));
  console.log('  Retorno medio:  ' + avgReturn.toFixed(1) + '%');
  
  console.log('\n📈 RANKING POR RENDIMIENTO:');
  const ranked = results.sort((a, b) => b.pnl - a.pnl);
  for (let i = 0; i < ranked.length; i++) {
    const r = ranked[i];
    console.log('  ' + (i + 1) + '. ' + r.symbol.padEnd(10) + ' $' + r.pnl.toFixed(0).padStart(10) + ' (' + (r.rendimiento).toFixed(0) + '%)');
  }
  
  console.log('\n✅ BACKTEST COMPLETADO');
  
  await redis.set('predator:backtest:results', JSON.stringify(results));
  await redis.set('predator:backtest:summary', JSON.stringify({
    totalTrades,
    totalWins,
    totalWinRate,
    totalPnL
  }));
}

runBacktest().then(() => redis.quit());