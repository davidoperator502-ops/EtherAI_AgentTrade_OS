// EtherAI AgentTrade OS - Smart Fee Calculator v8.2
// Centraliza el cálculo de comisiones diferenciadas por mercado y tipo de orden

const FEE_TIERS = {
  SPOT_TAKER: 0.001,      // 0.1% spot taker (VIP 0 default)
  SPOT_MAKER: 0.0002,     // 0.02% spot maker
  FUTURES_TAKER: 0.0004,    // 0.04% USDT-M futures taker
  FUTURES_MAKER: 0.0002,     // 0.02% futures maker
  STANDARD: 0.001,        // 0.1% fallback
};

// Símbolos con comisiones especiales o discounts
const SPECIAL_FEE_SYMBOLS = {
  'BNBUSDT': { maker: 0.00015, taker: 0.00075 }, // BNB discount
  'BTCUSDT': { maker: 0.0002, taker: 0.001 },
  'ETHUSDT': { maker: 0.0002, taker: 0.001 },
  'SOLUSDT': { maker: 0.0002, taker: 0.001 },
  'PEPEUSDT': { maker: 0.0002, taker: 0.001 },
  'WIFUSDT': { maker: 0.0002, taker: 0.001 },
};

// Detectar si es futures
function isFuturesSymbol(symbol) {
  const s = symbol.toUpperCase();
  return s.includes('PERP') || s.includes('-M') || s.includes('USDT-M') || s.endsWith('_M');
}

// 🧠 Get Smart Fee Rate - determina tasa correcta según símbolo, tipo y exchange
export function getSmartFeeRate(symbol, isMaker = false, exchange = 'bybit') {
  const s = symbol.toUpperCase();

  // 0. Hyperliquid: tasa plana 0.035% taker (sin maker discount)
  if (exchange === 'hyperliquid') {
    return parseFloat(process.env.HYPERLIQUID_TAKER_FEE) || 0.00035;
  }

  // 1. Verificar símbolo especial (Bybit)
  if (SPECIAL_FEE_SYMBOLS[s]) {
    return isMaker ? SPECIAL_FEE_SYMBOLS[s].maker : SPECIAL_FEE_SYMBOLS[s].taker;
  }

  // 2. Diferenciar Spot vs Futures (Bybit)
  if (isFuturesSymbol(s)) {
    return isMaker ? FEE_TIERS.FUTURES_MAKER : FEE_TIERS.FUTURES_TAKER;
  }

  // 3. Default spot (Bybit)
  return isMaker ? FEE_TIERS.SPOT_MAKER : FEE_TIERS.SPOT_TAKER;
}

// 📊 Calcular fee amount desde notional
export function calculateFeeAmount(notional, symbol, isMaker = false) {
  const rate = getSmartFeeRate(symbol, isMaker);
  return notional * rate;
}

// 📊 Calcular fee para tamaño + precio (más común en el código)
export function calculateFeeFromSizeAndPrice(size, price, symbol, isMaker = false) {
  const notional = size * price;
  return calculateFeeAmount(notional, symbol, isMaker);
}

// 📊 Fee total entrada + salida (round trip)
export function calculateRoundTripFee(notional, symbol) {
  const entryFee = calculateFeeAmount(notional, symbol, false); // assume taker
  const exitFee = calculateFeeAmount(notional, symbol, false);
  return entryFee + exitFee;
}

// 📊 Log fee aplicado (para debugging)
export function logFeeApplied(symbol, side, isMaker, notional, fee) {
  const rate = getSmartFeeRate(symbol, isMaker);
  console.log(`[FEE] ${symbol} ${side} | ${isMaker ? 'MAKER' : 'TAKER'} | $${notional.toFixed(2)} → $${fee.toFixed(4)} (${(rate * 100).toFixed(2)}%)`);
}

export default {
  getSmartFeeRate,
  calculateFeeAmount,
  calculateFeeFromSizeAndPrice,
  calculateRoundTripFee,
  logFeeApplied,
  FEE_TIERS,
  SPECIAL_FEE_SYMBOLS
};