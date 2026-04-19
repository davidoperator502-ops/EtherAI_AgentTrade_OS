import Decimal from 'decimal.js';

Decimal.set({
    precision: 20,
    rounding: Decimal.ROUND_HALF_UP,
    toExpNeg: -9,
    toExpPos: 21,
    minE: -9,
    maxE: 21
});

export function calculatePnL(entryPrice, exitPrice, size, fee, side) {
    const entry = new Decimal(entryPrice || 0);
    const exit = new Decimal(exitPrice || 0);
    const sz = new Decimal(size || 0);
    const f = new Decimal(fee || 0);
    
    if (entry.isZero() || exit.isZero() || sz.isZero()) {
        return 0;
    }
    
    const rawPnL = side === 'buy'
        ? exit.minus(entry).times(sz)
        : entry.minus(exit).times(sz);
    
    return rawPnL.minus(f).toNumber();
}

export function calculateMTM(entryPrice, currentPrice, size, fee, side) {
    const entry = new Decimal(entryPrice || 0);
    const current = new Decimal(currentPrice || 0);
    const sz = new Decimal(size || 0);
    const f = new Decimal(fee || 0);
    
    if (entry.isZero() || current.isZero() || sz.isZero()) {
        return 0;
    }
    
    const rawMTM = side === 'buy'
        ? current.minus(entry).times(sz)
        : entry.minus(current).times(sz);
    
    return rawMTM.minus(f).toNumber();
}

export function calculateNotional(price, size) {
    const p = new Decimal(price || 0);
    const s = new Decimal(size || 0);
    return p.times(s).toNumber();
}

export function calculateFee(notional, feeRate) {
    const n = new Decimal(notional || 0);
    const rate = new Decimal(feeRate || 0.001);
    return n.times(rate).toNumber();
}

export function calculateSlippage(price, slippagePercent, isBuy) {
    const p = new Decimal(price || 0);
    const slip = new Decimal(slippagePercent || 0);
    
    if (isBuy) {
        return p.times(new Decimal(1).plus(slip)).toNumber();
    } else {
        return p.times(new Decimal(1).minus(slip)).toNumber();
    }
}

export function toDecimal(value) {
    return new Decimal(value || 0);
}

export function toFixed(value, decimals = 8) {
    return new Decimal(value || 0).toFixed(decimals);
}

export function safeAdd(a, b) {
    return new Decimal(a || 0).plus(new Decimal(b || 0)).toNumber();
}

export function safeSubtract(a, b) {
    return new Decimal(a || 0).minus(new Decimal(b || 0)).toNumber();
}

export function safeMultiply(a, b) {
    return new Decimal(a || 0).times(new Decimal(b || 0)).toNumber();
}

export function safeDivide(a, b) {
    const divisor = new Decimal(b || 0);
    if (divisor.isZero()) return 0;
    return new Decimal(a || 0).dividedBy(divisor).toNumber();
}

export function safePercentChange(oldValue, newValue) {
    const old = new Decimal(oldValue || 0);
    const n = new Decimal(newValue || 0);
    
    if (old.isZero()) return 0;
    return n.minus(old).dividedBy(old).times(100).toNumber();
}

export function roundToDecimalPlaces(value, decimals = 8) {
    const d = new Decimal(value || 0);
    return d.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
}
