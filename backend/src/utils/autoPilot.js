import { RiskEngine } from '../core/riskEngine.js';
import { RegimeDetector } from '../core/regimeDetector.js';
import EmailAlerts from '../core/emailAlerts.js';
import { sendTradeCloseAlert } from '../../mailer.js';
import { emailCitadel } from '../core/emailCitadel.js';
import omniEngine from '../../omniEngine.js';
import forecastEngine from '../../forecastEngine.js';
import mlPredictorPro from '../core/mlPredictor.js';
import PredictiveAlertsPro from '../core/predictiveAlerts.js';
import { SWARM_CONFIG } from '../config/swarmConfig.js';
import fs from 'fs';

const MAX_HISTORY = 2000;

const SHADOW_FILE = './data/shadow-state.json';
const STRATEGY_FILE = './data/activeStrategy.json';

const DAILY_MAX_DRAWDOWN_PCT = 5;
const MAX_CONSECUTIVE_LOSSES = 3;
let dailyPnLStartBalance = null;
let consecutiveLosses = 0;

async function saveShadowStateAsync() {
    try {
        await fs.promises.writeFile(SHADOW_FILE, JSON.stringify(shadowState, null, 2));
    } catch (error) {
        console.error('[IRON EXECUTIONER] Error guardando estado:', error.message);
    }
}

if (typeof global.shadowState !== 'undefined') {
    shadowState = global.shadowState;
} else {
    global.shadowState = {
        bank: { balance: 100, equity: 100 },
        positions: [],
        currentPrices: {},
        killswitchActive: false,
        system: { autoPilot: true }
    };
    shadowState = global.shadowState;
}

let activeStrategy = {
    version: 0,
    emaShort: 9,
    emaLong: 21,
    rsiBuyThreshold: 35,
    rsiSellThreshold: 65,
    slPercent: 0.005,
    tpPercent: 0.01,
    tradeSize: 0.0005,
    enabled: false
};

import ccxt from 'ccxt';
const binancePublic = new ccxt.binance({ enableRateLimit: true });

let autoPilotState = {
    isActive: false,
    isProcessing: false,
    intervalId: null,
    baseIntervalMs: 60000,
    lastOrderTime: 0,
    currentBackoffMs: 0,
    lastRegime: null,
    bootSent: false,
    lastPrices: {}
};

global.autoPilotState = autoPilotState;

let broadcastFn = null;

function emitPortfolioUpdate() {
    if (global.io && global.shadowState?.portfolios) {
        global.io.emit('portfolios_updated', global.shadowState.portfolios);
        global.io.emit('omni_state_update', {
            portfolios: global.shadowState.portfolios,
            timestamp: Date.now()
        });
    }
}

async function sendPortfolioAlert(portfolio, type, data) {
    if (!global.telegramBot || !global.telegramBot.sendAlert) return;
    
    const icons = {
        'OPEN': '🟢',
        'CLOSE_WIN': '✅',
        'CLOSE_LOSS': '❌',
        'DRAWDOWN': '🛡️',
        'PAUSED': '⏸️',
        'RESUMED': '▶️'
    };
    
    let message = '';
    const fundName = portfolio.name || portfolio.id;
    
    switch (type) {
        case 'OPEN':
            message = `${icons.OPEN} <b>${fundName} ENTRY</b>\n\n` +
                `🎯 ${data.symbol} ${data.side.toUpperCase()}\n` +
                `💰 Size: $${data.size.toLocaleString()}\n` +
                `📊 ML Confidence: ${data.confidence}%`;
            break;
        case 'CLOSE_WIN':
            message = `${icons.CLOSE_WIN} <b>${fundName} WIN</b>\n\n` +
                `🎯 ${data.symbol} ${data.closeReason}\n` +
                `💰 PnL: +$${data.pnl.toFixed(2)}\n` +
                `📈 New Balance: $${data.newBalance.toLocaleString()}`;
            break;
        case 'CLOSE_LOSS':
            message = `${icons.CLOSE_LOSS} <b>${fundName} LOSS</b>\n\n` +
                `🎯 ${data.symbol} ${data.closeReason}\n` +
                `💰 PnL: -$${Math.abs(data.pnl).toFixed(2)}\n` +
                `📉 New Balance: $${data.newBalance.toLocaleString()}`;
            break;
        case 'DRAWDOWN':
            message = `${icons.DRAWDOWN} <b>${fundName} DRAWDOWN ALERT</b>\n\n` +
                `⚠️ Drawdown: ${data.drawdown.toFixed(2)}%\n` +
                `🛡️ Max: ${data.maxDrawdown}%\n` +
                `💰 Balance: $${data.balance.toLocaleString()}`;
            break;
        case 'PAUSED':
            message = `${icons.PAUSED} <b>${fundName} PAUSED</b>\n\n` +
                `⚠️ Fondo pausado por límite de drawdown\n` +
                `💰 Balance: $${data.balance.toLocaleString()}`;
            break;
    }
    
    if (message) {
        try {
            await global.telegramBot.sendAlert(message);
        } catch (e) {
            console.error('[PORTFOLIO ALERT] Error sending telegram:', e.message);
        }
    }
}

function loadShadowState() {
    console.log('[DEBUG] loadShadowState called, GOD_MODE_ENABLED:', process.env.GOD_MODE_ENABLED);
    try {
        shadowState = JSON.parse(fs.readFileSync(SHADOW_FILE, 'utf8'));
        console.log('[DEBUG] Current balance:', shadowState.bank.balance);
        if (!shadowState.positions) {
            shadowState.positions = Array.isArray(shadowState.positions) ? shadowState.positions : [];
        }
        if (!shadowState.tradesHistory) {
            shadowState.tradesHistory = [];
        }
        if (shadowState.totalRealizedPnl === undefined) {
            shadowState.totalRealizedPnl = 0;
        }
        if (shadowState.killswitchActive === undefined) {
            shadowState.killswitchActive = false;
        }
        if (!shadowState.system) {
            shadowState.system = { autoPilot: true };
        }
        
        if (process.env.GOD_MODE_ENABLED === 'true' && shadowState.bank.balance < Number(process.env.GOD_MODE_CAPITAL)) {
            console.log('[DEBUG] Applying God Mode...');
            shadowState.bank.balance = Number(process.env.GOD_MODE_CAPITAL);
            shadowState.bank.equity = Number(process.env.GOD_MODE_CAPITAL);
            try {
                fs.writeFileSync(SHADOW_FILE, JSON.stringify(shadowState, null, 2));
                console.log(`💰 [GOD MODE] Capital inyectado: $${shadowState.bank.balance.toLocaleString()} USD`);
            } catch (writeErr) {
                console.error('[GOD MODE] Error guardando estado:', writeErr.message);
            }
        } else {
            console.log('[DEBUG] God Mode NOT applied. Check conditions:', process.env.GOD_MODE_ENABLED === 'true', shadowState.bank.balance, Number(process.env.GOD_MODE_CAPITAL));
        }
        
        global.shadowState = shadowState;
    } catch (e) {
        shadowState = {
            bank: { balance: 100, equity: 100 },
            positions: [],
            tradesHistory: [],
            currentPrices: { 'BTCUSDT': 70000 },
            totalRealizedPnl: 0
        };
        
        if (process.env.GOD_MODE_ENABLED === 'true') {
            shadowState.bank.balance = Number(process.env.GOD_MODE_CAPITAL);
            shadowState.bank.equity = Number(process.env.GOD_MODE_CAPITAL);
        }
        
        global.shadowState = shadowState;
    }
}

function loadActiveStrategy() {
    try {
        activeStrategy = JSON.parse(fs.readFileSync(STRATEGY_FILE, 'utf8'));
    } catch (e) {
        activeStrategy = {
            version: 0,
            rsiBuyThreshold: 30,
            rsiSellThreshold: 70,
            enabled: false
        };
    }
}

function getBalance() {
    return shadowState.bank?.balance || 100;
}

function getCurrentPrice(symbol) {
    return shadowState.currentPrices?.[symbol] || autoPilotState.lastPrices?.[symbol] || 70000;
}

function getOpenPositions() {
    if (!shadowState.positions) return [];
    return Object.values(shadowState.positions).flat();
}

function getPositionsForSymbol(symbol) {
    if (!shadowState.positions) return [];
    return shadowState.positions[symbol] || [];
}

async function fetchPublicBinanceKlines(symbol, limit = 100, timeframe = '1m') {
    try {
        const ohlcv = await binancePublic.fetchOHLCV(symbol, timeframe, undefined, limit);
        return ohlcv;
    } catch (e) {
        console.error(`[AUTO-PILOT] Kline fetch error for ${symbol}:`, e.message);
        return [];
    }
}

async function fetchPrice(symbol) {
    try {
        const ticker = await binancePublic.fetchTicker(symbol);
        return ticker.last;
    } catch (e) {
        console.error(`[AUTO-PILOT] Price fetch error for ${symbol}:`, e.message);
        return null;
    }
}

async function fetchRSI(symbol) {
    try {
        const klines = await fetchPublicBinanceKlines(symbol, 14, '1m');
        if (klines.length < 14) return 50;
        
        let gains = 0, losses = 0;
        for (let i = klines.length - 13; i < klines.length; i++) {
            const change = klines[i][4] - klines[i - 1][4];
            if (change > 0) gains += change;
            else losses -= change;
        }
        
        const avgGain = gains / 14;
        const avgLoss = losses / 14;
        if (avgLoss === 0) return 100;
        
        const rs = avgGain / avgLoss;
        return 100 - (100 / (1 + rs));
    } catch (e) {
        console.error(`[AUTO-PILOT] RSI fetch error for ${symbol}:`, e.message);
        return 50;
    }
}

async function fetchTrend(symbol) {
    try {
        const klines = await fetchPublicBinanceKlines(symbol, 20, '5m');
        if (klines.length < 20) return { side: 'buy', strength: 0 };
        
        const emaShort = klines.slice(-9).reduce((sum, k) => sum + k[4], 0) / 9;
        const emaLong = klines.slice(-21).reduce((sum, k) => sum + k[4], 0) / 21;
        
        return {
            side: emaShort > emaLong ? 'buy' : 'sell',
            strength: Math.abs((emaShort - emaLong) / emaLong)
        };
    } catch (e) {
        console.error(`[AUTO-PILOT] Trend fetch error for ${symbol}:`, e.message);
        return { side: 'buy', strength: 0 };
    }
}

async function executeVirtualTrade(symbol, side, size, slPercent = 0.005, tpPercent = 0.01, reason = '', klinesAtEntry = [], options = {}) {
    const cleanSymbol = symbol;
    const execPrice = getCurrentPrice(cleanSymbol);
    const fee = size * execPrice * 0.001;
    const totalCost = side === 'buy' ? size * execPrice + fee : size * execPrice;
    
    if (side === 'buy' && getBalance() < totalCost) {
        return { success: false, message: 'Fondos insuficientes' };
    }
    
    let finalSlPercent = slPercent;
    let finalTpPercent = tpPercent;
    let slPrice = 0;
    let tpPrice = 0;
    
    const isLong = side === 'buy' || side === 'LONG';
    
    // ━━ OMNI-VOLATILITY v7.0 — ESCUDOS DINÁMICOS ATR ━━
    // Intentar leer ATR desde Redis para calcular SL/TP dinámicos
    let atrValue = null;
    try {
        const redisAtr = await global.swarmRedis?.get(`atr:${cleanSymbol}`);
        if (redisAtr && parseFloat(redisAtr) > 0) {
            atrValue = parseFloat(redisAtr);
        }
    } catch (_) {}

    if (atrValue && atrValue > 0) {
        // SL = Entry ± (ATR * 1.5)  |  TP = Entry ± (ATR * 3)
        const atrSlMultiplier = options?.slAtrMultiplier || 1.5;
        const atrTpMultiplier = options?.tpAtrMultiplier || 3.0;
        
        if (isLong) {
            slPrice = execPrice - (atrValue * atrSlMultiplier);
            tpPrice = execPrice + (atrValue * atrTpMultiplier);
        } else {
            slPrice = execPrice + (atrValue * atrSlMultiplier);
            tpPrice = execPrice - (atrValue * atrTpMultiplier);
        }
        
        finalSlPercent = Math.abs(execPrice - slPrice) / execPrice;
        finalTpPercent = Math.abs(tpPrice - execPrice) / execPrice;
        
        global.dispatchQuantLog('INFO', `📡 [ATR-SHIELD] ${cleanSymbol} ATR=${atrValue.toFixed(4)} | SL=${slPrice.toFixed(2)} | TP=${tpPrice.toFixed(2)}`);
    } else if (!tpPercent || tpPercent === 0 || tpPercent === "0.00") {
        finalTpPercent = 0.02;
        tpPrice = isLong ? execPrice * 1.02 : execPrice * 0.98;
        global.dispatchQuantLog('WARN', `🛡️ [RISK ENFORCER] TP $0.00 detectado. Forzando TP por defecto: $${tpPrice.toFixed(2)}`);
    } else {
        tpPrice = isLong ? execPrice * (1 + finalTpPercent) : execPrice * (1 - finalTpPercent);
    }
    
    if (!slPercent || slPercent === 0 || slPercent === "0.00") {
        finalSlPercent = 0.015;
        slPrice = isLong ? execPrice * 0.985 : execPrice * 1.015;
        global.dispatchQuantLog('WARN', `🛡️ [RISK ENFORCER] SL $0.00 detectado. Forzando SL por defecto: $${slPrice.toFixed(2)}`);
    } else {
        slPrice = isLong ? execPrice * (1 - finalSlPercent) : execPrice * (1 + finalSlPercent);
    }
    
    const newPosition = {
        id: Date.now().toString(),
        symbol: cleanSymbol,
        side: side,
        size: size,
        entryPrice: execPrice,
        slPrice: slPrice,
        tpPrice: tpPrice,
        slPercent: finalSlPercent,
        tpPercent: finalTpPercent,
        reason: reason,
        fee: fee,
        unrealizedPnl: 0,
        openedAt: Date.now(),
        klinesAtEntry: klinesAtEntry,
        usdMargin: options?.usdMargin || (size * execPrice),
        portfolioId: options?.portfolioId || null,
        portfolioName: options?.portfolioName || null
    };
    
    if (!shadowState.positions[cleanSymbol]) {
        shadowState.positions[cleanSymbol] = [];
    }
    shadowState.positions[cleanSymbol].push(newPosition);
    
    if (options?.portfolioId) {
        const pIndex = global.shadowState.portfolios?.findIndex(p => p.id === options.portfolioId);
        if (pIndex !== -1 && global.shadowState.portfolios[pIndex]) {
            global.shadowState.portfolios[pIndex].balance = side === 'buy'
                ? Number((global.shadowState.portfolios[pIndex].balance - totalCost).toFixed(8))
                : Number((global.shadowState.portfolios[pIndex].balance + (size * execPrice) - fee).toFixed(8));
            emitPortfolioUpdate();
        }
    } else {
        shadowState.bank.balance = side === 'buy' 
            ? shadowState.bank.balance - totalCost 
            : shadowState.bank.balance + (size * execPrice) - fee;
    }
    
    try {
        fs.writeFileSync(SHADOW_FILE, JSON.stringify(shadowState, null, 2));
    } catch (e) {
        console.error('[AUTO-PILOT] Error saving state:', e.message);
    }
    
    return { success: true, message: `Orden ${side} ejecutada`, position: newPosition };
}

async function getOmniData() {
    return await omniEngine.getOmniData();
}

async function getMLPrediction(symbol, klines = null) {
    if (!klines || klines.length < 200) {
        const defaultFeatures = { rsi: 50, emaDistance: 0, adx: 25, atr: 0.01, volumeRatio: 1, sentimentScore: 0, regime: 'LATERAL', trendStrength: 25 };
        const oldPredictor = (await import('../../mlPredictor.js')).default;
        const confidence = oldPredictor.predict(defaultFeatures);
        global.mlConfidenceCache[symbol] = confidence;
        return {
            direction: confidence >= 55 ? 'UP' : confidence <= 45 ? 'DOWN' : 'NEUTRAL',
            confidence: confidence,
            explanation: 'Modo degradado: red neuronal LSTM no disponible'
        };
    }
    
    const result = await mlPredictorPro.getPredictionWithKlines(klines, symbol);
    global.mlConfidence = result.confidence;
    global.mlExplanation = result.explanation;
    global.mlConfidenceCache[symbol] = result.confidence;
    return result;
}

async function checkAndClosePositions(currentPricesInput = null) {
    const executionId = `EXEC-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();
    let hadChanges = false;
    
    try {
        if (!shadowState) {
            shadowState = global.shadowState || { bank: { balance: 100 }, positions: [], currentPrices: {} };
        }
        
        if (!shadowState.positions) {
            shadowState.positions = [];
        }
        
        if (!Array.isArray(shadowState.positions)) {
            shadowState.positions = Object.values(shadowState.positions).flat();
        }
        
        if (!currentPricesInput || typeof currentPricesInput !== 'object') {
            return false;
        }
        
        const symbolsToCheck = Object.keys(currentPricesInput);
        
        for (const symbol of symbolsToCheck) {
            const currentPrice = Number(currentPricesInput[symbol]);
            
            if (!currentPrice || isNaN(currentPrice) || currentPrice <= 0) {
                continue;
            }
            
            shadowState.currentPrices[symbol] = currentPrice;
            global.shadowState = shadowState;
            
            const symbolPositions = shadowState.positions.filter(p => p && p.symbol === symbol);
            
            for (const pos of symbolPositions) {
                const posIndex = shadowState.positions.findIndex(p => p && p.id === pos.id);
                if (posIndex === -1) continue;
                
                const tpPrice = Number(pos.tpPrice);
                const slPrice = Number(pos.slPrice);
                const entryPrice = Number(pos.entryPrice);
                const size = Number(pos.size) || 0;
                const entryFee = Number(pos.fee) || 0;
                
                if (isNaN(tpPrice) || isNaN(slPrice) || isNaN(entryPrice) || size <= 0) {
                    continue;
                }
                
                const isLong = pos.side === 'buy' || pos.side === 'LONG';
                
                let shouldClose = false;
                let closeReason = '';
                let triggerPrice = 0;
                
                if (isLong) {
                    if (slPrice > 0 && currentPrice <= slPrice) {
                        shouldClose = true;
                        closeReason = 'STOP LOSS';
                        triggerPrice = slPrice;
                    } else if (tpPrice > 0 && currentPrice >= tpPrice) {
                        shouldClose = true;
                        closeReason = 'TAKE PROFIT';
                        triggerPrice = tpPrice;
                    }
                } else {
                    if (slPrice > 0 && currentPrice >= slPrice) {
                        shouldClose = true;
                        closeReason = 'STOP LOSS';
                        triggerPrice = slPrice;
                    } else if (tpPrice > 0 && currentPrice <= tpPrice) {
                        shouldClose = true;
                        closeReason = 'TAKE PROFIT';
                        triggerPrice = tpPrice;
                    }
                }
                
                if (!shouldClose) continue;
                
                const rawPnl = isLong 
                    ? (currentPrice - entryPrice) * size
                    : (entryPrice - currentPrice) * size;
                
                const exitFee = size * currentPrice * 0.0004;
                const totalPnl = rawPnl - entryFee - exitFee;
                const notional = entryPrice * size;
                const roe = notional > 0 ? (totalPnl / notional) * 100 : 0;
                const isWin = totalPnl >= 0;
                
                if (!dailyPnLStartBalance) {
                    dailyPnLStartBalance = shadowState.bank.balance;
                }
                
                const dailyPnLPercent = ((shadowState.bank.balance - dailyPnLStartBalance) / dailyPnLStartBalance) * 100;
                
                if (isWin) {
                    consecutiveLosses = 0;
                } else {
                    consecutiveLosses++;
                }
                
                const shouldTriggerKillswitch = dailyPnLPercent <= -DAILY_MAX_DRAWDOWN_PCT || consecutiveLosses >= MAX_CONSECUTIVE_LOSSES;
                
                if (shouldTriggerKillswitch && !global.shadowState.killswitchActive) {
                    global.shadowState.killswitchActive = true;
                    global.shadowState.system.autoPilot = false;
                    global.shadowState.system.lastKillTrigger = {
                        reason: dailyPnLPercent <= -DAILY_MAX_DRAWDOWN_PCT ? `Daily Drawdown: ${dailyPnLPercent.toFixed(2)}%` : `Consecutive Losses: ${consecutiveLosses}`,
                        time: Date.now()
                    };
                    
                    global.dispatchQuantLog('CRITICAL', `🛑 KILLSWITCH ACTIVADO! Razón: ${dailyPnLPercent <= -DAILY_MAX_DRAWDOWN_PCT ? `Drawdown diario: ${dailyPnLPercent.toFixed(2)}%` : `Pérdidas consecutivas: ${consecutiveLosses}`}`);
                    
                    emailCitadel.add('System', 'EMERGENCY_HALT', {
                        triggerType: dailyPnLPercent <= -DAILY_MAX_DRAWDOWN_PCT ? 'DAILY_DRAWDOWN' : 'CONSECUTIVE_LOSSES',
                        dailyPnLPercent: dailyPnLPercent,
                        consecutiveLosses: consecutiveLosses,
                        balance: shadowState.bank.balance,
                        startBalance: dailyPnLStartBalance,
                        time: new Date().toISOString()
                    });
                }
                
                if (pos.portfolioId) {
                    const pIndex = global.shadowState.portfolios?.findIndex(p => p.id === pos.portfolioId);
                    if (pIndex !== -1 && global.shadowState.portfolios[pIndex]) {
                        const portfolio = global.shadowState.portfolios[pIndex];
                        const newBalance = Number((portfolio.balance + totalPnl).toFixed(8));
                        portfolio.balance = newBalance;
                        global.dispatchQuantLog('INFO', `💰 [${pos.portfolioName || pos.portfolioId}] PnL de $${totalPnl.toFixed(2)} capitalizado. Nuevo balance: $${newBalance.toFixed(2)}`);
                        emitPortfolioUpdate();
                        
                        sendPortfolioAlert(portfolio, isWin ? 'CLOSE_WIN' : 'CLOSE_LOSS', {
                            symbol: pos.symbol,
                            pnl: totalPnl,
                            newBalance: newBalance,
                            closeReason: closeReason
                        });
                    }
                } else {
                    shadowState.bank.balance = Number((shadowState.bank.balance + totalPnl).toFixed(8));
                }
                hadChanges = true;
                
                const auditEntry = {
                    id: `CLOSE-${pos.id}-${Date.now()}`,
                    originalId: pos.id,
                    symbol: pos.symbol,
                    side: pos.side,
                    size: size,
                    entryPrice: entryPrice,
                    exitPrice: currentPrice,
                    triggerPrice: triggerPrice,
                    tpPrice: tpPrice,
                    slPrice: slPrice,
                    entryFee: entryFee,
                    exitFee: exitFee,
                    totalFees: entryFee + exitFee,
                    pnl: totalPnl,
                    realizedPnl: totalPnl,
                    netPnl: totalPnl,
                    roe: roe,
                    isWin: isWin,
                    slPercent: pos.slPercent,
                    tpPercent: pos.tpPercent,
                    reason: pos.reason,
                    openReason: pos.reason,
                    openedAt: pos.openedAt || pos.time,
                    closedAt: Date.now(),
                    closeReason: closeReason,
                    executionId: executionId,
                    portfolioId: pos.portfolioId || null,
                    portfolioName: pos.portfolioName || null
                };
                
                if (!shadowState.tradesHistory) shadowState.tradesHistory = [];
                shadowState.tradesHistory.push(auditEntry);
                if (shadowState.tradesHistory.length > MAX_HISTORY) {
                    shadowState.tradesHistory.shift();
                }
                
                shadowState.totalRealizedPnl = Number(((shadowState.totalRealizedPnl || 0) + totalPnl).toFixed(8));
                
                shadowState.positions.splice(posIndex, 1);
                global.shadowState = shadowState;
                
                if (global.io) {
                    const positionsWithLivePnl = shadowState.positions.map(pos => {
                        const cPrice = shadowState.currentPrices[pos.symbol] || pos.entryPrice;
                        const isLong = pos.side === 'buy' || pos.side === 'LONG';
                        const priceDiff = isLong ? (cPrice - pos.entryPrice) : (pos.entryPrice - cPrice);
                        const unrealizedPnl = (priceDiff * (pos.size || 0.00005));
                        return { ...pos, currentPrice: cPrice, unrealizedPnl };
                    });
                    
                    global.io.emit('omni_state_update', {
                        positions: positionsWithLivePnl,
                        realizedPnl: shadowState.totalRealizedPnl || 0,
                        balance: shadowState.bank.balance || 100,
                        timestamp: Date.now()
                    });
                }
                
                console.log(`⚡ [IRON EXECUTIONER] 🎯 ${isWin ? '✅' : '❌'} ${symbol} ${closeReason} | Entry: $${entryPrice} | Exit: $${currentPrice} | PnL: ${isWin ? '+' : ''}$${totalPnl.toFixed(4)} (${roe.toFixed(2)}%)`);
                
                global.dispatchQuantLog('TRADE', 
                    `[IRON EXECUTIONER] ${isWin ? '✅' : '❌'} ${symbol} ${closeReason} | PnL: ${isWin ? '+' : ''}$${totalPnl.toFixed(4)}`
                );
                
                try {
                    const portfolioName = pos.portfolioName || pos.portfolioId || 'Main';
                    const portfolio = global.shadowState.portfolios?.find(p => p.id === pos.portfolioId) || { balance: shadowState.bank.balance, initialBalance: shadowState.bank.balance };
                    const portfolioMetrics = getPortfolioMetrics(portfolio);
                    
                    const holdingTimeMs = pos.closedAt - pos.openedAt;
                    const holdingTime = holdingTimeMs > 3600000 
                        ? `${Math.floor(holdingTimeMs/3600000)}h ${Math.floor((holdingTimeMs%3600000)/60000)}m`
                        : `${Math.floor(holdingTimeMs/60000)}m`;
                    
                    const currentPriceClose = currentPrice;
                    
                    emailCitadel.add(portfolioName, 'CLOSE', { 
                        symbol: pos.symbol, 
                        netPnl: totalPnl,
                        tierName: pos.tierName || 'N/A',
                        entryPrice: pos.entryPrice,
                        exitPrice: currentPriceClose,
                        size: pos.size,
                        leverage: pos.leverage || 1,
                        side: pos.side?.toUpperCase() || 'SELL',
                        roe: roe,
                        fees: totalFees,
                        slippage: 0,
                        exitReason: closeReason,
                        holdingTime: holdingTime,
                        balance: shadowState.bank.balance,
                        portfolioPnL: portfolioMetrics.pnl,
                        portfolioPnLPct: portfolioMetrics.pnlPct,
                        maxDrawdown: portfolioMetrics.maxDrawdown,
                        totalTrades: portfolioMetrics.totalTrades,
                        winRate: portfolioMetrics.winRate,
                        avgWin: portfolioMetrics.avgWin,
                        avgLoss: portfolioMetrics.avgLoss,
                        rsi: currentRSI || 50,
                        ema12: indicators?.ema12 || 0,
                        ema50: indicators?.ema50 || 0,
                        ema200: indicators?.ema200 || 0,
                        adx: indicators?.adx || 0,
                        atr: indicators?.atr || 0,
                        sentiment: 'NEUTRAL',
                        pnlHistory: portfolioMetrics.pnlHistory
                    });
                } catch (emailErr) {
                    console.error(`[IRON EXECUTIONER] Error encolando email:`, emailErr.message);
                }
                
                if (global.io) {
                    global.io.emit('position_closed', auditEntry);
                    global.io.emit('live_positions', shadowState.positions);
                    global.io.emit('shadowState', {
                        balance: shadowState.bank.balance,
                        positions: shadowState.positions,
                        tradesHistory: shadowState.tradesHistory,
                        totalRealizedPnl: shadowState.totalRealizedPnl,
                        timestamp: Date.now()
                    });
                }
                
                if (pos.klinesAtEntry && Array.isArray(pos.klinesAtEntry) && pos.klinesAtEntry.length > 0) {
                    mlPredictorPro.reinforceLearning(pos.klinesAtEntry, totalPnl).catch(() => {});
                }
            }
        }
        
        if (hadChanges) {
            try {
                await saveShadowStateAsync();
            } catch (saveErr) {
                console.error(`[IRON EXECUTIONER] Error guardando estado:`, saveErr.message);
            }
        }
        
        return true;
        
    } catch (error) {
        console.error(`[IRON EXECUTIONER ${executionId}] ❌ Error:`, error.message);
        return false;
    }
}

async function getForecast(state) {
    const mainSymbol = global.fleetConfig?.activeSymbols?.[0] || SWARM_CONFIG.mainSymbol;
    const rsi = await fetchRSI(mainSymbol);
    const omniData = await omniEngine.getOmniData();
    return await forecastEngine.generateMacroProjection(state.balance, rsi, omniData);
}

async function decideTier(symbol, currentPrice, confidence, fundBalance = null, fundMode = null) {
    if (!global.fleetConfig || !global.fleetConfig.isRunning) {
        return { size: 0, name: 'OFFLINE' };
    }

    let fundSize, mode;
    
    if (fundBalance !== null && fundMode !== null) {
        fundSize = fundBalance;
        mode = fundMode;
    } else {
        fundSize = global.fleetConfig.activeCapital;
        mode = global.fleetConfig.mode || 'Balanced';
    }
    
    // ━━ DOCTRINA MAESTRA — MUNICIÓN PERFORANTE ━━
    // Posición fija inyectada por .env. Sin fallback peligroso.
    const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD);
    if (isNaN(POSITION_SIZE_USD)) throw new Error('[AUTOPILOT] Falta configuración crítica: POSITION_SIZE_USD');
    let finalTierSize = POSITION_SIZE_USD;

    const state = global.shadowState || { bank: { balance: 100 }, positions: [] };
    const maxPortfolioExposure = state.bank.balance * ((Number(process.env.MAX_PORTFOLIO_EXPOSURE_PERCENT) || 100) / 100);
    const currentExposure = (state.positions || []).reduce((sum, p) => sum + (p.usdMargin || 0), 0);

    if (currentExposure + finalTierSize > maxPortfolioExposure) {
        global.dispatchQuantLog('WARN', `🛡️ [RISK GUARD] Exposición máxima alcanzada (${currentExposure.toFixed(0)}/${maxPortfolioExposure.toFixed(0)} USD). Abortando trade en ${symbol}.`);
        return { size: 0, name: 'BLOCKED', currentExposure, maxPortfolioExposure, mode };
    }

    return { size: finalTierSize, name: 'PERFORANTE_V7', riskPercentage: (POSITION_SIZE_USD / fundSize * 100).toFixed(1), mode, currentExposure, maxPortfolioExposure };
}

async function evaluateSymbol(symbol) {
    try {
        const symbolPositions = getPositionsForSymbol(symbol);
        if (symbolPositions.length >= SWARM_CONFIG.maxPositionsPerSymbol) {
            global.dispatchQuantLog('INFO', `[SCANNER ${symbol}] Posición activa. Saltando...`);
            return;
        }
        
        const price = await fetchPrice(symbol);
        if (!price) {
            global.dispatchQuantLog('WARN', `[SCANNER ${symbol}] No se pudo obtener precio.`);
            if (global.healthSentinel) {
                global.healthSentinel.recordError('PRICE_FETCH', new Error(`No price for ${symbol}`));
            }
            return;
        }
        
        autoPilotState.lastPrices[symbol] = price;
        shadowState.currentPrices[symbol] = price;
        
        if (global.healthSentinel) {
            global.healthSentinel.updatePriceTimestamp(symbol);
        }
        
        const currentRSI = await fetchRSI(symbol);
        const trend = await fetchTrend(symbol);
        
        const klines_1D = await fetchPublicBinanceKlines(symbol, 200, '1d');
        const regimeData = RegimeDetector.getRegime(price, klines_1D);
        
        if (!regimeData.allowed) {
            global.dispatchQuantLog('WARN', `[SCANNER ${symbol}] ⛔ Régimen ${regimeData.regime} - Congelado`);
            return;
        }
        
        const omniData = await getOmniData();
        const mlPrediction = await getMLPrediction(symbol, klines_1D);
        
        if (mlPrediction.direction === 'UP' && mlPrediction.confidence > 75 && regimeData.directionFilter === 'LONG_ONLY') {
            global.dispatchQuantLog('INFO', `🧠 [ML ORACLE] ${mlPrediction.explanation}`);
        }
        if (mlPrediction.direction === 'DOWN' && mlPrediction.confidence > 75 && regimeData.directionFilter === 'SHORT_ONLY') {
            global.dispatchQuantLog('INFO', `🧠 [ML ORACLE] ${mlPrediction.explanation}`);
        }

        try {
            const klines_1m = await fetchPublicBinanceKlines(symbol, 60, '1m');
            if (klines_1m && klines_1m.length >= 60) {
                await PredictiveAlertsPro.scanFuture(klines_1m);
            }
        } catch (precogErr) {
            global.dispatchQuantLog('WARN', `[PRECOG ${symbol}] Error en escaneo predictivo: ${precogErr.message}`);
        }
        
        let tradeSide = null;
        if (mlPrediction.direction === 'UP' && currentRSI < 45 && omniData.onchainScore > 55 && regimeData.directionFilter === 'LONG_ONLY') tradeSide = 'LONG';
        if (mlPrediction.direction === 'DOWN' && currentRSI > 55 && omniData.onchainScore < 45 && regimeData.directionFilter === 'SHORT_ONLY') tradeSide = 'SHORT';
        
        const direction = tradeSide === 'LONG' ? 'buy' : tradeSide === 'SHORT' ? 'sell' : null;
        
        let tradeReason = '';
        if (tradeSide === 'LONG') {
            if (currentRSI < 30) tradeReason = 'RSI sobrevendido - Reversión a la media';
            else if (currentRSI < 45) tradeReason = 'RSI en zona de compra - Rebote en soporte EMA';
            else tradeReason = 'Confluencia bullish: ML UP + OmniScore alto + Régimen favorable';
        } else if (tradeSide === 'SHORT') {
            if (currentRSI > 70) tradeReason = 'RSI sobrecomprado - Reversión a la media';
            else if (currentRSI > 55) tradeReason = 'RSI en zona de venta - Presión vendedora';
            else tradeReason = 'Confluencia bearish: ML DOWN + OmniScore bajo + Régimen favorable';
        }
    
    const PORTFOLIO_STRATEGIES = {
        'Micro Scalper': { minConfidence: 85, slAtrMultiplier: 1.0, tpAtrMultiplier: 2.0, maxPositions: 2 },
        'Swing Hunter': { minConfidence: 70, slAtrMultiplier: 1.5, tpAtrMultiplier: 3.0, maxPositions: 3 },
        'Momentum Rider': { minConfidence: 75, slAtrMultiplier: 1.5, tpAtrMultiplier: 3.0, maxPositions: 4 },
        'Institutional': { minConfidence: 80, slAtrMultiplier: 2.0, tpAtrMultiplier: 4.0, maxPositions: 5 }
    };

    if (direction && mlPrediction.confidence >= 70) {
        const activePortfolios = (global.shadowState.portfolios || []).filter(p => p.isActive);
        
        if (activePortfolios.length === 0) {
            global.dispatchQuantLog('WARN', `[SCANNER ${symbol}] No hay portafolios activos.`);
            return;
        }
        
        await Promise.allSettled(activePortfolios.map(async (portfolio) => {
            try {
                if (!portfolio.symbols.includes(symbol)) return;
                
                const strategy = PORTFOLIO_STRATEGIES[portfolio.strategy] || PORTFOLIO_STRATEGIES['Balanced'];
                if (mlPrediction.confidence < strategy.minConfidence) {
                    global.dispatchQuantLog('INFO', `[${portfolio.name}] Confianza ${mlPrediction.confidence}% < ${strategy.minConfidence}% (${portfolio.strategy}). Saltando...`);
                    return;
                }
                
                const currentDrawdown = ((portfolio.initialBalance - portfolio.balance) / portfolio.initialBalance) * 100;
                if (currentDrawdown >= portfolio.maxDrawdownPct) {
                    global.dispatchQuantLog('WARN', `🛡️ Fondo ${portfolio.name} pausado por exceso de Drawdown (${currentDrawdown.toFixed(2)}%)`);
                    portfolio.isActive = false;
                    sendPortfolioAlert(portfolio, 'PAUSED', {
                        drawdown: currentDrawdown,
                        maxDrawdown: portfolio.maxDrawdownPct,
                        balance: portfolio.balance
                    });
                    emitPortfolioUpdate();
                    return;
                }
                
                const tierData = await decideTier(symbol, price, mlPrediction.confidence, portfolio.balance, portfolio.mode);
                
                if (tierData.size === 0) return;
                
                const cryptoSize = parseFloat((tierData.size / price).toFixed(6));
                const reason = `[${portfolio.name}] ${tradeReason} (ML: ${mlPrediction.confidence}%, ${portfolio.strategy})`;
                
                const existingPositions = getPositionsForSymbol(symbol);
                const alreadyHasPosition = existingPositions && existingPositions.length > 0;
                if (alreadyHasPosition) {
                    global.dispatchQuantLog('WARN', `[CANDADO] Ya hay posición abierta para ${symbol} en ${portfolio.name}. Omitiendo...`);
                    return;
                }
                
                global.dispatchQuantLog('TRADE', `[${portfolio.name}] 🎯 STRIKE: ${symbol} ${direction.toUpperCase()} | ${tierData.name} | $${tierData.size.toLocaleString()} USD | Strategy: ${portfolio.strategy}`);
                
                const result = await executeVirtualTrade(symbol, direction, cryptoSize, strategy.slPercent, strategy.tpPercent, reason, klines_1D, { 
                    usdMargin: tierData.size, 
                    tierName: tierData.name,
                    mlConfidence: mlPrediction.confidence,
                    exposure: tierData.currentExposure,
                    portfolioId: portfolio.id,
                    portfolioName: portfolio.name,
                    strategy: portfolio.strategy
                });
                
                if (result.success) {
                    global.dispatchQuantLog('TRADE', `🚀 [${portfolio.name}] ${symbol}: ${direction.toUpperCase()} | ${tierData.name} | $${tierData.size.toLocaleString()} USD`);
                    sendPortfolioAlert(portfolio, 'OPEN', {
                        symbol,
                        side: direction,
                        size: tierData.size,
                        confidence: mlPrediction.confidence
                    });
                    
                    const portfolioMetrics = getPortfolioMetrics(portfolio);
                    
                    emailCitadel.add(portfolio.name, 'OPEN', {
                        symbol,
                        tierName: tierData.name,
                        mlConfidence: mlPrediction.confidence,
                        entryPrice: entryPrice,
                        price: currentPrice,
                        size: tierData.size / currentPrice,
                        leverage: tierData.leverage || 1,
                        side: direction.toUpperCase(),
                        balance: portfolio.balance,
                        portfolioPnL: portfolioMetrics.pnl,
                        portfolioPnLPct: portfolioMetrics.pnlPct,
                        maxDrawdown: portfolioMetrics.maxDrawdown,
                        totalTrades: portfolioMetrics.totalTrades,
                        winRate: portfolioMetrics.winRate,
                        avgWin: portfolioMetrics.avgWin,
                        avgLoss: portfolioMetrics.avgLoss,
                        riskReward: tierData.riskReward || (tierData.tpPercent && tierData.slPercent ? (tierData.tpPercent / tierData.slPercent).toFixed(2) : 'N/A'),
                        rsi: currentRSI || 50,
                        ema12: 0,
                        ema50: 0,
                        ema200: 0,
                        adx: 25,
                        atr: 0.01,
                        sentiment: omniData.sentiment?.label || 'NEUTRAL',
                        pnlHistory: portfolioMetrics.pnlHistory
                    });
                }
            } catch (e) {
                console.error(`[MULTI-FUND] Error en portfolio ${portfolio.id}:`, e.message);
            }
        }));
    } else if (direction) {
        global.dispatchQuantLog('INFO', `[SCANNER ${symbol}] Señal detectada pero confianza ${mlPrediction.confidence}% < 70%. Esperando mejor momento.`);
    } else {
        global.dispatchQuantLog('INFO', `[SCANNER ${symbol}] RSI: ${currentRSI.toFixed(1)} | ML: ${mlPrediction.direction}(${mlPrediction.confidence}%) | Omni: ${omniData.globalMultiplier.toFixed(2)}x`);
    }
    
    } catch (error) {
        console.error(`🚨 [AUTOPILOT] Error crítico en evaluateSymbol(${symbol}):`, error.message);
        
        if (global.healthSentinel) {
            global.healthSentinel.recordError('EVALUATE_SYMBOL', error);
            global.healthSentinel.setAutopilotHealth(false);
        }
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'EVALUATE_SYMBOL_ERROR',
                message: `Error evaluando ${symbol}: ${error.message}`,
                symbol,
                timestamp: Date.now()
            });
        }
        
        global.dispatchQuantLog('ERROR', `❌ evaluateSymbol(${symbol}) falló: ${error.message}`);
    }
}

async function evaluateSwarm() {
    if (!autoPilotState.isActive || autoPilotState.isProcessing) return;
    
    if (global.shadowState.killswitchActive) {
        global.dispatchQuantLog('CRITICAL', '🛑 KILLSWITCH ACTIVADO: Operaciones de ML bloqueadas por exceso de riesgo. Intervención humana requerida.');
        autoPilotState.isProcessing = false;
        return;
    }
    
    const today = new Date().toDateString();
    if (autoPilotState.lastDate !== today) {
        dailyPnLStartBalance = shadowState.bank.balance;
        consecutiveLosses = 0;
        autoPilotState.lastDate = today;
        global.dispatchQuantLog('INFO', `📅 [DAILY RESET] Nuevo día: ${today}. Balance base: $${dailyPnLStartBalance.toFixed(2)}`);
    }
    
    const now = Date.now();
    const requiredWaitTime = autoPilotState.baseIntervalMs + autoPilotState.currentBackoffMs;
    
    if (now - autoPilotState.lastOrderTime < requiredWaitTime && autoPilotState.lastOrderTime > 0) {
        return;
    }
    
    autoPilotState.isProcessing = true;
    
    try {
        loadShadowState();
        loadActiveStrategy();
        
        await checkAndClosePositions();
        
        const activeSymbols = global.fleetConfig?.activeSymbols || SWARM_CONFIG.symbols;
        global.dispatchQuantLog('INFO', `🦅 [SWARM] Evaluando flota de ${activeSymbols.length} símbolos: ${activeSymbols.join(', ')}...`);
        
        const mainSymbol = global.fleetConfig?.activeSymbols?.[0] || SWARM_CONFIG.mainSymbol;
        const btcPrice = await fetchPrice(mainSymbol);
        if (btcPrice) {
            autoPilotState.lastPrices[mainSymbol] = btcPrice;
            shadowState.currentPrices[mainSymbol] = btcPrice;
        }
        
        const openPositions = getOpenPositions();
        if (openPositions.length >= SWARM_CONFIG.maxTotalPositions) {
            global.dispatchQuantLog('WARN', `[SWARM] Límite posiciones (${openPositions.length}/${SWARM_CONFIG.maxTotalPositions}). Esperando cierre...`);
            autoPilotState.lastOrderTime = now;
            autoPilotState.isProcessing = false;
            return;
        }
        
        const btcKlines1D = await fetchPublicBinanceKlines(SWARM_CONFIG.mainSymbol, 200, '1d');
        const globalRegime = RegimeDetector.getRegime(btcPrice, btcKlines1D);
        
        if (global.currentRegime !== globalRegime.regime) {
            global.currentRegime = globalRegime.regime;
        }
        
        if (!globalRegime.allowed) {
            // V224.0: Override - permitir trading incluso en modo lateral
            global.dispatchQuantLog('WARN', `[SWARM] Régimen LATERAL. OVERRIDE ACTIVADO: Operando en rango.`);
        }
        
        if (!autoPilotState.bootSent && globalRegime.regime !== 'INSUFFICIENT_DATA') {
            const currentRSI = await fetchRSI(SWARM_CONFIG.mainSymbol);
            const mlFeatures = {
                rsi: currentRSI,
                emaDistance: 0,
                adx: globalRegime.metrics?.trendStrength || 25,
                atr: globalRegime.metrics?.atr14 || 0.01,
                volumeRatio: 1,
                sentimentScore: 0,
                regime: globalRegime.regime,
                trendStrength: globalRegime.metrics?.trendStrength || 25
            };
            const mlPrediction = await getMLPrediction(SWARM_CONFIG.mainSymbol, mlFeatures);
            await EmailAlerts.sendBootReport(getBalance(), globalRegime.regime, mlPrediction.confidence);
            autoPilotState.bootSent = true;
        }
        
        if (autoPilotState.lastRegime && autoPilotState.lastRegime !== globalRegime.regime) {
            await EmailAlerts.sendRegimeShift(autoPilotState.lastRegime, globalRegime.regime, globalRegime.reason || "Cambio en estructura del mercado");
        }
        autoPilotState.lastRegime = globalRegime.regime;
        
        const forecast = await getForecast(shadowState);
        
        if (forecast.monthly.ruinProb > 5) {
            await EmailAlerts.sendRiskBreach(`Riesgo de ruina: ${forecast.monthly.ruinProb.toFixed(1)}%`, 'N/A');
            global.dispatchQuantLog('WARN', `[SWARM] Trade abortado: Ruina ${forecast.monthly.ruinProb.toFixed(1)}% > 5%`);
            autoPilotState.isProcessing = false;
            return;
        }
        
        for (const symbol of activeSymbols) {
            await evaluateSymbol(symbol);
        }
        
        const activePositions = getOpenPositions();
        if (activePositions.length > 0 && global.io) {
            const positionsWithPnl = activePositions.map(pos => {
                const currentPrice = shadowState.currentPrices[pos.symbol] || pos.entryPrice;
                const priceDiff = (currentPrice - pos.entryPrice) / pos.entryPrice;
                const pnl = pos.side === 'buy' 
                    ? priceDiff * pos.size * currentPrice 
                    : -priceDiff * pos.size * currentPrice;
                return {
                    ...pos,
                    currentPrice,
                    unrealizedPnl: pnl
                };
            });
            global.io.emit('live_positions', positionsWithPnl);
        }
        
        autoPilotState.lastOrderTime = now;
        
    } catch (e) {
        console.error('[SWARM] Error en evaluación:', e.message);
        autoPilotState.currentBackoffMs = 10000;
        autoPilotState.lastOrderTime = now;
    } finally {
        autoPilotState.isProcessing = false;
    }
}

async function start(broadcast) {
    // ============================================================
    // LEGACY KILL SWITCH V230.0 - AUTO-PILOT DESACTIVADO
    // Este módulo ha sido desactivado. El nuevo Enjambre HFT
    // (Scout, Operator, RiskManager) ahora maneja toda la lógica
    // de trading a través de Redis (ENTRY_VOTE -> trade_executed)
    // ============================================================
    console.log('[AUTO-PILOT] ⚠️ LEGACY KILL SWITCH ACTIVADO - Módulo desactivado');
    console.log('[AUTO-PILOT] 🛡️ El control ha sido delegado al Enjambre OMEGA PRIME via Redis');
    return { success: false, message: 'Legacy Kill Switch V230.0 activo - Enjambre HFT toma el control' };
}

// ============================================================
// LEGACY KILL SWITCH V230.0 - CÓDIGO ORIGINAL DESACTIVADO
// El código original de autoPilot.start() ha sido commented out.
// El nuevo Enjambre HFT (Scout, Operator, RiskManager) maneja
// toda la lógica de trading a través de Redis (ENTRY_VOTE).
// ============================================================

/*
async function start_legacy(broadcast) {
    if (autoPilotState.isActive) {
        console.log('[AUTO-PILOT] Ya está activo');
        return { success: false, message: 'Ya está activo' };
    }
    
    dailyPnLStartBalance = null;
    consecutiveLosses = 0;
    autoPilotState.lastDate = new Date().toDateString();
    
    broadcastFn = broadcast;
    loadShadowState();
    loadActiveStrategy();
    
    autoPilotState.isActive = true;
    autoPilotState.bootSent = false;
    autoPilotState.intervalId = setInterval(evaluateSwarm, SWARM_CONFIG.interval);
    
    global.dispatchQuantLog('INFO', "🟢 [AUTO-PILOT] Secuencia de arranque iniciada. Notificando al Comandante...");
    
    await mlPredictorPro.loadModel();
    
    if (process.env.GOD_MODE_ENABLED === 'true' && shadowState.bank.balance < Number(process.env.GOD_MODE_CAPITAL)) {
        shadowState.bank.balance = Number(process.env.GOD_MODE_CAPITAL);
        shadowState.bank.equity = Number(process.env.GOD_MODE_CAPITAL);
        global.shadowState = shadowState;
        try {
            fs.writeFileSync(SHADOW_FILE, JSON.stringify(shadowState, null, 2));
        } catch (e) { console.error('[GOD MODE] Error guardando estado:', e.message); }
        global.dispatchQuantLog('WARN', `💰 [FLEET COMMAND] GOD MODE ACTIVADO. Capital inyectado: $${shadowState.bank.balance.toLocaleString()} USD`);
    }
    
    const currentRSI = await fetchRSI(SWARM_CONFIG.mainSymbol);
    const klines_1D = await fetchPublicBinanceKlines(SWARM_CONFIG.mainSymbol, 200, '1d');
    const regimeData = RegimeDetector.getRegime(autoPilotState.lastPrices[SWARM_CONFIG.mainSymbol] || 70000, klines_1D);
    const mlPrediction = await getMLPrediction(SWARM_CONFIG.mainSymbol, klines_1D);
    await EmailAlerts.sendBootReport(shadowState.bank.balance, regimeData.regime, mlPrediction.confidence);
    autoPilotState.bootSent = true;
    
    const leviathanSymbols = (process.env.TARGET_SYMBOLS || 'BTCUSDT').split(',');
    global.dispatchQuantLog('INFO', '🦅 OMNI-SWARM V55.0 INICIADO');
    global.dispatchQuantLog('INFO', `Flota: ${leviathanSymbols.join(', ')}`);
    global.dispatchQuantLog('INFO', 'Kelly-ATR Shield + Exponential Backoff ACTIVADOS');
    global.dispatchQuantLog('WARN', `💰 [LEVIATHAN FLEET V84.1] GOD MODE: $${Number(process.env.GOD_MODE_CAPITAL || 0).toLocaleString()} USD | Max Exposición: ${process.env.MAX_PORTFOLIO_EXPOSURE_PERCENT || 10}%`);
    
    return { success: true, message: 'OMNI-SWARM V55.0 ACTIVADO con Kelly-ATR Shield' };
}
*/

function stop() {
    if (!autoPilotState.isActive) {
        return { success: false, message: 'No está activo' };
    }
    
    autoPilotState.isActive = false;
    if (autoPilotState.intervalId) {
        clearInterval(autoPilotState.intervalId);
        autoPilotState.intervalId = null;
    }
    
    console.log('🛑 [OMNI-SWARM] Skynet Autonomous Trading DETENIDO');
    global.dispatchQuantLog('INFO', '🛑 [OMNI-SWARM] Skynet Autonomous Trading DETENIDO');
    
    return { success: true, message: 'Piloto Automático DETENIDO' };
}

function getStatus() {
    const activeSymbols = global.fleetConfig?.activeSymbols || SWARM_CONFIG.symbols;
    return {
        isActive: autoPilotState.isActive,
        checkIntervalMs: SWARM_CONFIG.interval,
        lastOrderTime: autoPilotState.lastOrderTime,
        cooldownMs: autoPilotState.baseIntervalMs + autoPilotState.currentBackoffMs,
        currentBackoffMs: autoPilotState.currentBackoffMs,
        swarmSymbols: activeSymbols
    };
}

function setBroadcast(broadcast) {
    broadcastFn = broadcast;
}

function getOpenPositionsWithPnL() {
    const positions = getOpenPositions();
    if (positions.length === 0) return [];
    
    return positions.map(pos => {
        const currentPrice = shadowState.currentPrices[pos.symbol] || pos.entryPrice;
        const priceDiff = (currentPrice - pos.entryPrice) / pos.entryPrice;
        const pnl = pos.side === 'buy' 
            ? priceDiff * pos.size * currentPrice 
            : -priceDiff * pos.size * currentPrice;
        return {
            ...pos,
            currentPrice,
            unrealizedPnl: pnl
        };
    });
}

function getPortfolioMetrics(portfolio) {
    const trades = shadowState.tradesHistory?.filter(t => t.portfolioId === portfolio.id) || [];
    const wins = trades.filter(t => (t.realizedPnl || t.netPnl) > 0);
    const losses = trades.filter(t => (t.realizedPnl || t.netPnl) <= 0);
    
    const totalPnl = trades.reduce((sum, t) => sum + (t.realizedPnl || t.netPnl || 0), 0);
    const initialBalance = portfolio.initialBalance || portfolio.balance - totalPnl;
    const pnlPct = initialBalance > 0 ? (totalPnl / initialBalance) * 100 : 0;
    
    const winRate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
    const avgWin = wins.length > 0 ? wins.reduce((sum, t) => sum + (t.realizedPnl || t.netPnl || 0), 0) / wins.length : 0;
    const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((sum, t) => sum + (t.realizedPnl || t.netPnl || 0), 0) / losses.length) : 0;
    
    let peakBalance = initialBalance;
    let maxDrawdown = 0;
    let runningBalance = initialBalance;
    trades.forEach(t => {
        runningBalance += (t.realizedPnl || t.netPnl || 0);
        if (runningBalance > peakBalance) peakBalance = runningBalance;
        const drawdown = peakBalance > 0 ? ((peakBalance - runningBalance) / peakBalance) * 100 : 0;
        if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    });
    
    const pnlHistory = trades.slice(-10).map(t => t.realizedPnl || t.netPnl || 0);
    
    return {
        pnl: totalPnl,
        pnlPct: pnlPct,
        maxDrawdown: maxDrawdown,
        totalTrades: trades.length,
        winRate: winRate,
        avgWin: avgWin,
        avgLoss: avgLoss,
        pnlHistory: pnlHistory
    };
}

export default {
    start,
    stop,
    getStatus,
    setBroadcast,
    evaluateMarket: evaluateSwarm,
    checkAndClosePositions,
    getOpenPositionsWithPnL
};