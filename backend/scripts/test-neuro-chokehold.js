/**
 * VALIDATION SCRIPT: TRAILING STOP ASYMPTOTIC (NEURO-CHOKEHOLD)
 * Tests the ratchet and peak decay logic with mock trades.
 */

const LEVERAGE = 3;
const TRAIL_TIER1_BUFFER_ATR = 0.8;
const TRAIL_TIER2_BUFFER_ATR = 0.4;
const TRAIL_TIER3_BUFFER_ATR = 0.15;
const TRAIL_TIER4_PARABOLIC_ATR = 0.05;
const PROFIT_LOCK_SL_BUFFER_ATR = 0.3;
const PEAK_DECAY_MIN = 8;

function validateLogic(trade, currentPrice, lastPeakTimeOffsetMin = 0) {
    console.log(`\n--- Validating ${trade.symbol} (${trade.direction}) ---`);
    console.log(`Entry: ${trade.entry} | Current: ${currentPrice} | Old SL: ${trade.stopLoss}`);

    trade.maxPnLReached = trade.maxPnLReached || 0;
    trade.lastPeakTime = trade.lastPeakTime || (Date.now() - (lastPeakTimeOffsetMin * 60000));

    const atr = trade.atr || trade.entry * 0.025;
    let currentSL = trade.stopLoss;
    let bestSL = currentSL;

    // Cálculo de PnL Levered Actual
    let pnlLevered = 0;
    if (trade.direction === 'buy') {
        pnlLevered = ((currentPrice - trade.entry) / trade.entry) * LEVERAGE * 100;
    } else {
        pnlLevered = ((trade.entry - currentPrice) / trade.entry) * LEVERAGE * 100;
    }

    console.log(`PnL Levered Actual: ${pnlLevered.toFixed(2)}%`);

    // Actualización de High-Water Mark
    if (pnlLevered > trade.maxPnLReached) {
        console.log(`🏔️ NUEVO PICO ALCANZADO: ${pnlLevered.toFixed(2)}%`);
        trade.maxPnLReached = pnlLevered;
        trade.lastPeakTime = Date.now();
    } else {
        console.log(`Pico Anterior (HWM): ${trade.maxPnLReached.toFixed(2)}%`);
    }

    // Asignación Asintótica de Tier
    let activeBuffer = null;
    if (trade.maxPnLReached > 8.0) activeBuffer = TRAIL_TIER4_PARABOLIC_ATR;
    else if (trade.maxPnLReached > 5.0) activeBuffer = TRAIL_TIER3_BUFFER_ATR;
    else if (trade.maxPnLReached > 3.5) activeBuffer = TRAIL_TIER2_BUFFER_ATR;
    else if (trade.maxPnLReached > 2.0) activeBuffer = TRAIL_TIER1_BUFFER_ATR;
    else if (trade.maxPnLReached > 1.5) activeBuffer = PROFIT_LOCK_SL_BUFFER_ATR;

    console.log(`Active Buffer Tier: ${activeBuffer || 'None'}`);

    if (activeBuffer !== null) {
        let newSL;
        if (trade.direction === 'buy') {
            newSL = currentPrice - (atr * activeBuffer);
            if (newSL > bestSL + (atr * 0.01)) {
                console.log(`⚙️ RATCHET UP: ${bestSL.toFixed(4)} -> ${newSL.toFixed(4)}`);
                bestSL = newSL;
            }
        } else {
            newSL = currentPrice + (atr * activeBuffer);
            if (newSL < bestSL - (atr * 0.01)) {
                console.log(`⚙️ RATCHET DOWN: ${bestSL.toFixed(4)} -> ${newSL.toFixed(4)}`);
                bestSL = newSL;
            }
        }
    }

    // Castigo Peak-Decay
    const peakAgeMin = (Date.now() - trade.lastPeakTime) / 60000;
    console.log(`Peak Age: ${peakAgeMin.toFixed(2)} min`);
    if (peakAgeMin > PEAK_DECAY_MIN) {
        console.log(`⚡ PEAK DECAY DETECTED (> ${PEAK_DECAY_MIN} min)`);
        const decayBuffer = (activeBuffer || TRAIL_TIER1_BUFFER_ATR) * 0.8;
        console.log(`Decay Buffer (Tighter): ${decayBuffer.toFixed(4)}`);
        let decaySL;
        if (trade.direction === 'buy') {
            decaySL = currentPrice - (atr * decayBuffer);
            if (decaySL > bestSL + (atr * 0.01)) {
                console.log(`⚡ DECAY RATCHET UP: ${bestSL.toFixed(4)} -> ${decaySL.toFixed(4)}`);
                bestSL = decaySL;
            }
        } else {
            decaySL = currentPrice + (atr * decayBuffer);
            if (decaySL < bestSL - (atr * 0.01)) {
                console.log(`⚡ DECAY RATCHET DOWN: ${bestSL.toFixed(4)} -> ${decaySL.toFixed(4)}`);
                bestSL = decaySL;
            }
        }
    }

    console.log(`FINAL BEST SL: ${bestSL.toFixed(4)}`);
    return trade;
}

// TEST CASES
const mockTrade = {
    symbol: 'BTCUSDT',
    direction: 'buy',
    entry: 60000,
    stopLoss: 59000,
    atr: 500,
    firedAt: Date.now()
};

// Case 1: Reach Tier 3 (5% levered)
console.log("=== SCENARIO 1: PUMP TO 5% LEVERED ===");
validateLogic(mockTrade, 61000); // 1.66% spot = 5% levered

// Case 2: Price drops slightly, but HWM remains
console.log("\n=== SCENARIO 2: PRICE DROPS SLIGHTLY (HWM REMAINS) ===");
validateLogic(mockTrade, 60800); 

// Case 3: Momentum dies (Peak Decay)
console.log("\n=== SCENARIO 3: MOMENTUM DIES (PEAK DECAY) ===");
const mockTradeDecay = { ...mockTrade, maxPnLReached: 5.0, lastPeakTime: Date.now() - (10 * 60000) };
validateLogic(mockTradeDecay, 60800); 
