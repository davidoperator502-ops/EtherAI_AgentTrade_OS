const COINGECKO_API = 'https://api.coingecko.com/api/v3';

const CACHE_DURATION = 5 * 60 * 1000;

const cache = new Map();

const cryptoAssets = {
  bitcoin: { symbol: 'BTC', name: 'Bitcoin', color: '#F7931A' },
  ethereum: { symbol: 'ETH', name: 'Ethereum', color: '#627EEA' },
  solana: { symbol: 'SOL', name: 'Solana', color: '#00FFA3' },
  binancecoin: { symbol: 'BNB', name: 'BNB', color: '#F3BA2F' },
  ripple: { symbol: 'XRP', name: 'XRP', color: '#23292F' },
  cardano: { symbol: 'ADA', name: 'Cardano', color: '#0033AD' },
  dogecoin: { symbol: 'DOGE', name: 'Dogecoin', color: '#C2A633' },
  avalanche: { symbol: 'AVAX', name: 'Avalanche', color: '#E84142' }
};

async function fetchWithCache(url, key, duration = CACHE_DURATION) {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.timestamp < duration) {
    return cached.data;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    cache.set(key, { data, timestamp: Date.now() });
    return data;
  } catch (error) {
    if (cached) return cached.data;
    throw error;
  }
}

export async function getHistoricalData(coinId, days = 30) {
  const url = `${COINGECKO_API}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`;
  const data = await fetchWithCache(url, `${coinId}-${days}`, CACHE_DURATION);
  
  return data.prices.map(([timestamp, price], index) => {
    const volume = data.total_volumes?.[index]?.[1] || 0;
    const marketCap = data.market_caps?.[index]?.[1] || 0;
    
    return {
      time: new Date(timestamp).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false }),
      timestamp,
      price,
      volume,
      marketCap,
      rsi: calculateRSI(data.prices.slice(Math.max(0, index - 14), index + 1).map(p => p[1])),
      signal: null
    };
  });
}

function calculateRSI(prices) {
  if (prices.length < 2) return 50;
  
  let gains = 0;
  let losses = 0;
  
  for (let i = 1; i < prices.length; i++) {
    const change = prices[i] - prices[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }
  
  const avgGain = gains / (prices.length - 1);
  const avgLoss = losses / (prices.length - 1);
  
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

export async function getTopCoins(limit = 10) {
  const url = `${COINGECKO_API}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${limit}&page=1`;
  return fetchWithCache(url, 'top-coins', CACHE_DURATION);
}

export async function getCoinDetails(coinId) {
  const url = `${COINGECKO_API}/coins/${coinId}?localization=false&tickers=false&community_data=false&developer_data=false`;
  return fetchWithCache(url, `coin-${coinId}`, CACHE_DURATION * 2);
}

export function getAvailableAssets() {
  return cryptoAssets;
}

export function detectSignals(data, strategy = 'RSI_DIVERGENCE') {
  const signals = [];
  
  if (data.length < 20) return signals;
  
  const recentRSI = data.slice(-5).map(d => d.rsi);
  const currentRSI = recentRSI[recentRSI.length - 1];
  const currentPrice = data[data.length - 1].price;
  
  switch (strategy) {
    case 'RSI_DIVERGENCE':
      if (currentRSI < 30) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'buy',
          reason: 'RSI Oversold (<30)'
        });
      } else if (currentRSI > 70) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'sell',
          reason: 'RSI Overbought (>70)'
        });
      }
      break;
      
    case 'BREAKOUT_MOMENTUM':
      const ma5 = data.slice(-5).reduce((a, b) => a + b.price, 0) / 5;
      const ma20 = data.slice(-20).reduce((a, b) => a + b.price, 0) / 20;
      
      if (ma5 > ma20 * 1.02) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'buy',
          reason: 'Breakout Momentum (MA5 > MA20)'
        });
      } else if (ma5 < ma20 * 0.98) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'sell',
          reason: 'Momentum Bearish (MA5 < MA20)'
        });
      }
      break;
      
    case 'MEAN_REVERSION':
      const mean = data.reduce((a, b) => a + b.price, 0) / data.length;
      const std = Math.sqrt(data.reduce((a, b) => a + Math.pow(b.price - mean, 2), 0) / data.length);
      const upper = mean + (2 * std);
      const lower = mean - (2 * std);
      
      if (currentPrice < lower) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'buy',
          reason: 'Banda inferior Bollinger'
        });
      } else if (currentPrice > upper) {
        signals.push({
          time: data[data.length - 1].time,
          price: currentPrice,
          type: 'sell',
          reason: 'Banda superior Bollinger'
        });
      }
      break;
  }
  
  return signals;
}

export function generateMockHistorical(coinId, days = 30) {
  const asset = cryptoAssets[coinId] || { symbol: coinId.toUpperCase(), name: coinId };
  const basePrice = coinId === 'bitcoin' ? 67000 : coinId === 'ethereum' ? 3500 : 100;
  const volatility = coinId === 'bitcoin' ? 0.02 : coinId === 'ethereum' ? 0.025 : 0.04;
  
  const data = [];
  let price = basePrice;
  const now = Date.now();
  
  for (let i = days * 24; i >= 0; i--) {
    const timestamp = now - (i * 60 * 60 * 1000);
    const trend = Math.sin(i / 50) * 0.002;
    const random = (Math.random() - 0.5) * volatility;
    price = price * (1 + trend + random);
    
    const pricesSlice = data.slice(-14).map(d => d.price);
    pricesSlice.push(price);
    
    data.push({
      time: new Date(timestamp).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false }),
      timestamp,
      price: Math.round(price * 100) / 100,
      volume: Math.round(1000000000 + Math.random() * 5000000000),
      marketCap: Math.round(price * 19000000),
      rsi: calculateRSI(pricesSlice),
      signal: null
    });
  }
  
  return {
    asset,
    data,
    signals: detectSignals(data, 'RSI_DIVERGENCE')
  };
}

export default {
  getHistoricalData,
  getTopCoins,
  getCoinDetails,
  getAvailableAssets,
  detectSignals,
  generateMockHistorical
};
