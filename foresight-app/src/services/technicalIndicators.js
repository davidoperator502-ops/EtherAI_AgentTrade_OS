export function calculateRSI(prices, period = 14) {
  if (prices.length < period + 1) return null;
  
  const rsiValues = [];
  const gains = [];
  const losses = [];
  
  for (let i = 1; i < prices.length; i++) {
    const change = prices[i] - prices[i - 1];
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? Math.abs(change) : 0);
  }
  
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
  
  for (let i = 0; i < period; i++) {
    rsiValues.push(null);
  }
  
  if (avgLoss === 0) {
    rsiValues.push(100);
  } else {
    const rs = avgGain / avgLoss;
    rsiValues.push(100 - (100 / (1 + rs)));
  }
  
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    
    if (avgLoss === 0) {
      rsiValues.push(100);
    } else {
      const rs = avgGain / avgLoss;
      rsiValues.push(100 - (100 / (1 + rs)));
    }
  }
  
  return rsiValues;
}

export function calculateEMA(prices, period) {
  if (prices.length < period) return null;
  
  const multiplier = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((a, b) => a + b) / period;
  
  const result = [];
  for (let i = 0; i < period; i++) {
    result.push(null);
  }
  
  result.push(ema);
  
  for (let i = period; i < prices.length; i++) {
    ema = (prices[i] - ema) * multiplier + ema;
    result.push(ema);
  }
  
  return result;
}

export function calculateSMA(prices, period) {
  const result = [];
  
  for (let i = 0; i < prices.length; i++) {
    if (i < period - 1) {
      result.push(null);
    } else {
      const sum = prices.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
      result.push(sum / period);
    }
  }
  
  return result;
}

export function calculateMACD(prices, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const emaFast = calculateEMA(prices, fastPeriod);
  const emaSlow = calculateEMA(prices, slowPeriod);
  
  if (!emaFast || !emaSlow) return null;
  
  const macdLine = [];
  for (let i = 0; i < prices.length; i++) {
    if (emaFast[i] === null || emaSlow[i] === null) {
      macdLine.push(null);
    } else {
      macdLine.push(emaFast[i] - emaSlow[i]);
    }
  }
  
  const validMACD = macdLine.filter(v => v !== null);
  const rawSignalLine = calculateEMA(validMACD, signalPeriod);
  
  const signalLine = [];
  let signalIdx = 0;
  for (let i = 0; i < macdLine.length; i++) {
    if (macdLine[i] === null) {
      signalLine.push(null);
    } else {
      signalLine.push(rawSignalLine[signalIdx] || null);
      signalIdx++;
    }
  }
  
  const histogram = [];
  for (let i = 0; i < macdLine.length; i++) {
    if (macdLine[i] === null || signalLine[i] === null) {
      histogram.push(null);
    } else {
      histogram.push(macdLine[i] - signalLine[i]);
    }
  }
  
  return {
    macd: macdLine,
    signal: signalLine,
    histogram
  };
}

export function calculateBollingerBands(prices, period = 20, stdDev = 2) {
  const sma = calculateSMA(prices, period);
  const upper = [];
  const lower = [];
  
  for (let i = 0; i < prices.length; i++) {
    if (sma[i] === null) {
      upper.push(null);
      lower.push(null);
    } else {
      const slice = prices.slice(Math.max(0, i - period + 1), i + 1);
      const mean = sma[i];
      const variance = slice.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / slice.length;
      const std = Math.sqrt(variance);
      
      upper.push(mean + stdDev * std);
      lower.push(mean - stdDev * std);
    }
  }
  
  return { middle: sma, upper, lower };
}

export function calculateVWAP(high, low, close, volume) {
  const typicalPrice = [];
  const cumulativeTPV = [];
  const cumulativeVolume = [];
  const vwap = [];
  
  for (let i = 0; i < close.length; i++) {
    const tp = (high[i] + low[i] + close[i]) / 3;
    typicalPrice.push(tp);
    
    const ctpv = i === 0 ? tp * volume[i] : cumulativeTPV[i - 1] + tp * volume[i];
    cumulativeTPV.push(ctpv);
    
    const cv = i === 0 ? volume[i] : cumulativeVolume[i - 1] + volume[i];
    cumulativeVolume.push(cv);
    
    vwap.push(cv > 0 ? ctpv / cv : null);
  }
  
  return vwap;
}

export function calculateATR(high, low, close, period = 14) {
  const trueRanges = [];
  
  for (let i = 0; i < close.length; i++) {
    if (i === 0) {
      trueRanges.push(high[i] - low[i]);
    } else {
      const tr = Math.max(
        high[i] - low[i],
        Math.abs(high[i] - close[i - 1]),
        Math.abs(low[i] - close[i - 1])
      );
      trueRanges.push(tr);
    }
  }
  
  return calculateSMA(trueRanges, period);
}

export function calculateStochastic(high, low, close, period = 14) {
  const k = [];
  
  for (let i = 0; i < close.length; i++) {
    if (i < period - 1) {
      k.push(null);
    } else {
      const highMax = Math.max(...high.slice(i - period + 1, i + 1));
      const lowMin = Math.min(...low.slice(i - period + 1, i + 1));
      const stoch = ((close[i] - lowMin) / (highMax - lowMin)) * 100;
      k.push(stoch);
    }
  }
  
  const d = calculateSMA(k.filter(v => v !== null), 3);
  
  const dResult = [];
  let dIdx = 0;
  for (let i = 0; i < k.length; i++) {
    if (k[i] === null) {
      dResult.push(null);
    } else {
      dResult.push(d[dIdx] || null);
      dIdx++;
    }
  }
  
  return { k, d: dResult };
}

export function calculateVolumeProfile(prices, volume, bins = 20) {
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const binSize = (maxPrice - minPrice) / bins;
  
  const profile = Array(bins).fill(0);
  
  for (let i = 0; i < prices.length; i++) {
    const binIndex = Math.min(
      Math.floor((prices[i] - minPrice) / binSize),
      bins - 1
    );
    profile[binIndex] += volume[i];
  }
  
  const maxVol = Math.max(...profile);
  const poc = profile.indexOf(maxVol);
  
  return {
    profile,
    bins: Array(bins).fill(0).map((_, i) => minPrice + (i + 0.5) * binSize),
    poc: minPrice + (poc + 0.5) * binSize,
    valueArea: profile.reduce((sum, v, i) => v > maxVol * 0.7 ? sum + profile[i] : sum, 0)
  };
}

export function detectCandlestickPatterns(prices) {
  const patterns = [];
  
  for (let i = 1; i < prices.length; i++) {
    const current = prices[i];
    const previous = prices[i - 1];
    const change = ((current - previous) / previous) * 100;
    
    if (change > 3) {
      patterns.push({ time: i, type: 'bullish_engulfing', strength: change });
    } else if (change < -3) {
      patterns.push({ time: i, type: 'bearish_engulfing', strength: Math.abs(change) });
    }
  }
  
  return patterns;
}

export function calculateAllIndicators(data) {
  const prices = data.map(d => d.price);
  const high = data.map(d => d.high || d.price * 1.02);
  const low = data.map(d => d.low || d.price * 0.98);
  const volume = data.map(d => d.volume || 10000000);
  
  const rsi = calculateRSI(prices, 14);
  const ema9 = calculateEMA(prices, 9);
  const ema21 = calculateEMA(prices, 21);
  const sma20 = calculateSMA(prices, 20);
  const macd = calculateMACD(prices);
  const bollinger = calculateBollingerBands(prices, 20, 2);
  const vwap = calculateVWAP(high, low, prices, volume);
  const atr = calculateATR(high, low, prices, 14);
  const stochastic = calculateStochastic(high, low, prices, 14);
  
  return data.map((d, i) => ({
    ...d,
    rsi: rsi ? rsi[i] : null,
    ema9: ema9 ? ema9[i] : null,
    ema21: ema21 ? ema21[i] : null,
    sma20: sma20 ? sma20[i] : null,
    macd: macd?.macd ? macd.macd[i] : null,
    macdSignal: macd?.signal ? macd.signal[i] : null,
    macdHist: macd?.histogram ? macd.histogram[i] : null,
    bbUpper: bollinger?.upper ? bollinger.upper[i] : null,
    bbMiddle: bollinger?.middle ? bollinger.middle[i] : null,
    bbLower: bollinger?.lower ? bollinger.lower[i] : null,
    vwap: vwap ? vwap[i] : null,
    atr: atr ? atr[i] : null,
    stochK: stochastic?.k ? stochastic.k[i] : null,
    stochD: stochastic?.d ? stochastic.d[i] : null
  }));
}

export const generateAdvancedSignals = (dataWithIndicators, strategy = 'RSI') => {
  const signals = [];
  let isLong = false;
  let isShort = false;

  const generateRSISignals = (data) => {
    const rsiSignals = [];
    let hasPosition = false;
    
    for (let i = 1; i < data.length; i++) {
      const curr = data[i];
      const prev = data[i - 1];

      if (curr.rsi === null || prev.rsi === null) continue;

      if (prev.rsi <= 30 && curr.rsi > 30 && !hasPosition) {
        rsiSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'buy', price: curr.price, reason: 'RSI Oversold' });
        hasPosition = true;
      } else if (prev.rsi >= 70 && curr.rsi < 70 && hasPosition) {
        rsiSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'sell', price: curr.price, reason: 'RSI Overbought' });
        hasPosition = false;
      }
    }
    return rsiSignals;
  };

  const generateMACDSignals = (data) => {
    const macdSignals = [];
    let hasPosition = false;
    
    for (let i = 1; i < data.length; i++) {
      const curr = data[i];
      const prev = data[i - 1];

      if (curr.macd === null || prev.macd === null || curr.macdSignal === null) continue;

      if (prev.macd <= prev.macdSignal && curr.macd > curr.macdSignal && !hasPosition) {
        macdSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'buy', price: curr.price, reason: 'MACD Cross Up' });
        hasPosition = true;
      } else if (prev.macd >= prev.macdSignal && curr.macd < curr.macdSignal && hasPosition) {
        macdSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'sell', price: curr.price, reason: 'MACD Cross Down' });
        hasPosition = false;
      }
    }
    return macdSignals;
  };

  const generateEMACrossSignals = (data) => {
    const emaSignals = [];
    let hasPosition = false;
    
    for (let i = 1; i < data.length; i++) {
      const curr = data[i];
      const prev = data[i - 1];

      if (curr.ema9 === null || curr.ema21 === null || prev.ema9 === null || prev.ema21 === null) continue;

      if (prev.ema9 <= prev.ema21 && curr.ema9 > curr.ema21 && !hasPosition) {
        emaSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'buy', price: curr.price, reason: 'EMA Cross Up' });
        hasPosition = true;
      } else if (prev.ema9 >= prev.ema21 && curr.ema9 < curr.ema21 && hasPosition) {
        emaSignals.push({ timestamp: curr.timestamp, time: curr.time, type: 'sell', price: curr.price, reason: 'EMA Cross Down' });
        hasPosition = false;
      }
    }
    return emaSignals;
  };

  if (strategy === 'RSI' || strategy === 'RSI_DIVERGENCE') {
    signals.push(...generateRSISignals(dataWithIndicators));
  }
  
  if (strategy === 'MACD_CROSS') {
    signals.push(...generateMACDSignals(dataWithIndicators));
  }
  
  if (strategy === 'BREAKOUT_MOMENTUM') {
    signals.push(...generateEMACrossSignals(dataWithIndicators));
  }

  if (strategy === 'ALL' || signals.length === 0) {
    signals.push(...generateRSISignals(dataWithIndicators));
    signals.push(...generateMACDSignals(dataWithIndicators));
    signals.push(...generateEMACrossSignals(dataWithIndicators));
  }

  signals.sort((a, b) => a.timestamp - b.timestamp);
  
  return signals;
};

export default {
  calculateRSI,
  calculateEMA,
  calculateSMA,
  calculateMACD,
  calculateBollingerBands,
  calculateVWAP,
  calculateATR,
  calculateStochastic,
  calculateVolumeProfile,
  detectCandlestickPatterns,
  calculateAllIndicators,
  generateAdvancedSignals
};
