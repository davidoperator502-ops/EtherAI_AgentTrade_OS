import ccxt from 'ccxt';
import { RegimeDetector } from '../core/regimeDetector.js';

const binance = new ccxt.binance({ enableRateLimit: true });

const STRATEGIES = {
    trend_follower: {
        name: 'Trend Follower',
        description: 'EMA 9/21 crossover with trend confirmation',
        slPercent: 0.02,
        tpPercent: 0.03,
        riskPercent: 0.03,
        emaFast: 9,
        emaSlow: 21,
        trailingActivation: 0.015,
        trailingDistance: 0.008,
        partialTP: 0.02,
        partialPct: 0.5
    },
    range_trader: {
        name: 'Range Trader',
        description: 'Bollinger Bands mean reversion',
        slPercent: 0.015,
        tpPercent: 0.02,
        riskPercent: 0.05,
        bbPeriod: 20,
        bbStd: 2,
        trailingActivation: 0.01,
        trailingDistance: 0.005,
        partialTP: 0.015,
        partialPct: 0.5
    },
    momentum: {
        name: 'Momentum Hunter',
        description: 'RSI momentum with trend filter',
        slPercent: 0.015,
        tpPercent: 0.025,
        riskPercent: 0.04,
        rsiPeriod: 14,
        rsiLow: 35,
        rsiHigh: 65,
        trailingActivation: 0.012,
        trailingDistance: 0.006,
        partialTP: 0.018,
        partialPct: 0.5
    },
    volatility: {
        name: 'Volatility Breakout',
        description: 'ATR-based volatility breakouts',
        slPercent: 0.025,
        tpPercent: 0.04,
        riskPercent: 0.025,
        atrPeriod: 14,
        atrMultiplier: 2.5,
        trailingActivation: 0.02,
        trailingDistance: 0.01,
        partialTP: 0.03,
        partialPct: 0.5
    },
    support: {
        name: 'Support Bounce',
        description: 'Support/Resistance bounce trading',
        slPercent: 0.02,
        tpPercent: 0.035,
        riskPercent: 0.035,
        lookback: 20,
        trailingActivation: 0.015,
        trailingDistance: 0.008,
        partialTP: 0.025,
        partialPct: 0.5
    },
    smc: {
        name: 'Smart Money Concepts',
        description: 'Order block & liquidity sweep detection',
        slPercent: 0.018,
        tpPercent: 0.04,
        riskPercent: 0.04,
        lookback: 50,
        obLookback: 5,
        trailingActivation: 0.02,
        trailingDistance: 0.01,
        partialTP: 0.03,
        partialPct: 0.5
    }
};

async function fetchData(symbol, days, timeframe) {
    try {
        const limit = Math.min(days * 24 + 200, 2000);
        return await binance.fetchOHLCV(symbol, timeframe, undefined, limit);
    } catch (e) {
        console.error('[ERROR] Fetch failed:', e.message);
        return [];
    }
}

function calcSMA(arr, period) {
    if (arr.length < period) return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    return arr.slice(-period).reduce((a, b) => a + b, 0) / period;
}

function calcEMA(arr, period) {
    if (arr.length < period) return arr[arr.length - 1] || 0;
    const k = 2 / (period + 1);
    let ema = arr.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < arr.length; i++) {
        ema = arr[i] * k + ema * (1 - k);
    }
    return ema;
}

function calcRSI(arr, period = 14) {
    if (arr.length < period + 1) return 50;
    let gains = 0, losses = 0;
    for (let i = arr.length - period; i < arr.length; i++) {
        const diff = arr[i] - arr[i - 1];
        if (diff > 0) gains += diff;
        else losses -= diff;
    }
    const avgGain = gains / period;
    const avgLoss = losses / period;
    if (avgLoss === 0) return 100;
    return 100 - (100 / (1 + avgGain / avgLoss));
}

function calcATR(klines, period = 14) {
    if (klines.length < period + 1) return 0;
    let sum = 0;
    for (let i = klines.length - period; i < klines.length; i++) {
        const h = klines[i][2], l = klines[i][3], pc = klines[i-1][4];
        sum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
    return sum / period;
}

function calcBollinger(arr, period = 20, std = 2) {
    if (arr.length < period) return { upper: 0, middle: 0, lower: 0 };
    const sma = arr.slice(-period).reduce((a, b) => a + b, 0) / period;
    const variance = arr.slice(-period).reduce((s, c) => s + Math.pow(c - sma, 2), 0) / period;
    const stdev = Math.sqrt(variance);
    return { upper: sma + std * stdev, middle: sma, lower: sma - std * stdev };
}

function findSupportResistance(prices, lookback = 20) {
    const recent = prices.slice(-lookback);
    const high = Math.max(...recent);
    const low = Math.min(...recent);
    return { high, low };
}

function detectMarketRegime(closes, ema50, ema200) {
    const currentPrice = closes[closes.length - 1];
    const trendStrength = Math.abs(ema50 - ema200) / ema200 * 100;
    
    if (ema50 > ema200 && trendStrength > 1) return 'UPTREND';
    if (ema50 < ema200 && trendStrength > 1) return 'DOWNTREND';
    return 'SIDEWAY';
}

function findOrderBlocks(klines, highs, lows, closes, lookback = 50) {
    if (klines.length < lookback + 10) return { bullishOB: null, bearishOB: null };
    
    const recentKlines = klines.slice(-lookback);
    let bullishOB = null;
    let bearishOB = null;
    
    for (let i = recentKlines.length - 10; i > 5; i--) {
        const k = recentKlines[i];
        const prevK = recentKlines[i - 1];
        const nextK = recentKlines[i + 1];
        
        if (k[1] < prevK[4] && k[1] < nextK[1] && k[4] > prevK[4] && k[4] > nextK[1]) {
            if (!bullishOB || k[3] < bullishOB) bullishOB = k[3];
        }
        
        if (k[1] > prevK[4] && k[1] > nextK[1] && k[4] < prevK[4] && k[4] < nextK[1]) {
            if (!bearishOB || k[2] > bearishOB) bearishOB = k[2];
        }
    }
    
    return { bullishOB, bearishOB };
}

function findLiquiditySweep(prices, highs, lows, lookback = 20) {
    const recentHighs = highs.slice(-lookback);
    const recentLows = lows.slice(-lookback);
    const currentPrice = prices[prices.length - 1];
    
    const highestHigh = Math.max(...recentHighs);
    const lowestLow = Math.min(...recentLows);
    
    const aboveHigh = currentPrice >= highestHigh * 0.998;
    const belowLow = currentPrice <= lowestLow * 1.002;
    
    return { aboveHigh, belowLow, highestHigh, lowestLow };
}

async function runBacktest(symbol = 'BTC/USDT', days = 30, initialBalance = 100, timeframe = '1h', strategy = 'trend_follower') {
    const strat = STRATEGIES[strategy] || STRATEGIES.trend_follower;
    console.log(`\n🚀 [BACKTEST] ${strat.name} | ${days}d | ${timeframe}`);
    console.log(`📋 ${strat.description}`);
    
    const klines = await fetchData(symbol, days, timeframe);
    if (!klines.length) {
        return { success: false, error: 'No data', metrics: {} };
    }
    
    const closes = klines.map(k => k[4]);
    const highs = klines.map(k => k[2]);
    const lows = klines.map(k => k[3]);
    const volumes = klines.map(k => k[5]);
    
    let balance = initialBalance;
    let equity = initialBalance;
    let position = null;
    let partialClosed = false;
    const equityCurve = [];
    const trades = [];
    let wins = 0, losses = 0;
    let peak = initialBalance;
    let maxDD = 0;
    let cooldown = 0;
    
    const SL = strat.slPercent;
    const TP = strat.tpPercent;
    const RISK = 0.02;
    const TRAIL_ACT = strat.trailingActivation || 0.015;
    const TRAIL_DIST = strat.trailingDistance || 0.008;
    const PARTIAL_TP = strat.partialTP || 0.02;
    const PARTIAL_PCT = strat.partialPct || 0.5;
    const Fee = 0.002;
    
    const warmup = Math.max(200, days * 2);
    
    for (let i = warmup; i < klines.length; i++) {
        const price = closes[i];
        const ts = klines[i][0];
        
        if (cooldown > 0) cooldown--;
        
        const closesSlice = closes.slice(0, i + 1);
        const emaFast = calcEMA(closesSlice, strat.emaFast || 9);
        const emaSlow = calcEMA(closesSlice, strat.emaSlow || 21);
        const ema50 = calcEMA(closesSlice, 50);
        const ema200 = calcEMA(closesSlice, 200);
        const rsi = calcRSI(closesSlice, strat.rsiPeriod || 14);
        const atr = calcATR(klines.slice(0, i + 1), strat.atrPeriod || 14);
        const bb = calcBollinger(closesSlice, strat.bbPeriod || 20);
        
        const avgVol = volumes.slice(Math.max(0, i - 20), i).reduce((a, b) => a + b, 0) / 20;
        const volRatio = volumes[i] / avgVol;
        
        const sr = findSupportResistance(closes, strat.lookback || 20);
        const nearSupport = price < sr.low * 1.03;
        const nearResistance = price > sr.high * 0.97;
        
        const trend = price > emaFast && emaFast > emaSlow ? 'UP' : (price < emaFast && emaFast < emaSlow ? 'DOWN' : 'SIDEWAY');
        const marketRegime = detectMarketRegime(closesSlice, ema50, ema200);
        
        const klines_1D = klines.slice(0, i + 1);
        let regimeData = { allowed: true, directionFilter: undefined, sizeMultiplier: 1.0, regime: 'BACKTEST' };
        
        try {
            regimeData = RegimeDetector.getRegime(price, klines_1D);
        } catch (e) {
            regimeData = { allowed: true, directionFilter: undefined, sizeMultiplier: 1.0, regime: 'FALLBACK' };
        }
        
        const { bullishOB, bearishOB } = findOrderBlocks(klines.slice(0, i + 1), highs.slice(0, i + 1), lows.slice(0, i + 1), closesSlice, strat.obLookback || 5);
        const { aboveHigh, belowLow } = findLiquiditySweep(closesSlice, highs.slice(0, i + 1), lows.slice(0, i + 1), strat.lookback || 20);
        
        if (position) {
            let pnlPct = position.side === 'BUY' 
                ? (price - position.entry) / position.entry
                : (position.entry - price) / position.entry;
            
            let exitPrice = price;
            let reason = null;
            
            if (!partialClosed && pnlPct >= PARTIAL_TP) {
                const partialSize = position.size * PARTIAL_PCT;
                const partialPnl = pnlPct * partialSize * position.entry;
                const fee = partialSize * price * Fee;
                const netPnl = partialPnl - fee;
                
                balance += netPnl;
                position.size -= partialSize;
                partialClosed = true;
                
                trades.push({
                    id: trades.length + 1,
                    side: position.side,
                    entry: position.entry,
                    exit: price,
                    size: partialSize,
                    pnl: netPnl,
                    reason: 'PARTIAL_TP'
                });
                
                if (netPnl > 0) wins++;
                else losses++;
            }
            
            if (position.size > 0.00001) {
                const currentSL = position.side === 'BUY' 
                    ? position.entry * (1 - TRAIL_ACT) 
                    : position.entry * (1 + TRAIL_ACT);
                
                const trailTrigger = position.side === 'BUY'
                    ? price >= position.entry * (1 + TRAIL_ACT)
                    : price <= position.entry * (1 - TRAIL_ACT);
                
                if (trailTrigger) {
                    position.sl = position.side === 'BUY'
                        ? price * (1 - TRAIL_DIST)
                        : price * (1 + TRAIL_DIST);
                }
                
                const hitSL = position.side === 'BUY' ? price <= position.sl : price >= position.sl;
                const hitTP = position.side === 'BUY' ? price >= position.tp : price <= position.tp;
                
                if (hitSL || hitTP) {
                    pnlPct = position.side === 'BUY' 
                        ? (price - position.entry) / position.entry
                        : (position.entry - price) / position.entry;
                    
                    const pnl = pnlPct * position.size * position.entry;
                    const fee = position.size * price * Fee;
                    const netPnl = pnl - fee;
                    balance += netPnl;
                    
                    trades.push({
                        id: trades.length + 1,
                        side: position.side,
                        entry: position.entry,
                        exit: price,
                        size: position.size,
                        pnl: netPnl,
                        reason: hitTP ? 'TAKE_PROFIT' : 'STOP_LOSS'
                    });
                    
                    if (netPnl > 0) wins++;
                    else losses++;
                    
                    position = null;
                    partialClosed = false;
                    cooldown = 2;
                }
            } else {
                position = null;
                partialClosed = false;
                cooldown = 2;
            }
        }
        
        if (!position && cooldown === 0 && balance > initialBalance * 0.3) {
            let signal = null;
            
            const skipSideway = false; // Disabled for more trades in backtest
            
            if (strategy === 'trend_follower') {
                if (emaFast > emaSlow && trend !== 'DOWN') {
                    signal = { side: 'BUY', reason: 'EMA_CROSS_UP' };
                }
                if (emaFast < emaSlow && trend !== 'UP') {
                    signal = { side: 'SELL', reason: 'EMA_CROSS_DOWN' };
                }
            }
            else if (strategy === 'range_trader') {
                if (price < bb.lower * 1.02 || price < closes[i-1] * 0.995) {
                    signal = { side: 'BUY', reason: 'BB_LOW' };
                }
                if (price > bb.upper * 0.98 || price > closes[i-1] * 1.005) {
                    signal = { side: 'SELL', reason: 'BB_HIGH' };
                }
            }
            else if (strategy === 'momentum') {
                if (rsi < 40) {
                    signal = { side: 'BUY', reason: 'RSI_OVERSOLD' };
                }
                if (rsi > 60) {
                    signal = { side: 'SELL', reason: 'RSI_OVERBOUGHT' };
                }
            }
            else if (strategy === 'volatility') {
                if (price > closes[i-1] * 1.002) {
                    signal = { side: 'BUY', reason: 'PRICE_UP' };
                }
                if (price < closes[i-1] * 0.998) {
                    signal = { side: 'SELL', reason: 'PRICE_DOWN' };
                }
            }
            else if (strategy === 'support') {
                if (nearSupport) {
                    signal = { side: 'BUY', reason: 'SUPPORT_BOUNCE' };
                }
                if (nearResistance) {
                    signal = { side: 'SELL', reason: 'RESISTANCE_BOUNCE' };
                }
            }
            else if (strategy === 'smc') {
                if (belowLow || price < sr.low * 1.02) {
                    signal = { side: 'BUY', reason: 'LIQUIDITY_SWEEP_BUY' };
                }
                if (aboveHigh || price > sr.high * 0.98) {
                    signal = { side: 'SELL', reason: 'LIQUIDITY_SWEEP_SELL' };
                }
            }
            
            if (signal && regimeData.allowed) {
                const riskAmt = balance * RISK;
                const slDist = price * SL;
                const size = Math.min(riskAmt / slDist, balance * 0.4 / price);
                
                if (size > 0.00001) {
                    balance -= size * price;
                    position = {
                        side: signal.side,
                        entry: price,
                        size: size,
                        sl: signal.side === 'BUY' ? price * (1 - SL) : price * (1 + SL),
                        tp: signal.side === 'BUY' ? price * (1 + TP) : price * (1 - TP),
                        reason: signal.reason
                    };
                    partialClosed = false;
                }
            }
        }
        
        equity = balance + (position ? 
            (position.side === 'BUY' ? (price - position.entry) * position.size : (position.entry - price) * position.size) 
            : 0);
        
        if (equity > peak) peak = equity;
        const dd = (peak - equity) / peak;
        if (dd > maxDD) maxDD = dd;
        
        equityCurve.push({ timestamp: ts, equity: parseFloat(equity.toFixed(2)) });
    }
    
    if (position) {
        const price = closes[closes.length - 1];
        const pnlPct = position.side === 'BUY' ? (price - position.entry) / position.entry : (position.entry - price) / position.entry;
        const pnl = pnlPct * position.size * position.entry;
        balance += pnl;
        trades.push({ id: trades.length + 1, side: position.side, entry: position.entry, exit: price, size: position.size, pnl, reason: 'END' });
    }
    
    const total = wins + losses;
    const winRate = total ? wins / total * 100 : 0;
    const ret = ((balance - initialBalance) / initialBalance) * 100;
    
    const rets = [];
    for (let i = 1; i < equityCurve.length; i++) {
        if (equityCurve[i-1].equity > 0) {
            rets.push((equityCurve[i].equity - equityCurve[i-1].equity) / equityCurve[i-1].equity);
        }
    }
    const avgRet = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const stdDev = Math.sqrt(rets.length ? rets.reduce((s, r) => s + Math.pow(r - avgRet, 2), 0) / rets.length : 0);
    const sharpe = stdDev ? (avgRet * 8760) / (stdDev * Math.sqrt(8760)) : 0;
    
    console.log(`✅ ${strat.name} | Return: ${ret.toFixed(2)}% | Win: ${winRate.toFixed(1)}% | Trades: ${total} | MaxDD: ${(maxDD * 100).toFixed(1)}%`);
    
    return {
        success: true,
        metrics: {
            sharpeRatio: parseFloat(sharpe.toFixed(2)),
            maxDrawdown: parseFloat((maxDD * 100).toFixed(2)),
            winRate: parseFloat(winRate.toFixed(1)),
            totalReturn: parseFloat(ret.toFixed(2)),
            finalBalance: parseFloat(balance.toFixed(2)),
            totalTrades: total,
            wins, losses
        },
        equityCurve,
        trades
    };
}

export default { runBacktest };
