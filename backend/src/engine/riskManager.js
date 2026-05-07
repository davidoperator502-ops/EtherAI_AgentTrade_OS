import Redis from 'ioredis';
import ccxt from 'ccxt';
import { getSmartFeeRate } from '../utils/smartFees.js';
import { checkFeeViability, FEE_INTELLIGENCE_CONFIG_DEFAULTS } from '../utils/feeIntelligence.js';
// [v13.5.4] GROQ ORACLE DISABLED: Removed for agility and simplicity

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
  enableReadyCheck: true,
  connectTimeout: 15000
});

redis.on('error', (err) => {
  // Fencing: solo logear, NUNCA crashear el proceso por errores de Redis
  if (err.message.includes('ECONNREFUSED')) {
    console.error('[RISK] Redis ECONNREFUSED — reintentando automáticamente...');
  } else {
    console.error('[RISK] Redis error:', err.message);
  }
});

redis.on('connect', () => {
  console.log('[RISK] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT);
});

redis.on('ready', () => {
  console.log('[RISK] Redis READY — conexión establecida');
});

redis.on('close', () => {
  console.log('[RISK] Redis conexión cerrada — ioredis reintentará automáticamente');
});

redis.on('reconnecting', () => {
  console.log('[RISK] Redis reconectando...');
});

const exchange = new ccxt.binance({ enableRateLimit: true });

// ━━ OMNI-VOLATILITY ASIMÉTRICA v7.0 — ESCUDOS DINÁMICOS ATR ━━
// SL = Entry ± (ATR * 1.5)  |  TP = Entry ± (ATR * 3)
// ATR se lee desde Redis (CERO llamadas a APIs externas en evaluación)
// Solo fallback a exchange API si Redis no tiene datos
// v8.2: Cognitive Weights Adapter (cargado dinámicamente abajo)

const RISK_PARAMS = {
  maxRiskPerTrade: parseFloat(process.env.RISK_PER_TRADE) || 0.025,
  rewardRiskRatio: 2.5,
  atrMultiplierTarget: 3.0,   // TP = Entry ± (ATR * 3) — dinámico
  atrMultiplierStop: 1.5,     // SL = Entry ± (ATR * 1.5) — dinámico
};

// v8.2: Dynamic config (actualizado periódicamente)
let DYNAMIC_ATR_TP = 3.0;
let DYNAMIC_ATR_SL = 1.5;
let DYNAMIC_TRAILING = 0.005;
let DYNAMIC_SLIPPAGE = 0.02;

// ═══════════════════════════════════════════════════════════════════════
// 🛡️ COGNITIVE ADAPTER - Deshabilitado temporalmente (usa valores estáticos)
// ═══════════════════════════════════════════════════════════════════════
// Los valores dinámicos se pueden habilitar cuando cognitiveAdapter.js esté listo
// Por ahora usamos valores por defecto estáticos para estabilidad
const COGNITIVE = {
  atr_sl: 1.5,
  atr_tp: 3.0,
  trailing: 0.005,
  slippage: 0.02
};

console.log('[RISK] ✅ Cognitive mode: STATIC (disable for stability)');

// ━━ ELITE MODE v10.11 — CONFIDENCE THRESHOLD (Doctrina Maestra: lee de env) ━━
const isWarmupMode = process.env.WARMUP_MODE === 'true';
const CONFIDENCE_THRESHOLD_BASE = parseInt(process.env.CONFIDENCE_THRESHOLD);
if (isNaN(CONFIDENCE_THRESHOLD_BASE)) throw new Error('RiskManager: Missing CONFIDENCE_THRESHOLD');
const CONFIDENCE_THRESHOLD = isWarmupMode ? Math.max(CONFIDENCE_THRESHOLD_BASE - 5, 60) : CONFIDENCE_THRESHOLD_BASE;
console.log(`🛡️ [ELITE MODE ACTIVADO] Umbral mínimo de confianza: ${CONFIDENCE_THRESHOLD}% (Warmup: ${isWarmupMode ? 'ON' : 'OFF'})`);

setInterval(async () => {
    try {
        DYNAMIC_ATR_SL = COGNITIVE.atr_sl;
        DYNAMIC_ATR_TP = COGNITIVE.atr_tp;
        DYNAMIC_TRAILING = COGNITIVE.trailing;
    } catch {}
}, 30000);

const TRAILING_CONFIG = {
  breakEvenActivation: 0.003,
  trailingActivation: 0.015,
  trailingStep: 0.005,   // será dinámico
  checkInterval: 3000,
  useVolatilityAdapter: true,
  volatilityMultiplier: 0.5,
};

// ━━ DEFCON 1 — COLA DE LIQUIDACIÓN PRIORIZADA ━━
// En Flash Crash: cerrar posiciones en orden de pérdida más rápida
// Delay de 150ms entre cada cierre para respetar Rate Limit
const DEFCON_CONFIG = {
  liquidationDelayMs: 150,       // 150ms entre cada cierre
  flashCrashThreshold: -0.09,    // -9% activa DEFCON (cripto-realidad: -5% es ruido intradía)
  maxConcurrentClosures: 1,       // Cerrar de 1 en 1
};

const MAX_LEVERAGE = parseFloat(process.env.MAX_LEVERAGE);
if (isNaN(MAX_LEVERAGE)) throw new Error('RiskManager: Missing MAX_LEVERAGE');

// ═══════════════════════════════════════════════════════════════════════════════════
// 🦅 PROP FIRM SHIELD v1.0 — Protección Institucional (MT5)
// ═══════════════════════════════════════════════════════════════════════════════════
const PROP_FIRM_CONFIG = {
  ENABLED: process.env.PROP_FIRM_MODE === 'true',
  DAILY_DRAWDOWN_LIMIT: parseFloat(process.env.PROP_DAILY_DRAWDOWN_LIMIT || '5.0'), // 5%
  MAX_DRAWDOWN_LIMIT: parseFloat(process.env.PROP_MAX_DRAWDOWN_LIMIT || '10.0'),   // 10%
  INITIAL_BALANCE: parseFloat(process.env.PROP_INITIAL_BALANCE || '100000'),      // $100k por defecto
};

let propDailyStartBalance = 0;
let propFirmBreached = false;

async function checkPropFirmCompliance(currentEquity, redisClient) {
  if (!PROP_FIRM_CONFIG.ENABLED || propFirmBreached) return true;

  try {
    // 1. Cargar balance inicial del día desde Redis
    const today = new Date().toISOString().split('T')[0];
    const savedDate = await redisClient.get('prop:daily_date');
    
    if (savedDate !== today) {
      // Nuevo día: El balance de inicio es la equidad actual (regla estándar de Prop Firm)
      propDailyStartBalance = currentEquity;
      await redisClient.set('prop:daily_date', today);
      await redisClient.set('prop:daily_start_balance', propDailyStartBalance.toFixed(2));
      console.log(`[PROP-SHIELD] 🌅 Nuevo día detectado. Balance Inicial: $${propDailyStartBalance.toFixed(2)}`);
    } else {
      const savedBalance = await redisClient.get('prop:daily_start_balance');
      propDailyStartBalance = parseFloat(savedBalance) || PROP_FIRM_CONFIG.INITIAL_BALANCE;
    }

    // 2. Calcular Drawdown Diario
    const dailyDrawdown = ((propDailyStartBalance - currentEquity) / propDailyStartBalance) * 100;
    
    // 3. Calcular Drawdown Total (desde el balance inicial absoluto)
    const totalDrawdown = ((PROP_FIRM_CONFIG.INITIAL_BALANCE - currentEquity) / PROP_FIRM_CONFIG.INITIAL_BALANCE) * 100;

    // 4. Verificación de Brechas
    if (dailyDrawdown >= PROP_FIRM_CONFIG.DAILY_DRAWDOWN_LIMIT) {
      console.error(`[PROP-SHIELD] 🚨 BRECHA DE DRAWDOWN DIARIO: ${dailyDrawdown.toFixed(2)}% >= ${PROP_FIRM_CONFIG.DAILY_DRAWDOWN_LIMIT}%`);
      propFirmBreached = true;
    } else if (totalDrawdown >= PROP_FIRM_CONFIG.MAX_DRAWDOWN_LIMIT) {
      console.error(`[PROP-SHIELD] 🚨 BRECHA DE DRAWDOWN TOTAL: ${totalDrawdown.toFixed(2)}% >= ${PROP_FIRM_CONFIG.MAX_DRAWDOWN_LIMIT}%`);
      propFirmBreached = true;
    }

    if (propFirmBreached) {
      console.error(`[PROP-SHIELD] ⚡ CORTOCIRCUITO ACTIVADO: Deshabilitando Trading en Vivo.`);
      await redisClient.set('LIVE_TRADING_ENABLED', 'false');
      // Alerta por Telegram/Mail debería dispararse aquí
      return false;
    }

    return true;
  } catch (e) {
    console.error(`[PROP-SHIELD] Error en cumplimiento:`, e.message);
    return true; // Fallback seguro
  }
}

// ═══════════════════════════════════════════════════════════════════════════════════
// 🛡️ DOCTRINA DE TITANIO V3.0 — Interés Compuesto Dinámico
// ═══════════════════════════════════════════════════════════════════════════════════

const EXECUTOR_MODE_TITANIUM = process.env.EXECUTOR_MODE;
if (!EXECUTOR_MODE_TITANIUM) throw new Error('RiskManager: Missing EXECUTOR_MODE');
const IS_LIVE_TITANIUM = EXECUTOR_MODE_TITANIUM === 'LIVE';

// Redis Keys dinámicas según modo (Aislamiento Total PAPER vs LIVE)
const KEYS = {
  BALANCE: IS_LIVE_TITANIUM ? 'titanium:balance' : 'titanium:paper_balance',
  HWM: IS_LIVE_TITANIUM ? 'titanium:hwm' : 'titanium:paper_hwm',
  LOCKED_AMOUNT: IS_LIVE_TITANIUM ? 'titanium:lockedAmount' : 'titanium:paper_lockedAmount',
  LOCK_ACTIVE: IS_LIVE_TITANIUM ? 'titanium:lockActive' : 'titanium:paper_lockActive'
};

// 📊 CONFIGURACIÓN BASE
const TITANIUM_CONFIG = {
  // Capital Semilla: SIMETRÍA TOTAL v10.0 — mismo capital para PAPER y LIVE
   INITIAL_CAPITAL: (() => {
     const val = parseFloat(process.env.VAULT_CAPITAL);
     if (isNaN(val)) throw new Error('RiskManager: Missing VAULT_CAPITAL');
     return val;
   })(),
  LOCK_INCREMENT: 20,          // $20 ganados = +1 lock
  
  // High-Water Mark
  BASE_RISK_AT_HWM: 0.05,       // 5% riesgo cuando está en máximo
  MIN_RISK: 0.02,              // 2% riesgo mínimo
  RISK_REDUCTION_PER_DD: 0.005,  // 0.5% reducción por cada 1% de drawdown
  
  // Fricción Total
  FIXED_SLIPPAGE: 0.001,        // 0.1% slippage fijo (penalización red)
  
  // Apalancamiento
   MAX_LEVERAGE_TITANIUM: (() => {
    const val = parseFloat(process.env.MAX_LEVERAGE);
    if (isNaN(val)) throw new Error('RiskManager: Falta configuración crítica: MAX_LEVERAGE');
    return val;
  })(),
  
  // Nocional mínimo por activo (mapa)
  MIN_NOTIONAL: {
    'BTCUSDT': 5,
    'ETHUSDT': 5,
    'BNBUSDT': 5,
    'SOLUSDT': 5,
    'XRPUSDT': 5,
    'ADAUSDT': 5,
    'DOGEUSDT': 5,
    'AVAXUSDT': 5,
    'LINKUSDT': 5,
    'DOTUSDT': 5,
    'MATICUSDT': 5,
    'ARBUSDT': 10,
    'OPUSDT': 10,
    'INJUSDT': 10,
    'RNDRUSDT': 10,
    'NEARUSDT': 10,
    'ATOMUSDT': 10,
    'SUIUSDT': 10,
    'APTUSDT': 10,
    'PEPEUSDT': 10,
    'WIFUSDT': 10,
  }
};

// 📊 HIGH-WATER MARK STATE (persistente en Redis)
let highWaterMark = TITANIUM_CONFIG.INITIAL_CAPITAL;
let currentBalance = TITANIUM_CONFIG.INITIAL_CAPITAL;
let capitalLockActive = false;
let lockedCapitalAmount = TITANIUM_CONFIG.INITIAL_CAPITAL;

// ━━ TITANIUM CORE: Calcular riesgo basado en curva adaptativa ━━
function calculateAdaptiveRisk(balance, hwm) {
  if (hwm <= 0) hwm = TITANIUM_CONFIG.INITIAL_CAPITAL;
  
  const drawdownPercent = (hwm - balance) / hwm;
  
  // Si está en máximo histórico, riesgo 5%
  if (drawdownPercent <= 0) {
    return TITANIUM_CONFIG.BASE_RISK_AT_HWM;
  }
  
  // Calcular reducción: 0.5% por cada 1% de drawdown
  const riskReduction = drawdownPercent * 100 * TITANIUM_CONFIG.RISK_REDUCTION_PER_DD;
  const adjustedRisk = TITANIUM_CONFIG.BASE_RISK_AT_HWM - riskReduction;
  
  // Piso mínimo 2%
  return Math.max(adjustedRisk, TITANIUM_CONFIG.MIN_RISK);
}

// ━━ TITANIUM CAPITAL LOCK PROGRESIVO: DeadMansSwitch Trailing Dinámico ━━
// Cada $20 ganados quedan lockeados (desde $120+):
// $120→$140: lockea $120 | $140→$160: lockea $140 | $160→$180: lockea $160 | ...
function checkCapitalLock(balance) {
  const LOCK_INCREMENT = TITANIUM_CONFIG.LOCK_INCREMENT || 20;
  const INITIAL = TITANIUM_CONFIG.INITIAL_CAPITAL;
  
  // Primer lock solo cuando lleguemos a $120 (capital inicial + $20)
  const firstLockThreshold = INITIAL + LOCK_INCREMENT;
  
  // Si balance < $120, sin lock (capital original intacto)
  if (balance < firstLockThreshold) {
    return { 
      lockActive: false, 
      lockedAmount: 0, 
      newThreshold: 90,
      lockIncreased: false
    };
  }
  
  // Calcular lock: math.floor((balance - firstLockThreshold) / LOCK_INCREMENT) * LOCK_INCREMENT + firstLockThreshold
  // $120 → $120 | $140 → $140 | $160 → $160 | ...
  const newLockAmount = Math.floor((balance - firstLockThreshold) / LOCK_INCREMENT) * LOCK_INCREMENT + firstLockThreshold;
  
  // Si alcanzamos un nuevo umbral de lock
  if (newLockAmount > lockedCapitalAmount) {
    const previousLock = lockedCapitalAmount;
    capitalLockActive = true;
    lockedCapitalAmount = newLockAmount;
    
    console.log(`[TITANIUM-LOCK] 🔒 BLOQUEO +$${LOCK_INCREMENT} | Anterior: $${previousLock} → Nuevo: $${lockedCapitalAmount} | Balance: $${balance.toFixed(2)}`);
    
    return { 
      lockActive: true, 
      lockedAmount: lockedCapitalAmount, 
      newThreshold: lockedCapitalAmount - LOCK_INCREMENT,
      lockIncreased: true
    };
  }
  
// Si ya está activo el lock, mantener
  if (capitalLockActive) {
    return { 
      lockActive: true, 
      lockedAmount: lockedCapitalAmount, 
      newThreshold: lockedCapitalAmount - LOCK_INCREMENT,
      lockIncreased: false
    };
  }
  
  // Default: DeadMansSwitch en $90 (antes de primer lock)
  return { 
    lockActive: false, 
    lockedAmount: 0, 
    newThreshold: 90,
    lockIncreased: false
  };
}

// ━━ TITANIUM POSITION SIZING: Fricción Total ━━
function calculateTitaniumPositionSize(config) {
  const { capital, entryPrice, stopLoss, symbol } = config;

  // 1. Usar capital de Prop Firm si está habilitado
  const effectiveCapital = PROP_FIRM_CONFIG.ENABLED ? PROP_FIRM_CONFIG.INITIAL_BALANCE : capital;

  // 2. Calcular distancia al SL
  const slDistance = Math.abs(entryPrice - stopLoss) / entryPrice;

  // 3. Calcular fricción total (fees + slippage)
  const smartFeeRate = getSmartFeeRate(symbol, false); // assume taker
  const totalFriction = (smartFeeRate * 2) + TITANIUM_CONFIG.FIXED_SLIPPAGE;

  // 4. Calcular riesgo adaptativo basado en HWM (con Fractional Kelly)
  const adaptiveRisk = calculateAdaptiveRisk(effectiveCapital, highWaterMark);
  const KELLY_FRACTION = parseFloat(process.env.KELLY_FRACTION) || 0.5;
  const riskUSD = effectiveCapital * adaptiveRisk * KELLY_FRACTION;

  // 5. Size: RiskUSD / (SL_Distance + TotalFriction)
  const slPlusFriction = slDistance + totalFriction;
  if (slPlusFriction <= 0) return { error: 'Invalid SL distance', positionSizeUSD: 0 };

  let positionSizeUSD = riskUSD / slPlusFriction;

  // 5b. [v10.15 OMEGA-ALPHA] Dual-Mode Margin Shield: cap at 80% of balance
  const MAX_MARGIN_RATIO = 0.80;
  const maxAllowed = effectiveCapital * MAX_MARGIN_RATIO * TITANIUM_CONFIG.MAX_LEVERAGE_TITANIUM;
  positionSizeUSD = Math.min(positionSizeUSD, maxAllowed);

  // 6. VERIFICACIÓN CRÍTICA: ¿El margen cabe en el balance real?
  // Margen = positionSizeUSD / leverage; Balance debe cubrir margen + fricción
  const maxLeverage = TITANIUM_CONFIG.MAX_LEVERAGE_TITANIUM;
  const requiredMargin = positionSizeUSD / maxLeverage;

  if (requiredMargin > effectiveCapital) {
    // Ajustar al máximo posible: positionSize = capital * leverage
    positionSizeUSD = effectiveCapital * maxLeverage;
    console.log(`[TITANIUM-MARGIN] ⚠️ Recortado a balance: $${positionSizeUSD.toFixed(2)} (margen: $${(positionSizeUSD/maxLeverage).toFixed(2)})`);
  }

  // 5c. [v10.15 HOTFIX: MARGIN BUFFER] Reserva 2% de margen libre para comisiones
  // Bybit Taker fees (0.055% × 2 = 0.11% round-trip) + slippage consumen parte del margen.
  // Si la posición consume el 100% del margen, Bybit rechaza "ab not enough".
  // Buffer del 2% evita rechazos y deja espacio para fees de apertura/cierre.
  const MARGIN_BUFFER = 0.98;
  positionSizeUSD = positionSizeUSD * MARGIN_BUFFER;

  // 6. Verificar nocional mínimo del exchange
  const minNotional = TITANIUM_CONFIG.MIN_NOTIONAL[symbol.toUpperCase()] || 10;
  if (positionSizeUSD < minNotional) {
    return {
      error: `Rechazo: Nocional requerido ($${positionSizeUSD.toFixed(2)}) inferior al mínimo del exchange ($${minNotional})`,
      positionSizeUSD: 0,
      minRequired: minNotional
    };
  }

  // [LEY 5][LEY 6] v13.0 OMEGA: Dynamic Leverage (floor x3, scales with position size)
  const dynamicLeverage = Math.max(3, Math.min(parseFloat(process.env.MAX_LEVERAGE) || 10, Math.floor(positionSizeUSD / effectiveCapital * 2) + 3));

  // Secondary margin recheck with dynamic leverage
  if (dynamicLeverage < maxLeverage && (positionSizeUSD / dynamicLeverage) > effectiveCapital) {
    positionSizeUSD = effectiveCapital * dynamicLeverage * 0.98;
    console.log(`[OMEGA-LEV] \u26a1 Leverage x${dynamicLeverage} | Position scaled to $${positionSizeUSD.toFixed(2)} | Margin: $${(positionSizeUSD / dynamicLeverage).toFixed(2)}`);
  }

  return {
    positionSizeUSD,
    riskUSD,
    adaptiveRisk,
    kellyFraction: KELLY_FRACTION,
    slDistance,
    totalFriction,
    requiredLeverage: dynamicLeverage,
    highWaterMark,
    capitalLock: capitalLockActive,
    minNotional
  };
}

// ━━ TITANIUM TELEMETRY: Console Log formato ━━
function logTitaniumTelemetry(data) {
  const { 
    balance = 0, 
    risk = 0, 
    riskUSD = 0, 
    leverage = 1, 
    size = 0, 
    hwm = 0 
  } = data;
  
  console.log(`[TITANIUM-RISK] Bal: $${balance.toFixed(2)} | Risk: ${(risk * 100).toFixed(1)}% ($${riskUSD.toFixed(2)}) | Lev: x${leverage.toFixed(1)} | Size: $${size.toFixed(2)} | HWM: $${hwm.toFixed(2)}`);
}

// ━━ TITANIUM STATE SYNC: Sincronizar con Redis + Bybit Live Balance ━━
async function syncTitaniumState(redisClient) {
  try {
    // Cargar HWM desde Redis
    const savedHWM = await redisClient.get(KEYS.HWM);
    if (savedHWM && parseFloat(savedHWM) > 0) {
      highWaterMark = parseFloat(savedHWM);
    }
    
    // CARGAR BALANCE REAL DESDE BYBIT (LIVE) O REDIS
    const isLive = process.env.EXECUTOR_MODE === 'LIVE';
    let realBalance = null;
    
    if (isLive && process.env.BYBIT_API_KEY && process.env.BYBIT_API_SECRET) {
      try {
        const ccxt = (await import('ccxt')).default;
        const exchange = new ccxt.bybit({
          apiKey: process.env.BYBIT_API_KEY,
          secret: process.env.BYBIT_API_SECRET,
          enableRateLimit: true,
          options: { defaultType: 'linear' }
        });
        const balance = await exchange.fetchBalance();
        // Bybit linear: la respuesta viene en balance.info.result.list[0]
        const accountInfo = balance.info?.result?.list?.[0];
        if (accountInfo) {
          // totalEquity es el balance total en USDT para derivados
          const equity = parseFloat(accountInfo.totalEquity || accountInfo.totalWalletBalance || 0);
          if (equity > 0) {
            realBalance = equity;
          }
        }
        // Fallback a balance.USDT
        if (!realBalance && balance.USDT) {
          realBalance = parseFloat(balance.USDT.total || balance.USDT.free || 0);
        }
        
        if (realBalance && realBalance > 0) {
          currentBalance = realBalance;
          await redisClient.set(KEYS.BALANCE, currentBalance.toFixed(2));
          console.log(`[TITANIUM] ✅ Balance real Bybit: $${currentBalance.toFixed(2)}`);
        }
      } catch (e) {
        console.error(`[TITANIUM] ⚠️ No se pudo leer balance de Bybit: ${e.message}`);
      }
    }
    
    // Fallback: Redis o VAULT_CAPITAL
    // Forzamos carga desde Redis si no se obtuvo de Bybit
    if (!realBalance) {
      const savedBalance = await redisClient.get(KEYS.BALANCE);
      if (savedBalance && parseFloat(savedBalance) > 0) {
        currentBalance = parseFloat(savedBalance);
      } else {
        // Si no hay en Redis, usar VAULT_CAPITAL
        currentBalance = parseFloat(process.env.VAULT_CAPITAL);
        await redisClient.set(KEYS.BALANCE, currentBalance.toFixed(2));
      }
    }
    
    // Cargar lockedCapitalAmount
    const savedLockedAmount = await redisClient.get(KEYS.LOCKED_AMOUNT);
    if (savedLockedAmount && parseFloat(savedLockedAmount) > 0) {
      lockedCapitalAmount = parseFloat(savedLockedAmount);
      capitalLockActive = true;
    }
    
    // Actualizar HWM si balance lo supera
    if (currentBalance > highWaterMark) {
      highWaterMark = currentBalance;
      await redisClient.set(KEYS.HWM, highWaterMark.toFixed(2));
      console.log(`[TITANIUM-HWM] 📈 Nuevo Máximo: $${highWaterMark.toFixed(2)}`);
    }
    
    // Verificar capital lock
    checkCapitalLock(currentBalance);
    
    console.log(`[TITANIUM] 💰 Balance final: $${currentBalance.toFixed(2)} | HWM: $${highWaterMark.toFixed(2)} | Lock: $${lockedCapitalAmount}`);
    
  } catch (e) {
    console.error('[TITANIUM] Error sincronizando estado:', e.message);
  }
}

// ━━ TITANIUM UPDATE: Actualizar balance y verificar triggers ━━
async function updateTitaniumState(redisClient, newBalance, tradeId = null) {
  const previousBalance = currentBalance;
  currentBalance = newBalance;
  
  await redisClient.set(KEYS.BALANCE, newBalance.toFixed(2));
  
  // Actualizar HWM si supera
  if (newBalance > highWaterMark) {
    highWaterMark = newBalance;
    await redisClient.set(KEYS.HWM, highWaterMark.toFixed(2));
  }
  
  // Verificar capital lock (progresivo)
  const lockCheck = checkCapitalLock(newBalance);
  if (lockCheck.lockActive) {
    await redisClient.set(KEYS.LOCK_ACTIVE, 'true');
    await redisClient.set(KEYS.LOCKED_AMOUNT, lockedCapitalAmount.toFixed(2));
    
    // Si hubo incremento de lock, loguear
    if (lockCheck.lockIncreased) {
      console.log(`[TITANIUM-LOCK] 🔒💰 CAPITAL BLOQUEADO: $${lockedCapitalAmount.toFixed(2)} | Threshold: $${lockCheck.newThreshold.toFixed(2)}`);
    }
  }
  
  // Log de telemetry
  logTitaniumTelemetry({
    balance: newBalance,
    risk: calculateAdaptiveRisk(newBalance, highWaterMark),
    riskUSD: newBalance * calculateAdaptiveRisk(newBalance, highWaterMark),
    leverage: 1,
    size: newBalance,
    hwm: highWaterMark
  });
  
  // Si hay trade ID, loguear cambio de balance
  if (tradeId && newBalance !== previousBalance) {
    const diff = newBalance - previousBalance;
    const direction = diff >= 0 ? '+' : '';
    console.log(`[TITANIUM-BALANCE] Trade ${tradeId} | Anterior: $${previousBalance.toFixed(2)} | Nuevo: $${newBalance.toFixed(2)} | Delta: ${direction}$${diff.toFixed(2)}`);
  }
  
  return {
    balance: newBalance,
    highWaterMark,
    capitalLockActive,
    lockedCapitalAmount,
    risk: calculateAdaptiveRisk(newBalance, highWaterMark),
    lockThreshold: lockCheck.newThreshold
  };
}

// Exportar funciones de Doctrina Titanio V3.0 + Omni-Berserker V9.0
export {
  TITANIUM_CONFIG,
  calculateAdaptiveRisk,
  checkCapitalLock,
  calculateTitaniumPositionSize,
  logTitaniumTelemetry,
  syncTitaniumState,
  updateTitaniumState,
  highWaterMark,
  currentBalance,
  capitalLockActive,
  lockedCapitalAmount,
  // Omni-Berserker V9.0
  BERSERKER_CONFIG,
  updateStairLock,
  loadStairLock,
  verifySLWithTicks,
  resetSLTracker,
  logBerserkerTelemetry,
  stairLockCore,
  // Swarm Margin Shield
  checkSwarmMarginExposure,
};

// 🧠 SMART FEE CALCULATOR v8.2 (INLINE - sin dependencias externas)
// ═══════════════════════════════════════════════════════════════════════════
const EXECUTOR_MODE = process.env.EXECUTOR_MODE;
if (!EXECUTOR_MODE) throw new Error('RiskManager: Missing EXECUTOR_MODE');
const IS_SIMULATED = EXECUTOR_MODE === 'PAPER' || EXECUTOR_MODE === 'LIVE_SIMULATED';

// Fee tiers — DOCTRINA MAESTRA: Bybit Futures real rates (grabado en piedra)
const _FEE_TAKER = parseFloat(process.env.TRADE_FEE_TAKER);
if (isNaN(_FEE_TAKER)) throw new Error('RiskManager: Missing TRADE_FEE_TAKER');
const _FEE_MAKER = parseFloat(process.env.TRADE_FEE_MAKER);
if (isNaN(_FEE_MAKER)) throw new Error('RiskManager: Missing TRADE_FEE_MAKER');
const FEE_RATES = {
  SPOT_TAKER: _FEE_TAKER,
  SPOT_MAKER: _FEE_MAKER,
  FUTURES_TAKER: _FEE_TAKER,
  FUTURES_MAKER: _FEE_MAKER,
};

const SPECIAL_FEES = {
  'BNBUSDT': 0.00075,
};

function getSmartFee(symbol, isMaker = false) {
  const s = symbol.toUpperCase();
  if (SPECIAL_FEES[s]) return SPECIAL_FEES[s];
  const isFutures = s.includes('PERP') || s.includes('-M');
  return isMaker ? FEE_RATES.FUTURES_MAKER : (isFutures ? FEE_RATES.FUTURES_TAKER : FEE_RATES.SPOT_TAKER);
}

// Función para calcular comisión con smart fees
function calculateSmartFee(positionSizeUSD, symbol, isMaker = false) {
  if (!IS_SIMULATED) return 0;
  const feeRate = getSmartFee(symbol, isMaker);
  return positionSizeUSD * feeRate;
}

// Función legacy para compatibilidad
function calculateExitFee(positionSizeUSD, entryFeeAlreadyPaid = 0) {
  return calculateSmartFee(positionSizeUSD, 'BTCUSDT', false) + entryFeeAlreadyPaid;
}

// Log de fee aplicado
function logAppliedFee(symbol, sizeUSD, side, isMaker, fee) {
  const rate = getSmartFee(symbol, isMaker);
  log(`💰 [SMART FEE] ${symbol} ${side} | ${isMaker ? 'MAKER' : 'TAKER'} | $${sizeUSD.toFixed(2)} | Fee: $${fee.toFixed(4)} (${(rate * 100).toFixed(2)}%)`);
}

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT', 'NGL'];

const positionStates = new Map();
const atrCache = new Map();

const POSITION_STATE = {
  INITIAL: 0,
  BREAKEVEN: 1,
  TRAILING: 2,
  CLOSED: 3,
};

// ═════════════════════════════════════════════════════════════════════════════════
// 🛡️ APEX V5.0: OMNI-DIMENSIONAL TRADING PROTOCOL
// ═════════════════════════════════════════════════════════════════════════════════════════

// APEX V5.0: Configuración
const APEX_CONFIG = {
  // CRONOS-DECAY: Estrangulamiento Temporal
  CRONOS_BREAKEVEN_MINUTES: 30,       // 30 minutos = forzar breakeven
  CRONOS_MAX_MINUTES: 60,         // 60 minutos = ciclo máximo
  
  // V-ATR: Trailing ponderado por volumen
  V_ATR_HIGH_VOLUME_MULTIPLIER: 2.0,   // x2 ATR con volumen institucional
  V_ATR_LOW_VOLUME_MULTIPLIER: 0.8,    // x0.8 ATR con volumen seco
  V_ATR_DEFAULT_MULTIPLIER: 1.5,    // x1.5 ATR por defecto
  
  // Liquidity Wall Ejection
  ORDER_BLOCK_THRESHOLD: 50000,        // $50k = Order Block masivo
  EJECTION_ENABLED: true,           // Habilitar detección
  
  // Smart Partials
  PARTIAL_TP_THRESHOLD: 0.6,       // 60% hacia TP1 activa parcial
  PARTIAL_SIZE_RATIO: 0.5,          // 50% cierra, 50% trailing
  MIN_NOTIONAL_EXCHANGE: 6,         // $6 mínimo para split
  
  // Estados APEX
  APEX_STATE: {
    SEARCHING: 'SEARCHING',         // Buscando entrada
    CRONOS_BREAKEVEN: 'CRONOS_BREAKEVEN', // Forzado temporal
    VOLUME_SQUEEZE: 'VOLUME_SQUEEZE',  // Volumen contraído
    VOLUME_EXPAND: 'VOLUME_EXPAND',   // Volumen expandido
    WALL_EJECTION: 'WALL_EJECTION',  // Huida de muro
    TRAILING_OMNI: 'TRAILING_OMNI', // Trailing omni-dimensional
TRAILING_OMNI: 'TRAILING_OMNI', // Trailing omni-dimensional
  }
};

// ═════════════════════════════════════════════════════════════════════════════════════════
// 🔥 OMNI-BERSERKER V9.0 — Doctrina de Guerra Absoluta
// ═════════════════════════════════════════════════════════════════════════════════════════
// Infiltración Maker | Cerrojo de Escalera | Anti-Stop Hunt | 3x Limit Orders
// ============================================================================

const BERSERKER_CONFIG = {
  // Infiltración Maker: Configuración de órdenes límite
  ENABLED: process.env.BERSERKER_MODE === 'true',
  LEVERAGE_BONUS: 10,                    // x10 leverage en modo Berserker
  LIMIT_ORDERS: 3,                       // 3 órdenes límite en vez de mercado
  ORDER_DISTRIBUTION: {
    BLOCK_START: 0.30,   // 30% en inicio del Order Block
    BLOCK_MID: 0.30,     // 30% en el medio
    BLOCK_DEEP: 0.40     // 40% en el extremo profundo
  },
  VOLUME_THRESHOLD: 0.3,                 // institutionalFlow > 0.3 para activar
  ORDER_BLOCK_BUFFER_PCT: 0.0005,         // 0.05% buffer del precio del bloque
  LIMIT_ORDER_TIMEOUT_MS: 30000,         // 30 segundos para llenar límite
  
  // Anti-Stop Hunt: Confirmación de ticks
  SL_TICK_VERIFICATION: true,
  SL_CONSECUTIVE_TICKS: 3,              // 3 ticks consecutivos
  SL_TICK_INTERVAL_MS: 5000,            // 5 segundos entre cada tick
  SL_PRICE_DISTANCE_PCT: 0.001,         // 0.1% debajo del SL para confirmar
  
  // Cerrojo de Escalera: Configuración
  STAIRLOCK_ENABLED: true,
  STAIRLOCK_INITIAL: 100,               // CORE_CAPITAL inicial
  STAIRLOCK_STEP: 10,                  // +$10 por peldaño
  STAIRLOCK_THRESHOLD: 10               // Balance debe superar CORE + 10 para subir
};

// ━━ STAIRLOCK STATE: Cerrojo de Escalera Dinámico ━━
// CORE_CAPITAL escala hacia arriba, nunca retrocede
let stairLockCore = BERSERKER_CONFIG.STAIRLOCK_INITIAL;
let stairLockLastUpdate = Date.now();

// ━━ SL TICK TRACKER: Anti-Stop Hunt ━━
// Mantiene historial de ticks para verificar SL antes de ejecutar
const slTickTracker = new Map();

// ━━ ACTUALIZAR STAIRLOCK: Cerrojo de Escalera ━━
async function updateStairLock(newBalance, pnl) {
  if (!BERSERKER_CONFIG.STAIRLOCK_ENABLED) return { coreCapital: stairLockCore, houseMoney: newBalance - stairLockCore };
  
  const previousCore = stairLockCore;
  
  // Solo actualizar si hay GANANCIAS
  if (pnl > 0) {
    const threshold = stairLockCore + BERSERKER_CONFIG.STAIRLOCK_THRESHOLD;
    
    // Si balance supera el umbral, subir el CORE_CAPITAL
    if (newBalance >= threshold) {
      const newCore = Math.floor((newBalance - BERSERKER_CONFIG.STAIRLOCK_INITIAL) / BERSERKER_CONFIG.STAIRLOCK_STEP) 
                      * BERSERKER_CONFIG.STAIRLOCK_STEP + BERSERKER_CONFIG.STAIRLOCK_INITIAL;
      
      if (newCore > stairLockCore) {
        stairLockCore = newCore;
        stairLockLastUpdate = Date.now();
        
        console.log(`[OMNI-BERSERKER] 🔒 STAIRCASE LOCK | Anterior: $${previousCore} → Nuevo: $${stairLockCore} | Balance: $${newBalance.toFixed(2)}`);
        
        // Persistir en Redis
        try {
          await redis.set('berserker:stairlock:core', stairLockCore.toString());
          await redis.set('berserker:stairlock:updated', stairLockLastUpdate.toString());
        } catch (e) { /* Redis might not be connected */ }
      }
    }
  }
  
  return {
    coreCapital: stairLockCore,
    houseMoney: newBalance - stairLockCore,
    isHouseMoney: (newBalance - stairLockCore) > 0
  };
}

// ━━ CARGAR STAIRLOCK DESDE REDIS ━━
async function loadStairLock(redisClient) {
  try {
    const savedCore = await redisClient.get('berserker:stairlock:core');
    if (savedCore && parseFloat(savedCore) > stairLockCore) {
      stairLockCore = parseFloat(savedCore);
      console.log(`[OMNI-BERSERKER] 📥 StairLock cargado | CORE: $${stairLockCore}`);
    }
  } catch (e) {
    console.error('[OMNI-BERSERKER] Error cargando StairLock:', e.message);
  }
}

// ━━ VERIFICAR SL CON TICK CONFIRMATION: Anti-Stop Hunt ━━
async function verifySLWithTicks(position, currentPrice) {
  if (!BERSERKER_CONFIG.SL_TICK_VERIFICATION) return true;
  
  const symbol = position.symbol;
  const slPrice = parseFloat(position.stopLoss || position.initialSL);
  const direction = position.direction;
  
  if (!slPrice || slPrice <= 0) return true;
  
  let tracker = slTickTracker.get(symbol);
  if (!tracker) {
    tracker = { ticks: [], triggered: false, lastReset: Date.now() };
    slTickTracker.set(symbol, tracker);
  }
  
  const distanceFromSL = direction === 'buy' || direction === 'LONG'
    ? slPrice - currentPrice
    : currentPrice - slPrice;
  
  const distancePct = slPrice > 0 ? distanceFromSL / slPrice : 0;
  const isBelowSL = distancePct > 0 && distancePct <= BERSERKER_CONFIG.SL_PRICE_DISTANCE_PCT;
  
  const now = Date.now();
  
  if (isBelowSL) {
    const lastTickTime = tracker.ticks.length > 0 ? tracker.ticks[tracker.ticks.length - 1].time : 0;
    const tickInterval = now - lastTickTime;
    
    if (tickInterval <= BERSERKER_CONFIG.SL_TICK_INTERVAL_MS * 2) {
      tracker.ticks.push({ price: currentPrice, time: now });
      tracker.ticks = tracker.ticks.filter(t => (now - t.time) < 30000);
      
      console.log(`[OMNI-BERSERKER] 📊 SL TICK ${tracker.ticks.length}/${BERSERKER_CONFIG.SL_CONSECUTIVE_TICKS} | ${symbol} | Precio: ${currentPrice} | Dist: ${(distancePct * 100).toFixed(3)}%`);
      
      if (tracker.ticks.length >= BERSERKER_CONFIG.SL_CONSECUTIVE_TICKS) {
        tracker.triggered = true;
        console.log(`[OMNI-BERSERKER] 🚨 SL CONFIRMADO | 3 ticks debajo del SL | ${symbol} | Ejecutando cierre`);
        slTickTracker.delete(symbol);
        return true;
      }
    } else {
      tracker.ticks = [{ price: currentPrice, time: now }];
    }
  } else {
    if (tracker.ticks.length > 0) {
      tracker.ticks = [{ price: currentPrice, time: now }];
    }
  }
  
  const positionAge = now - (position.openedAt || position.createdAt || now);
  if (positionAge > BERSERKER_CONFIG.LIMIT_ORDER_TIMEOUT_MS && !tracker.triggered) {
    console.log(`[OMNI-BERSERKER] ⏰ TIMEOUT LÍMITE | ${symbol} | ${(positionAge / 1000).toFixed(0)}s | Ejecutando mercado`);
    slTickTracker.delete(symbol);
    return true;
  }
  
  return false;
}

// ━━ RESETEAR SL TRACKER ━━
function resetSLTracker(symbol) {
  slTickTracker.delete(symbol);
}

// ━━ TELEMETRY OMNI-BERSERKER ━━
function logBerserkerTelemetry(data) {
  const { symbol = 'N/A', mode = 'NORMAL', leverage = 1, limitOrders = 1, coreCapital = 0, houseMoney = 0, institutionalFlow = 0 } = data;
  const volumeStatus = institutionalFlow > BERSERKER_CONFIG.VOLUME_THRESHOLD ? 'CRÍTICO' : 'NORMAL';
  console.log(`[OMNI-BERSERKER] Vol: ${volumeStatus} | Lev: x${leverage} | Entradas Límite: ${limitOrders} | Candado Base: $${coreCapital} | HMO: $${houseMoney.toFixed(2)}`);
}

// ═════════════════════════════════════════════════════════════════════════════════════════
// 🐝 SWARM CONTROL: Control de Enjambre (Anti-Overtrading)
// ═════════════════════════════════════════════════════════════════════════════════════════

// SWARM CONFIG — DOCTRINA MAESTRA (lee de env, sin fallbacks)
const SWARM_CONFIG = {
  MAX_CONCURRENT_TRADES: (() => {
    const val = parseInt(process.env.MAX_CONCURRENT_TRADES);
    if (isNaN(val)) throw new Error('RiskManager: Missing MAX_CONCURRENT_TRADES');
    return val;
  })(),
  SHORT_BIAS: (() => { const v = parseFloat(process.env.SHORT_BIAS); if (isNaN(v)) throw new Error('RiskManager: Missing SHORT_BIAS'); return v; })(),
  MAX_LONG_POSITIONS: (() => {
    const total = parseInt(process.env.MAX_CONCURRENT_TRADES);
    if (isNaN(total)) throw new Error('RiskManager: Missing MAX_CONCURRENT_TRADES');
    // [v13.5.4] ABSOLUTE SYMMETRY: Exactly 50% for Longs, 50% for Shorts
    return Math.ceil(total / 2);
  })(),
  ASSET_COOLDOWN_MS: 1800000,           // 30 minutos cooldown
  MAX_SAME_DIRECTION_TRADES: 2,         // Máximo misma dirección
  DAILY_PROFIT_TARGET_PERCENT: 0.04,    // +4%
  DAILY_LOSS_LIMIT_PERCENT: -0.05,     // -5%
  DAILY_RESET_HOUR: 0,                 // 00:00 UTC
};

// ━━ [LEY 1] 1. SWARM: Verificar límite de posiciones — usa MODE_PREFIX para separar modos ━━
async function checkSwarmMaxPositions(redisClient) {
  try {
    const EXECUTOR_MODE = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase();
    const prefix = (EXECUTOR_MODE === 'LIVE' || EXECUTOR_MODE === 'LIVE_SIMULATED') ? `executor:${EXECUTOR_MODE.toLowerCase()}` : 'executor:paper';
    const openTradesKey = `${prefix}:open_trades`;
    const openTrades = await redisClient.smembers(openTradesKey);
    const totalOpen = openTrades?.length || 0;
    if (totalOpen >= SWARM_CONFIG.MAX_CONCURRENT_TRADES) {
      console.log(`[TITANIUM LEASH] Límite de ${SWARM_CONFIG.MAX_CONCURRENT_TRADES} operaciones alcanzado. Señal ignorada.`);
      return { allowed: false, reason: 'MAX_POSITIONS', openCount: totalOpen };
    }
    return { allowed: true, openCount: totalOpen };
  } catch (e) {
    console.error(`[SWARM] Error: ${e.message}`);
    return { allowed: true, openCount: 0 };
  }
}

// ━━ 1.5 SWARM: Verificar margen acumulado vs balance disponible (Bug Fix: Insufficient Balance 170131) ━━
async function checkSwarmMarginExposure(redisClient, newTradeMarginUSD) {
  try {
    const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
    const prefix = (EXECUTOR_MODE === 'LIVE' || EXECUTOR_MODE === 'LIVE_SIMULATED') ? `executor:${EXECUTOR_MODE.toLowerCase()}` : 'executor:paper';
    const openTradesKey = `${prefix}:open_trades`;
    const orderKeyPrefix = `${prefix}:order:`;

    const openTrades = await redisClient.smembers(openTradesKey) || [];
    let cumulativeMargin = 0;

    for (const t of openTrades) {
      try {
        const trade = JSON.parse(t);
        if (trade.executorMode !== EXECUTOR_MODE) continue;
        const orderData = await redisClient.get(`${orderKeyPrefix}${trade.tradeId}`);
        if (orderData) {
          const order = JSON.parse(orderData);
          const margin = parseFloat(order.marginUsed) || (parseFloat(order.positionSizeUSD) || 0) / (parseFloat(order.leverage) || 1);
          cumulativeMargin += margin;
        }
      } catch (_) {}
    }

    cumulativeMargin += newTradeMarginUSD;

    const balanceKey = EXECUTOR_MODE === 'LIVE' ? 'titanium:balance' : 'titanium:paper_balance';
    const savedBalance = await redisClient.get(balanceKey);
    const availableBalance = parseFloat(savedBalance) || parseFloat(process.env.VAULT_CAPITAL) || 100;

    const MARGIN_SAFETY_RATIO = 0.80;
    const maxAllowedMargin = availableBalance * MARGIN_SAFETY_RATIO;

    if (cumulativeMargin > maxAllowedMargin) {
      console.log(`[MARGIN-SHIELD] 🛑 Rechazada | Margen acumulado $${cumulativeMargin.toFixed(2)} > ${MARGIN_SAFETY_RATIO*100}% del balance $${availableBalance.toFixed(2)} (máx: $${maxAllowedMargin.toFixed(2)})`);
      return {
        allowed: false,
        reason: 'MARGIN_EXPOSURE',
        cumulativeMargin,
        availableBalance,
        maxAllowedMargin,
        newTradeMargin: newTradeMarginUSD
      };
    }

    console.log(`[MARGIN-SHIELD] ✅ Margen OK | Acumulado: $${cumulativeMargin.toFixed(2)} / Máx: $${maxAllowedMargin.toFixed(2)} | Balance: $${availableBalance.toFixed(2)}`);
    return { allowed: true, cumulativeMargin, availableBalance, maxAllowedMargin };
  } catch (e) {
    console.error(`[MARGIN-SHIELD] Error: ${e.message}`);
    return { allowed: true, cumulativeMargin: 0, availableBalance: 0, maxAllowedMargin: 0 };
  }
}

// ━━ [LEY 1] 3. SWARM: Correlación direccional + SHORT BIAS ━━
async function checkSwarmCorrelation(redisClient, signalDirection) {
  try {
    const EXECUTOR_MODE = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase();
    const prefix = (EXECUTOR_MODE === 'LIVE' || EXECUTOR_MODE === 'LIVE_SIMULATED') ? `executor:${EXECUTOR_MODE.toLowerCase()}` : 'executor:paper';
    const openTrades = await redisClient.smembers(`${prefix}:open_trades`) || [];
    let longCount = 0, shortCount = 0;
    for (const t of openTrades) {
      try {
        const trade = JSON.parse(t);
        if (trade.direction === 'buy' || trade.direction === 'LONG') longCount++;
        else if (trade.direction === 'sell' || trade.direction === 'SHORT') shortCount++;
      } catch (_) {}
    }
    const isLongSignal = signalDirection === 'buy' || signalDirection === 'LONG';

    // SHORT BIAS: Longs máximos = MAX_LONG_POSITIONS (2 de 8 trades)
    if (isLongSignal && longCount >= SWARM_CONFIG.MAX_LONG_POSITIONS) {
      console.log(`[SHORT-BIAS] 🚫 LONG bloqueado | Longs: ${longCount}/${SWARM_CONFIG.MAX_LONG_POSITIONS} máx | Shorts: ${shortCount} | Bias: ${(SWARM_CONFIG.SHORT_BIAS * 100).toFixed(0)}%`);
      return { allowed: false, reason: 'LONG_LIMIT_REACHED', longCount, shortCount, maxLongs: SWARM_CONFIG.MAX_LONG_POSITIONS };
    }

    const sameDir = isLongSignal ? longCount : shortCount;
    if (sameDir >= SWARM_CONFIG.MAX_SAME_DIRECTION_TRADES) {
      console.log(`[SWARM] ⚠️ Correlación | ${signalDirection}: ${sameDir}/${SWARM_CONFIG.MAX_SAME_DIRECTION_TRADES}`);
      return { allowed: false, reason: 'CORRELATION', sameDirectionCount: sameDir };
    }
    return { allowed: true, longCount, shortCount };
  } catch (e) {
    return { allowed: true };
  }
}

// ━━ 2. SWARM: Cooldown por activo ━━
async function checkSwarmCooldown(redisClient, symbol) {
  try {
    const lastTrade = await redisClient.get(`cooldown:${symbol}`);
    if (lastTrade) {
      const timeSince = Date.now() - parseInt(lastTrade);
      if (timeSince < SWARM_CONFIG.ASSET_COOLDOWN_MS) {
        const minLeft = Math.ceil((SWARM_CONFIG.ASSET_COOLDOWN_MS - timeSince) / 60000);
        console.log(`[SWARM] ⏳ ${symbol} en cooldown | ${minLeft}min restantes`);
        return { allowed: false, reason: 'COOLDOWN', minutesRemaining: minLeft };
      }
    }
    return { allowed: true };
  } catch (e) {
    return { allowed: true };
  }
}

// ━━ 4. SWARM: Vault diario ━━
async function checkSwarmVault(redisClient, initialCapital) {
  try {
    const today = new Date().toISOString().split('T')[0];
    const savedDate = await redisClient.get('vault:daily_date');
    if (savedDate !== today) {
      await redisClient.set('vault:daily_date', today);
      await redisClient.set('vault:daily_pnl', '0');
      return { allowed: true, dailyPnL: 0, isNewDay: true };
    }
    const dailyPnL = parseFloat(await redisClient.get('vault:daily_pnl')) || 0;
    const dailyPnLPercent = initialCapital > 0 ? dailyPnL / initialCapital : 0;
    if (dailyPnLPercent >= SWARM_CONFIG.DAILY_PROFIT_TARGET_PERCENT) {
      console.log(`[VAULT] 🔒 Objetivo +${(SWARM_CONFIG.DAILY_PROFIT_TARGET_PERCENT * 100).toFixed(0)}% | PnL: $${dailyPnL.toFixed(2)}`);
      return { allowed: false, reason: 'DAILY_PROFIT_LOCK', dailyPnL, dailyPnLPercent };
    }
    if (dailyPnLPercent <= SWARM_CONFIG.DAILY_LOSS_LIMIT_PERCENT) {
      console.log(`[VAULT] 🔒 Límite -${Math.abs(SWARM_CONFIG.DAILY_LOSS_LIMIT_PERCENT * 100).toFixed(0)}% | PnL: $${dailyPnL.toFixed(2)}`);
      return { allowed: false, reason: 'DAILY_LOSS_LOCK', dailyPnL, dailyPnLPercent };
    }
    return { allowed: true, dailyPnL, dailyPnLPercent };
  } catch (e) {
    return { allowed: true };
  }
}

// ━━ Registrar cooldown tras cierre ━━
async function registerSwarmCooldown(redisClient, symbol) {
  await redisClient.set(`cooldown:${symbol}`, Date.now().toString(), 'EX', 1800);
}

// ━━ Actualizar Vault diario ━━
async function updateSwarmVault(redisClient, pnlDelta) {
  const current = parseFloat(await redisClient.get('vault:daily_pnl')) || 0;
  await redisClient.set('vault:daily_pnl', (current + pnlDelta).toFixed(4));
}

// ═════════════════════════════════════════════════════════════════════════════════════════
// 📊 APEX V5.0: Funciones de Monitoreo Omni-Dimensional
// ═════════════════════════════════════════════════════════════════════════════════

// ━━ 1. CRONOS-DECAY: Estrangulamiento Temporal ━━
function checkCronosDecay(position, currentPrice) {
  const openedAt = position.openedAt || position.createdAt || Date.now();
  const ageMinutes = (Date.now() - openedAt) / 60000;
  
  // Si estamos en estado inicial o breakeven y pasaron 30+ minutos
  if (ageMinutes >= APEX_CONFIG.CRONOS_BREAKEVEN_MINUTES && 
      (position.state === POSITION_STATE.INITIAL || position.state === POSITION_STATE.BREAKEVEN)) {
    
    const entry = parseFloat(position.entryPrice);
    const direction = position.direction;
    const fees = parseFloat(position.entryFee) || 0;
    
    // Calcular PnL actual
    const pnl = direction === 'buy' || direction === 'LONG'
      ? (currentPrice - entry) * (parseFloat(position.size) || 0)
      : (entry - currentPrice) * (parseFloat(position.size) || 0);
    
    // Si hay ganancia neta (después de comisiones)
    if (pnl > fees && pnl > 0) {
      console.log(`[APEX-CRONOS] ⏰ ${Math.floor(ageMinutes)}min | Fuerza BREAKEVEN | PnL: $${pnl.toFixed(2)} | Fees: $${fees.toFixed(2)}`);
      return {
        shouldClose: true,
        reason: 'CRONOS_BREAKEVEN',
        apexState: 'CRONOS_BREAKEVEN',
        ageMinutes: Math.floor(ageMinutes),
        pnlBeforeClose: pnl
      };
    }
  }
  
  // Si pasaron 60+ minutos (ciclo máximo), cerrar si estamos en pérdida
  if (ageMinutes >= APEX_CONFIG.CRONOS_MAX_MINUTES) {
    const entry = parseFloat(position.entryPrice);
    const direction = position.direction;
    
    const pnl = direction === 'buy' || direction === 'LONG'
      ? (currentPrice - entry) * (parseFloat(position.size) || 0)
      : (entry - currentPrice) * (parseFloat(position.size) || 0);
    
    // Cerrar sin importar el estado si es el ciclo máximo
    console.log(`[APEX-CRONOS] ⏰ ${Math.floor(ageMinutes)}min | CICLO MÁXIMO | PnL: $${pnl.toFixed(2)}`);
    return {
      shouldClose: true,
      reason: 'CRONOS_MAX_CYCLE',
      apexState: 'CRONOS_MAX_CYCLE',
      ageMinutes: Math.floor(ageMinutes)
    };
  }
  
  return { shouldClose: false, ageMinutes: Math.floor(ageMinutes) };
}

// ━━ 2. V-ATR: Trailing ponderado por volumen ━━
async function calculateVATRMultiplier(symbol, direction) {
  try {
    // Leer volumen desde Redis (WF-OrderFlow escribe aquí)
    const volumeData = await redis.get(`apex:volume:${symbol}`);
    
    if (volumeData) {
      const vol = JSON.parse(volumeData);
      const volumeRatio = parseFloat(vol.volumeRatio) || 1.0;
      const institutionalFlow = parseFloat(vol.institutionalFlow) || 0;
      
      // Si volumen a favor es ALTO (institucional)
      if ((direction === 'buy' && institutionalFlow > 0.3) || 
          (direction === 'sell' && institutionalFlow < -0.3)) {
        console.log(`[APEX-VATR] 📊 VOLUMEN ALTO | Ratio: ${volumeRatio.toFixed(2)}x | Multiplier: x${APEX_CONFIG.V_ATR_HIGH_VOLUME_MULTIPLIER}`);
        return APEX_CONFIG.V_ATR_HIGH_VOLUME_MULTIPLIER;
      }
      
      // Si volumen SECO (sin institucional)
      if (Math.abs(institutionalFlow) < 0.1) {
        console.log(`[APEX-VATR] 📊 VOLUMEN SECO | Ratio: ${volumeRatio.toFixed(2)}x | Multiplier: x${APEX_CONFIG.V_ATR_LOW_VOLUME_MULTIPLIER}`);
        return APEX_CONFIG.V_ATR_LOW_VOLUME_MULTIPLIER;
      }
    }
  } catch (e) {
    // Silenciar errores de volumen
  }
  
  return APEX_CONFIG.V_ATR_DEFAULT_MULTIPLIER;
}

// ━━ 3. LIQUIDITY WALL EJECTION: Detectar Order Block ━━
async function checkLiquidityWallEjection(position, currentPrice) {
  if (!APEX_CONFIG.EJECTION_ENABLED) {
    return { shouldClose: false };
  }
  
  try {
    // Leer Order Block desde Redis
    const orderBlock = await redis.get(`apex:orderblock:${position.symbol}`);
    
    if (orderBlock) {
      const ob = JSON.parse(orderBlock);
      const blockSize = parseFloat(ob.size) || 0;
      const blockDirection = ob.direction;
      const ageSeconds = (Date.now() - (ob.timestamp || Date.now())) / 1000;
      
      // Si Order Block es MASIVO (> $50k) y reciente (< 60s) y está en contra nuestra
      if (blockSize > APEX_CONFIG.ORDER_BLOCK_THRESHOLD && ageSeconds < 60) {
        const positionDirection = position.direction;
        
        // Order Block en CONTRA de nuestra posición
        const isAgainst = (blockDirection === 'sell' && (positionDirection === 'buy' || positionDirection === 'LONG')) ||
                       (blockDirection === 'buy' && (positionDirection === 'sell' || positionDirection === 'SHORT'));
        
        if (isAgainst) {
          console.log(`[APEX-EJECT] 🏃💨 WALL EJECTION | Block: $${blockSize} | ${ageSeconds.toFixed(0)}s ago | ${position.symbol}`);
          return {
            shouldClose: true,
            reason: 'LIQUIDITY_WALL_EJECTION',
            apexState: 'WALL_EJECTION',
            blockSize,
            blockAge: ageSeconds
          };
        }
      }
    }
  } catch (e) {
    // Silenciar errores
  }
  
  return { shouldClose: false };
}

// ━━ 4. SMART PARTIALS: Protección nocional Binance ━━
function checkSmartPartials(position, currentPrice) {
  const entry = parseFloat(position.entryPrice);
  const tp1 = parseFloat(position.takeProfit1 || position.target);
  const positionSizeUSD = parseFloat(position.positionSizeUSD);
  const direction = position.direction;
  
  if (!entry || !tp1 || !positionSizeUSD) {
    return { shouldPartial: false };
  }
  
  const totalDistance = Math.abs(tp1 - entry);
  const currentDistance = direction === 'buy' || direction === 'LONG'
    ? currentPrice - entry
    : entry - currentPrice;
  
  // Porcentaje hacia TP1
  const percentToTP = totalDistance > 0 ? currentDistance / totalDistance : 0;
  
  // Si alcanzamos 60%+ hacia TP1 Y el nocional es mayor al mínimo
  if (percentToTP >= APEX_CONFIG.PARTIAL_TP_THRESHOLD && 
      positionSizeUSD >= APEX_CONFIG.MIN_NOTIONAL_EXCHANGE * 2) {
    
    // NO dividir si la mitad es menor al mínimo del exchange
    if (positionSizeUSD * APEX_CONFIG.PARTIAL_SIZE_RATIO < APEX_CONFIG.MIN_NOTIONAL_EXCHANGE) {
      console.log(`[APEX-PARTIAL] ⚠️ Nocional pequeño | $${positionSizeUSD.toFixed(2)} < $${APEX_CONFIG.MIN_NOTIONAL_EXCHANGE * 2} | Skip split`);
      return { shouldPartial: false };
    }
    
    console.log(`[APEX-PARTIAL] ✂️ SMART PARTIAL | ${(percentToTP * 100).toFixed(0)}% toward TP1 | Size: $${positionSizeUSD.toFixed(2)}`);
    return {
      shouldPartial: true,
      partialSizeUSD: positionSizeUSD * APEX_CONFIG.PARTIAL_SIZE_RATIO,
      remainingSizeUSD: positionSizeUSD * (1 - APEX_CONFIG.PARTIAL_SIZE_RATIO),
      percentToTP: percentToTP
    };
  }
  
  return { shouldPartial: false };
}

// ━━ APEX V5.0: Telemetry ━━
function logApexTelemetry(data) {
  const {
    tradeId = 'N/A',
    apexState = 'SEARCHING',
    ageMinutes = 0,
    vATRMode = 'DEFAULT',
    volumeRatio = 1.0,
    pnlPercent = 0,
    pnlUSD = 0
  } = data;
  
  console.log(`[APEX-OMNI] Trade: ${tradeId} | Estado: ${apexState} | Edad: ${ageMinutes}min | V-ATR: ${vATRMode} (x${volumeRatio.toFixed(1)}) | PnL: ${pnlPercent}% ($${pnlUSD.toFixed(2)})`);
}

// ═════════════════════════════════════════════════════════════════════════════════
// ⚡ TRINITY OMEGA PROTOCOL v1.0 — Quant Exit Doctrine (Institutional Grade)
// ═════════════════════════════════════════════════════════════════════════════════
// Architecture: 3 Exit Layers working in concert
//   Layer 1: ATR Trailing Shield with Time-Decay Linear (α asfixia temporal)
//   Layer 2: SMC Front-Running with Tick Precision (anticipa liquidez)
//   Layer 3: Oracle Veto with Friction Protection (cierre inteligente)
//
// TIME-LOOP DOCUMENTATION:
//   The time-decay recalculation is handled by the existing 30s setInterval
//   in executorAgent.js constructor (the "Omni-Exit V3.0" loop).
//   calculateTimeDecayAlpha() computes the decayed α coefficient based on
//   elapsed wall-clock time since position open — no separate cron/setInterval
//   is needed for decay; it's pure math evaluated on each loop tick.
// ═════════════════════════════════════════════════════════════════════════════════

const OMEGA_EXIT_CONFIG = {
  // ━━ ATR TRAILING SHIELD — Time-Decay Linear ━━
  ALPHA_BASE: {
    HIGH_VOL: 2.0,        // Wider trailing in volatile regimes
    NEUTRAL: 1.5,         // Standard trailing
    LOW_VOL_RANGE: 1.2,   // Tight trailing in ranging markets
  },
  ALPHA_MIN: 0.5,                    // Floor: α never goes below 0.5
  ALPHA_DECAY_RATE: 0.05,            // Reduce α by 0.05 per interval
  ALPHA_DECAY_INTERVAL_MS: 900000,   // 15 minutes = 900,000ms

  // ━━ SMC FRONT-RUNNING ━━
  SMC_FRONT_RUN_ATR_FACTOR: 0.05,    // TP_final = SMC_Level ∓ (ATR × 0.05)

  // ━━ ORACLE VETO — Opposing regime definitions ━━
  OPPOSING_REGIMES_LONG:  ['FLASH_CRASH', 'BEAR', 'TRENDING_DOWN', 'CRASH'],
  OPPOSING_REGIMES_SHORT: ['BULL', 'TRENDING_UP', 'BREAKOUT'],

  // ━━ EXIT REASON ENUM (strict) ━━
  EXIT_REASONS: ['SMC_FRONT_RUN', 'ATR_SHIELD_HIT', 'ORACLE_VETO', 'TIME_DECAY_STRANGLE', 'MANUAL_OVERRIDE'],

  // ━━ TICK SIZE REGISTRY — Bybit Linear USDT Perpetual precision ━━
  // Source: Bybit instrument info. Prevents order rejection from excess decimals.
  TICK_SIZES: {
    'BTCUSDT':      0.10,
    'ETHUSDT':      0.01,
    'BNBUSDT':      0.01,
    'SOLUSDT':      0.001,
    'XRPUSDT':      0.0001,
    'ADAUSDT':      0.0001,
    'DOGEUSDT':     0.00001,
    'AVAXUSDT':     0.001,
    'LINKUSDT':     0.001,
    'DOTUSDT':      0.001,
    'MATICUSDT':    0.0001,
    'ARBUSDT':      0.0001,
    'OPUSDT':       0.0001,
    'INJUSDT':      0.001,
    'RNDRUSDT':     0.001,
    'NEARUSDT':     0.001,
    'ATOMUSDT':     0.001,
    'SUIUSDT':      0.0001,
    'APTUSDT':      0.001,
    'PEPEUSDT':     0.0000001,
    'WIFUSDT':      0.0001,
    'SHIBUSDT':     0.00000001,
    '1000PEPEUSDT': 0.0000001,
    '1000SHIBUSDT': 0.000001,
    'DEFAULT':      0.0001,
  },
};

// ━━ OMEGA 1: TICK SIZE NORMALIZER — Precision-grade price rounding ━━
// Prevents Bybit/MT5 order rejections from excess decimal places.
function getTickSize(symbol) {
  const sym = (symbol || '').toUpperCase().replace('/', '');
  return OMEGA_EXIT_CONFIG.TICK_SIZES[sym] || OMEGA_EXIT_CONFIG.TICK_SIZES['DEFAULT'];
}

function normalizeToTickSize(price, tickSize) {
  if (!tickSize || tickSize <= 0 || !isFinite(price)) return price;
  const rounded = Math.round(price / tickSize) * tickSize;
  // Fix floating-point precision: count decimals in tickSize
  const tickStr = tickSize.toString();
  const decimals = tickStr.includes('.') ? tickStr.split('.')[1].length : 0;
  return parseFloat(rounded.toFixed(decimals));
}

// ━━ OMEGA 2: TIME-DECAY LINEAR — Calculate α_t coefficient ━━
// α starts at α_base (regime-dependent) and decreases by 0.05 every 15 minutes.
// This "asphyxiates" the trailing distance, forcing earlier exit on stale trades.
// Formula: α_t = max(α_min, α_base - (floor(elapsed / 15min) × 0.05))
function calculateTimeDecayAlpha(regime, openedAt) {
  const regimeUpper = (regime || 'NEUTRAL').toUpperCase();

  // Determine α_base from regime
  let alphaBase;
  if (regimeUpper.includes('HIGH_VOL') || regimeUpper.includes('EXTREME') || regimeUpper.includes('FLASH')) {
    alphaBase = OMEGA_EXIT_CONFIG.ALPHA_BASE.HIGH_VOL;     // 2.0
  } else if (regimeUpper.includes('LOW_VOL') || regimeUpper.includes('RANGE')) {
    alphaBase = OMEGA_EXIT_CONFIG.ALPHA_BASE.LOW_VOL_RANGE; // 1.2
  } else {
    alphaBase = OMEGA_EXIT_CONFIG.ALPHA_BASE.NEUTRAL;       // 1.5
  }

  // Calculate elapsed 15-minute intervals
  const elapsedMs = Date.now() - (openedAt || Date.now());
  const intervals = Math.floor(elapsedMs / OMEGA_EXIT_CONFIG.ALPHA_DECAY_INTERVAL_MS);

  // α_t = α_base − (intervals × 0.05), clamped to α_min
  const alphaT = Math.max(
    OMEGA_EXIT_CONFIG.ALPHA_MIN,
    alphaBase - (intervals * OMEGA_EXIT_CONFIG.ALPHA_DECAY_RATE)
  );

  return {
    alphaBase,
    alphaT,
    intervals,
    elapsedMinutes: Math.floor(elapsedMs / 60000),
    isDecaying: intervals > 0,
    isStrangled: alphaT <= OMEGA_EXIT_CONFIG.ALPHA_MIN + 0.05, // Near floor
  };
}

// ━━ OMEGA 3: ATR TRAILING SHIELD — Compute new SL with time-decay ━━
// LONG:  NuevoSL = max(SL_actual, P_max − (ATR_actual × α_t))
// SHORT: NuevoSL = min(SL_actual, P_min + (ATR_actual × α_t))
// CRITICAL: NuevoSL must never permit loss > PROP_DAILY_DRAWDOWN_LIMIT if Prop Firm active.
function calculateATRTrailingShield(config) {
  const {
    direction, currentSL, currentPrice, peakPrice, atr, regime, openedAt,
    symbol = 'UNKNOWN',
    propFirmEnabled = false,
    propDailyDrawdownLimit = 5.0,
    entryPrice = 0,
    positionSizeUSD = 0,
  } = config;

  if (!atr || atr <= 0) return { newSL: currentSL, slUpdated: false, hitSL: false, exitReason: null, reason: 'NO_ATR' };

  // Calculate decayed α
  const decay = calculateTimeDecayAlpha(regime, openedAt);
  const alpha_t = decay.alphaT;

  const isLong = direction === 'buy' || direction === 'LONG';
  let newSL;

  if (isLong) {
    // LONG: NuevoSL = max(SL_actual, P_max − (ATR × α_t))
    const candidateSL = peakPrice - (atr * alpha_t);
    newSL = Math.max(currentSL, candidateSL);
  } else {
    // SHORT: NuevoSL = min(SL_actual, P_min + (ATR × α_t))
    const candidateSL = peakPrice + (atr * alpha_t);
    newSL = (currentSL <= 0) ? candidateSL : Math.min(currentSL, candidateSL);
  }

  // ━━ PROP FIRM GUARD: SL must never exceed daily drawdown limit ━━
  if (propFirmEnabled && entryPrice > 0 && positionSizeUSD > 0) {
    const maxLossPercent = propDailyDrawdownLimit / 100;
    const maxLossUSD = positionSizeUSD * maxLossPercent;
    const maxSLDistance = maxLossUSD / (positionSizeUSD / entryPrice);

    if (isLong) {
      const propFloor = entryPrice - maxSLDistance;
      if (newSL < propFloor) {
        newSL = propFloor;
        console.log(`[OMEGA-PROP] 🛡️ SL clamped to Prop Firm floor: ${propFloor.toFixed(6)} | MaxLoss: $${maxLossUSD.toFixed(2)}`);
      }
    } else {
      const propCeiling = entryPrice + maxSLDistance;
      if (newSL > propCeiling) {
        newSL = propCeiling;
        console.log(`[OMEGA-PROP] 🛡️ SL clamped to Prop Firm ceiling: ${propCeiling.toFixed(6)} | MaxLoss: $${maxLossUSD.toFixed(2)}`);
      }
    }
  }

  // Normalize to instrument tick size
  const tickSize = getTickSize(symbol);
  newSL = normalizeToTickSize(newSL, tickSize);

  // Determine if SL was actually updated (ratchet only moves in protective direction)
  const slUpdated = isLong ? (newSL > currentSL) : (currentSL <= 0 || newSL < currentSL);

  // Determine if price has hit the new SL
  const hitSL = isLong ? (currentPrice <= newSL) : (currentPrice >= newSL);

  // Exit reason: TIME_DECAY_STRANGLE if α is near floor, else ATR_SHIELD_HIT
  let exitReason = null;
  if (hitSL) {
    exitReason = decay.isStrangled ? 'TIME_DECAY_STRANGLE' : 'ATR_SHIELD_HIT';
  }

  return {
    newSL,
    slUpdated,
    hitSL,
    exitReason,
    alpha: alpha_t,
    alphaBase: decay.alphaBase,
    intervals: decay.intervals,
    elapsedMinutes: decay.elapsedMinutes,
    isStrangled: decay.isStrangled,
    isDecaying: decay.isDecaying,
    tickSize,
  };
}

// ━━ OMEGA 4: SMC FRONT-RUNNING — Dynamic TP with tick precision ━━
// TP_final = SMC_Level ∓ (ATR × 0.05)
// LONG:  TP = SMC_Level − offset  (sell BEFORE the liquidity wall)
// SHORT: TP = SMC_Level + offset  (buy back BEFORE the liquidity wall)
function calculateSMCFrontRunTP(config) {
  const { smcLevel, atr, direction, symbol } = config;

  if (!smcLevel || smcLevel <= 0 || !atr || atr <= 0) {
    return { tpFinal: null, reason: 'NO_SMC_DATA' };
  }

  const isLong = direction === 'buy' || direction === 'LONG';
  const offset = atr * OMEGA_EXIT_CONFIG.SMC_FRONT_RUN_ATR_FACTOR;

  // Front-run: exit 2% ATR BEFORE the SMC level
  let tpRaw = isLong ? (smcLevel - offset) : (smcLevel + offset);

  // Normalize to tick size (prevents Bybit order rejection)
  const tickSize = getTickSize(symbol);
  const tpFinal = normalizeToTickSize(tpRaw, tickSize);

  return {
    tpFinal,
    smcLevel,
    offset: normalizeToTickSize(offset, tickSize),
    tickSize,
    reason: 'SMC_FRONT_RUN',
  };
}

// ━━ OMEGA 5: ORACLE VETO — Smart Close with friction protection ━━
// Logic: IF (Regime_Actual == OPPOSITE_DIRECTION) AND (PnL_Unrealized > Total_Friction_Fees)
//        → EXECUTE Market Close
// This prevents the Oracle from closing trades with micro-gains that become
// net losses after taker fees are charged (anti-fee-drain).
function checkOracleVeto(config) {
  const {
    position, currentRegime, currentPrice,
    totalFrictionFees = 0, positionSizeUSD = 0, entryPrice = 0,
  } = config;

  const direction = position.direction || position.side;
  const isLong = direction === 'buy' || direction === 'LONG';
  const regimeUpper = (currentRegime || 'NEUTRAL').toUpperCase();

  // Determine if regime is opposing our direction
  const opposingRegimes = isLong
    ? OMEGA_EXIT_CONFIG.OPPOSING_REGIMES_LONG
    : OMEGA_EXIT_CONFIG.OPPOSING_REGIMES_SHORT;

  const isOpposing = opposingRegimes.some(r => regimeUpper.includes(r));

  if (!isOpposing) {
    return { shouldClose: false, reason: 'REGIME_ALIGNED' };
  }

  // Calculate unrealized PnL in USD
  const entry = parseFloat(entryPrice || position.entryPrice) || 0;
  const size = parseFloat(positionSizeUSD || position.positionSizeUSD) || 0;

  if (entry <= 0 || size <= 0) {
    return { shouldClose: false, reason: 'MISSING_DATA' };
  }

  const unrealizedPnL = isLong
    ? (currentPrice - entry) * (size / entry)
    : (entry - currentPrice) * (size / entry);

  // Calculate total friction (entry fee + exit fee + slippage estimate)
  let friction = totalFrictionFees;
  if (friction <= 0) {
    // Fallback: Bybit round-trip taker (0.055% × 2) + slippage estimate (0.1%)
    const feeRate = 0.0011;
    friction = size * feeRate + (size * 0.001);
  }

  // ORACLE VETO: Only close if unrealized PnL exceeds friction costs
  if (unrealizedPnL > friction) {
    console.log(`[OMEGA-ORACLE] 🔮 VETO EJECUTADO | Regime: ${regimeUpper} vs ${direction} | PnL: $${unrealizedPnL.toFixed(4)} > Friction: $${friction.toFixed(4)}`);
    return {
      shouldClose: true,
      reason: 'ORACLE_VETO',
      exitReason: 'ORACLE_VETO',
      unrealizedPnL,
      friction,
      regime: regimeUpper,
    };
  }

  // PnL doesn't cover friction → suppress veto (avoid fee-drain exit)
  return {
    shouldClose: false,
    reason: 'PNL_BELOW_FRICTION',
    unrealizedPnL,
    friction,
  };
}

// ━━ OMEGA EXPORTS ━━
export {
  OMEGA_EXIT_CONFIG,
  getTickSize,
  normalizeToTickSize,
  calculateTimeDecayAlpha,
  calculateATRTrailingShield,
  calculateSMCFrontRunTP,
  checkOracleVeto,
};

function log(msg, d = '') {
  console.log(`[${new Date().toISOString()}] [RISK] ${msg}`, d || '');
}

// ═══════════════════════════════════════════════════════════════
// 🛡️ INYECCIÓN FORENSE — Quant Audit Dashboard 🛡️
// Cada cierre autónomo genera un recibo inmutable en Redis
// ═══════════════════════════════════════════════════════════════
async function saveTradeReceipt(position, exitPrice, reason) {
  try {
    const entryPrice = parseFloat(position.entryPrice) || 0;
    const positionSizeUSD = parseFloat(position.positionSizeUSD) || 100;
    
    // ━━ CALCULAR PnL CON FRICCIÓN (solo PAPER) ━━
    // 1. Calcular PnL bruto sin comisiones
    const pnlAbsoluteRaw = position.direction === 'buy'
      ? exitPrice - entryPrice
      : entryPrice - exitPrice;
    
    // 2. Calcular comisiones (entrada + salida) con Smart Fees
    const entryFee = parseFloat(position.entryFee) || 0; // Ya pagada en apertura
    // Usar smart fee: assume taker por defecto (más conservador)
    const exitFee = calculateSmartFee(positionSizeUSD, position.symbol || 'BTCUSDT', false);
    const totalFees = entryFee + exitFee;
    
    // 3. PnL neto (restar comisiones)
    const pnlAbsolute = pnlAbsoluteRaw - totalFees;
    const pnlPercent = entryPrice > 0 ? ((pnlAbsolute / entryPrice) * 100).toFixed(4) : '0.0000';
    
    const durationMinutes = position.openedAt || position.createdAt
      ? ((Date.now() - (position.openedAt || position.createdAt)) / 60000).toFixed(2)
      : '0.00';

    const receipt = {
      tradeId: position.tradeId || 'unknown',
      symbol: position.symbol || 'unknown',
      mode: position.executionMode === 'SHADOW' ? 'SHADOW' : (position.executorMode || 'UNKNOWN'),
      direction: position.direction || 'unknown',
      entryTime: position.openedAt || position.createdAt || Date.now(),
      exitTime: Date.now(),
      durationMinutes,
      entryPrice,
      rawEntryPrice: position.rawEntryPrice || entryPrice,
      exitPrice: parseFloat(exitPrice) || 0,
      pnlAbsoluteRaw: parseFloat(pnlAbsoluteRaw.toFixed(6)),
      feesSimulated: parseFloat(totalFees.toFixed(6)),
      pnlAbsolute: parseFloat(pnlAbsolute.toFixed(6)),
      pnl: pnlPercent,
      trigger: reason,
      stateAtClose: position.state !== undefined ? position.state : -1,
      slippageApplied: position.rawEntryPrice ? (parseFloat(position.entryPrice) - parseFloat(position.rawEntryPrice)) : 0,
      isShadowTest: position.executionMode === 'SHADOW' || false,
    };

    const redisKey = `audit:trade_history:${(position.executorMode || 'unknown').toLowerCase()}`;

    await redis.lpush(redisKey, JSON.stringify(receipt));
    await redis.ltrim(redisKey, 0, 99); // Mantener últimos 100 recibos

    log(`🔬 [FORENSICS] Recibo guardado: ${receipt.symbol} | PnL: ${receipt.pnl}% | Gatillo: ${receipt.trigger} | Duración: ${receipt.durationMinutes}min`);
  } catch (error) {
    console.error('[RISK] [FORENSICS] Error guardando recibo:', error.message);
  }
}

// [v10.15 OMEGA-ALPHA] Leverage now dynamic — leverageEngine.js used in multiExchangeEngine.js
// MAX_LEVERAGE is the ceiling (10x); actual leverage computed per-symbol at execution time

function getLeverageForSymbol(symbol) {
  const isFuture = COMMODITY_FUTURES.some(c => symbol.includes(c));
  return isFuture ? MAX_LEVERAGE : 1;
}

// [v10.15 OMEGA-ALPHA] Fractional Kelly position sizing — volatility-adjusted
// Replaces fixed risk% with Kelly-based adaptive sizing
function calculatePositionSize(capital, price, distanceToSL, symbol, atrValue = 0, avgATR14 = 0) {
  const leverage = getLeverageForSymbol(symbol);
  const KELLY_FRACTION = parseFloat(process.env.KELLY_FRACTION) || 0.5;
  const BASE_RISK_FACTOR = 0.08;
  
  // ATR factor adjusts position size down in high volatility
  const atrFactor = avgATR14 > 0 && atrValue > 0 
    ? Math.max(0.5, Math.min(3.0, atrValue / avgATR14))
    : 1.0;
  
  const riskAmount = capital * (BASE_RISK_FACTOR * (1 / atrFactor)) * KELLY_FRACTION;
  return (riskAmount * leverage) / (distanceToSL / price);
}

async function calculateRiskLevels(signal) {
  // 🛡️ BARRERA DE INTEGRIDAD v8.2.2 - Filtrado de Señales Fantasma
  if (!signal || !signal.symbol || signal.symbol === 'undefined' || signal.symbol === '') {
    throw new Error('Señal malformada: Símbolo undefined');
  }

  const symbol = signal.symbol;
  console.log("[DEBUG] signal.price=" + signal.price + ", symbol=" + signal.symbol); let price = parseFloat(signal.price) || 0;
  console.log("[DEBUG] priceafterparse=" + price);
  // FIX: Fallback to Redis if price is missing in signal
  if (!price || price === 0) {
    const priceFromRedis = await redis.get(`current_price:${symbol}`);
    if (priceFromRedis && parseFloat(priceFromRedis) > 0) {
      price = parseFloat(priceFromRedis);
      log(`📡 [PRICE-REDIS] ${symbol}: price=${price.toFixed(4)} (leído de Redis)`);
    }
  }
  const hotScore = parseFloat(signal.hotScore) || 50;
  
  let direction = signal.direction || signal.side;
  if (!direction) {
    if (signal.target && parseFloat(signal.target) > price) {
      direction = 'buy';
    } else if (signal.target && parseFloat(signal.target) < price) {
      direction = 'sell';
    } else {
      direction = 'buy'; // fallback default
    }
  }
  
  if (direction) {
    direction = String(direction).toLowerCase();
    if (direction === 'long') direction = 'buy';
    if (direction === 'short') direction = 'sell';
  }

  // ━━ ESCUDOS DINÁMICOS v7.0 — ATR DESDE REDIS ━━
  // Prioridad: 1) Redis atr:${symbol}  2) Señal entrante  3) Fallback API
  let atr = 0;
  try {
    const atrFromRedis = await redis.get(`atr:${symbol}`);
    if (atrFromRedis && parseFloat(atrFromRedis) > 0) {
      atr = parseFloat(atrFromRedis);
      log(`📡 [ATR-REDIS] ${symbol}: ATR=${atr.toFixed(6)} (leído de Redis)`);
    } else if (signal.atr && parseFloat(signal.atr) > 0) {
      atr = parseFloat(signal.atr);
      log(`📡 [ATR-SIGNAL] ${symbol}: ATR=${atr.toFixed(6)} (de señal entrante)`);
    } else {
      // Fallback de emergencia: API externa (solo si Redis no tiene datos)
      const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
      atr = calculateATR(ohlcv, 14);
      log(`📡 [ATR-API] ${symbol}: ATR=${atr.toFixed(6)} (fallback API — actualizar Redis)`);
      // Guardar en Redis para la próxima vez
      if (atr > 0) await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 3600);
    }
  } catch (e) {
    atr = price * 0.008; // Último recurso: estimación
    log(`⚠️ [ATR-FALLBACK] ${symbol}: ATR estimado=${atr.toFixed(6)} (sin Redis ni API)`);
  }

  if (atr <= 0) atr = price * 0.008; // Seguridad absoluta

  // ━━ v10.2: VALIDACIÓN ATR — Rechazar señales con ATR inválido ━━
  // Memecoins con precios micro truncados producen ATR=0 → TP/SL = entry → trade zombie
  if (atr <= 0 || (atr < price * 0.001 && price > 0)) {
    log(`🚫 [ATR-GATE] ${symbol}: ATR=${atr} inválido (< 0.1% del precio $${price}). Señal rechazada.`);
    return { ...signal, rejected: true, rejectionReason: 'ATR_INVALIDO' };
  }

  // ━━ [LEY 5][LEY 6] v11.5.1 MINIMUM VOLATILITY FLOOR ━━
  // Reject signals where ATR is so low that projected profit cannot reasonably
  // exceed round-trip fees. Complements the Fee Intelligence Engine (v11.4.0).
  // ATR/price ratio below threshold means the asset is effectively dead — no
  // movement to capture, all profit eaten by taker fees × leverage.
  // This is NOT the same as ATR_INVALIDO (sanity check for memecoin truncation).
  // It's a viability check: "Is this asset moving enough to be worth trading?"
  const ATR_MIN_VOLATILITY_PCT = parseFloat(process.env.ATR_MIN_VOLATILITY_PCT) || 0.3; // 0.3% default
  const atrVolatilityPct = (atr / price) * 100; // ATR as percentage of price
  if (atrVolatilityPct < ATR_MIN_VOLATILITY_PCT) {
    const FEE_TAKER_LOCAL = parseFloat(process.env.TRADE_FEE_TAKER) || 0.00055;
    const leverageForCalc = parseFloat(refined?.leverage) || parseFloat(process.env.MAX_LEVERAGE) || 10;
    const positionForCalc = parseFloat(refined?.positionSizeUSD) || parseFloat(process.env.POSITION_SIZE_USD) || 50;
    const feeRoundTrip = positionForCalc * leverageForCalc * FEE_TAKER_LOCAL * 2;
    const projectedMove = positionForCalc * (atr / price);
    const minProfitNeeded = feeRoundTrip * 3.0;
    const leverageAdjustedMove = projectedMove * leverageForCalc;

    log(`🚫 [VOL-FLOOR] ${symbol}: ATR=${atrVolatilityPct.toFixed(3)}% < ${ATR_MIN_VOLATILITY_PCT}% minimum | Move: $${leverageAdjustedMove.toFixed(2)} < Need: $${minProfitNeeded.toFixed(2)} | Fees: $${feeRoundTrip.toFixed(2)}`);
    await redis.incr('metrics:vol_floor_veto_count');
    return { ...signal, rejected: true, rejectionReason: 'VOLATILITY_TOO_LOW' };
  }

  // ━━ v10.2: PRECISIÓN DINÁMICA — Memecoins necesitan más decimales ━━
  // PEPE=$0.00000608 necesita 10 decimales, BTC=$94000 necesita 2
  const pricePrecision = price < 0.0001 ? 10 : price < 0.01 ? 8 : price < 1 ? 6 : price < 100 ? 4 : 2;
  const atrPrecision = Math.max(pricePrecision, 6); // ATR siempre al menos 6

  // ━━ ESCUDOS DINÁMICOS: SL = ATR * 1.5 | TP = ATR * 3 ━━
  const strength = hotScore / 100;
  let entry = price;
  let target, stopLoss;

  // v8.2: Usar valores dinámicos
  const sl_mult = DYNAMIC_ATR_SL || RISK_PARAMS.atrMultiplierStop;
  const tp_mult = DYNAMIC_ATR_TP || RISK_PARAMS.atrMultiplierTarget;

  if (direction === 'buy') {
    stopLoss = price - (atr * sl_mult);
    target = price + (atr * tp_mult * strength);
  } else {
    stopLoss = price + (atr * sl_mult);
    target = price - (atr * tp_mult * strength);
  }

  // ━━ [v10.15 OMEGA-ALPHA] FRACTIONAL KELLY POSITION SIZING ━━
  // Replaces fixed $50 position size with volatility-adjusted Fractional Kelly.
  // Formula: position_size_usd = available_balance * (0.08 * (1 / atr_factor)) * KELLY_FRACTION
  // Dual-Mode Margin Shield: capped at 80% of account balance.
  // [LEY 1] Uses Titanium balance (mode-separated) — no cross-mode leakage.
  // [LEY 6] Mitigación Data Bleed: reads only single-mode Titanium balance key.

  // Step 1: Resolve available balance (Titanium-synced or fallback to VAULT_CAPITAL)
  const availableBalance = currentBalance > 0 ? currentBalance : parseFloat(process.env.VAULT_CAPITAL) || 438;
  
  // Step 2: Calculate ATR factor (current volatility / baseline)
  // Baseline avgATR14: try Redis key or fallback to current ATR as baseline
  let avgATR14 = atr; // fallback: assume current = baseline
  try {
    const avgATRFromRedis = await redis.get(`atr:avg14:${symbol}`);
    if (avgATRFromRedis && parseFloat(avgATRFromRedis) > 0) {
      avgATR14 = parseFloat(avgATRFromRedis);
    }
  } catch (_) { /* fallback to currentATR */ }
  
  const atrFactor = avgATR14 > 0 ? atr / avgATR14 : 1.0;
  // Cap ATR factor between 0.5 and 3.0 to prevent extreme position sizes
  const atrFactorCapped = Math.max(0.5, Math.min(3.0, atrFactor));
  
  // Step 3: Calculate position size using Fractional Kelly
  const BASE_RISK_CAPITAL_FACTOR = 0.08; // 8% of capital at risk
  const KELLY_FRACTION = parseFloat(process.env.KELLY_FRACTION) || 0.5;
  
  let positionSizeUSDKelly = availableBalance * (BASE_RISK_CAPITAL_FACTOR * (1 / atrFactorCapped)) * KELLY_FRACTION;
  
  // Step 4: Dual-Mode Margin Shield — cap at 80% of account
  const MAX_POSITION_PCT_OF_BALANCE = 0.80;
  const maxAllowedPosition = availableBalance * MAX_POSITION_PCT_OF_BALANCE;
  positionSizeUSDKelly = Math.min(positionSizeUSDKelly, maxAllowedPosition);
  
  // Step 5: Floor at minimum exchang level ($10 for most Bybit linear contracts)
  const MIN_POSITION_SIZE = 10;
  let finalPositionSizeUSD = Math.max(MIN_POSITION_SIZE, positionSizeUSDKelly);
  
  // Legacy fixed size override (if KELLY_FRACTION not configured, use env POSITION_SIZE_USD)
  if (!process.env.KELLY_FRACTION) {
    const fixedSize = parseFloat(process.env.POSITION_SIZE_USD);
    finalPositionSizeUSD = isNaN(fixedSize) ? finalPositionSizeUSD : fixedSize;
  }
  
  const qty = finalPositionSizeUSD / (parseFloat(entry) > 0 ? parseFloat(entry) : 1);
  const qtyRounded = parseFloat(qty.toFixed(6));

  const refined = {
    ...signal,
    direction: direction,
    entry: entry.toFixed(pricePrecision),
    target: target.toFixed(pricePrecision),
    stopLoss: stopLoss.toFixed(pricePrecision),
    atr: atr.toFixed(atrPrecision),
    atrSource: atr > 0 ? 'redis' : 'estimated',
    slDistance: Math.abs(price - stopLoss).toFixed(pricePrecision),
    tpDistance: Math.abs(target - price).toFixed(pricePrecision),
    volatilityRank: Math.round(strength * 100),
    timestamp: Date.now(),
    // ━━ [v10.15 OMEGA-ALPHA] Fractional Kelly position size ━━
    positionSizeUSD: finalPositionSizeUSD,
    qty: qtyRounded,
    kellyFraction: KELLY_FRACTION,
    atrFactor: parseFloat(atrFactorCapped.toFixed(3)),
    availableBalance: parseFloat(availableBalance.toFixed(2)),
    qtyCalculationInfo: `Kelly: $${availableBalance.toFixed(2)} * (0.08 / ${atrFactorCapped.toFixed(2)}) * ${KELLY_FRACTION} = $${finalPositionSizeUSD.toFixed(2)} | Qty = ${qtyRounded} coins`
  };

  await redis.set(`signal_entry:${symbol}`, refined.entry);
  await redis.set(`signal_target:${symbol}`, refined.target);
  await redis.set(`signal_sl:${symbol}`, refined.stopLoss);
  await redis.set(`hotscore:${symbol}`, refined.hotScore);
  await redis.set(`atr:${symbol}`, refined.atr);
  await redis.set(`signal_time:${symbol}`, new Date().toLocaleTimeString());
  await redis.set(`signal_direction:${symbol}`, direction);
  await redis.set(`current_price:${symbol}`, price.toFixed(pricePrecision));

  return refined;
}

function calculateATR(ohlcv, period) {
  if (!ohlcv || ohlcv.length < period) return 0;
  let trSum = 0;
  for (let i = 1; i < ohlcv.length; i++) {
    const high = ohlcv[i][2];
    const low = ohlcv[i][3];
    const closePrev = ohlcv[i-1][4];
    const tr = Math.max(high - low, Math.abs(high - closePrev), Math.abs(low - closePrev));
    trSum += tr;
  }
  return trSum / period;
}

async function calculateTrailingStop(position, currentPrice) {
  // ━━ OMNI-BERSERKER V9.0: Anti-Stop Hunt — SL TICK VERIFICATION ━━
  // Requiere 3 ticks consecutivos debajo del SL para confirmar cierre
  const slConfirmed = await verifySLWithTicks(position, currentPrice);
  if (!slConfirmed) {
    // SL no confirmado aún — no cerrar por mecha/wick
    return { shouldClose: false, reason: 'SL_TICK_PENDING', stopLoss: position.stopLoss };
  }
  
  // ━━ APEX V5.0: Monitoreo Omni-Dimensional Primario ━━
  // 1. CRONOS-DECAY: Estrangulamiento temporal
  const cronosCheck = checkCronosDecay(position, currentPrice);
  if (cronosCheck.shouldClose) {
    console.log(`[APEX-OMNI] 🚨 CIERRE CRONOS | ${cronosCheck.reason} | Minuto ${cronosCheck.ageMinutes}`);
    await redis.publish('CLOSE_POSITION', JSON.stringify({
      ...position,
      reason: cronosCheck.reason,
      exitPrice: currentPrice,
      apexState: cronosCheck.apexState
    }));
    await saveTradeReceipt(position, currentPrice, cronosCheck.reason);
    position.state = POSITION_STATE.CLOSED;
    return { shouldClose: true, reason: cronosCheck.reason, apexState: cronosCheck.apexState };
  }
  
  // 2. LIQUIDITY WALL EJECTION: Detectar Order Block masivo
  const wallCheck = await checkLiquidityWallEjection(position, currentPrice);
  if (wallCheck.shouldClose) {
    console.log(`[APEX-OMNI] 🚨 CIERRE EJECTION | ${wallCheck.reason} | Block: $${wallCheck.blockSize}`);
    await redis.publish('CLOSE_POSITION', JSON.stringify({
      ...position,
      reason: wallCheck.reason,
      exitPrice: currentPrice,
      apexState: 'WALL_EJECTION'
    }));
    await saveTradeReceipt(position, currentPrice, 'LIQUIDITY_WALL_EJECTION');
    position.state = POSITION_STATE.CLOSED;
    return { shouldClose: true, reason: wallCheck.reason, apexState: 'WALL_EJECTION' };
  }
  
  // 3. SMART PARTIALS: Verificar TP1 para dividir posición
  const partialCheck = checkSmartPartials(position, currentPrice);
  if (partialCheck.shouldPartial) {
    console.log(`[APEX-OMNI] ✂️ SMART PARTIAL | Cerrar: $${partialCheck.partialSizeUSD.toFixed(2)} | Quedar: $${partialCheck.remainingSizeUSD.toFixed(2)}`);
    // Aquí publicar cierre parcial
  }
  
  // 4. V-ATR: Calcular multiplicador basado en volumen
  const vATRMultiplier = await calculateVATRMultiplier(position.symbol, position.direction);
  position.vATRMultiplier = vATRMultiplier;
  
  // ═══════════════════════════════════════════════════════════════════════════════
  // Lógica original de trailing (con V-ATR dinámico)
  const state = position.state;
  const entry = position.entryPrice;
  const direction = position.direction;
  const initialSL = position.initialSL;
  const highWater = position.highWater || entry;
  const config = TRAILING_CONFIG;

  const pnlPercent = direction === 'buy' 
    ? (currentPrice - entry) / entry 
    : (entry - currentPrice) / entry;

  if (state >= POSITION_STATE.CLOSED) {
    return { shouldClose: true, reason: 'ALREADY_CLOSED' };
  }

  if (state === POSITION_STATE.INITIAL) {
    if (pnlPercent >= config.breakEvenActivation) {
      position.state = POSITION_STATE.BREAKEVEN;
      position.stopLoss = entry;
      log(`🛡️ [ESTRANGULADOR] ${position.symbol} -> BREAKEVEN | PnL: ${(pnlPercent * 100).toFixed(2)}%`);
      return { shouldClose: false, stopLoss: entry, state: POSITION_STATE.BREAKEVEN };
    }
    if (pnlPercent < -RISK_PARAMS.maxRiskPerTrade * 2) {
      log(`💀 [ESTRANGULADOR] ${position.symbol} -> CUT | PnL: ${(pnlPercent * 100).toFixed(2)}%`);
      return { shouldClose: true, reason: 'MAX_RISK', stopLoss: initialSL };
    }
    return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
  }

  if (state === POSITION_STATE.BREAKEVEN) {
    if (pnlPercent >= config.trailingActivation) {
      position.state = POSITION_STATE.TRAILING;
      position.highWater = currentPrice;
      
      let trailDist = config.trailingStep;
      if (config.useVolatilityAdapter && position.atr) {
        trailDist = position.atr * config.volatilityMultiplier / position.entryPrice;
        trailDist = Math.max(config.trailingStep * 0.5, Math.min(config.trailingStep * 2, trailDist));
      }
      
      const newTrailSL = direction === 'buy' 
        ? currentPrice * (1 - trailDist)
        : currentPrice * (1 + trailDist);
      position.stopLoss = newTrailSL;
      position.trailDistance = trailDist;
      log(`🐺 [ESTRANGULADOR] ${position.symbol} -> PERSECUCIÓN | HW: ${currentPrice} | SL: ${newTrailSL} | Dist: ${(trailDist * 100).toFixed(2)}%`);
      return { shouldClose: false, stopLoss: newTrailSL, state: POSITION_STATE.TRAILING, trailDistance: trailDist };
    }
    if (pnlPercent < config.breakEvenActivation * 0.5) {
      position.state = POSITION_STATE.INITIAL;
      return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
    }
    return { shouldClose: false, stopLoss: entry, state: POSITION_STATE.BREAKEVEN };
  }

  if (state === POSITION_STATE.TRAILING) {
    const newHigh = direction === 'buy' 
      ? Math.max(highWater, currentPrice)
      : Math.min(highWater, currentPrice);
    
    let trailDist = position.trailDistance || config.trailingStep;
    if (config.useVolatilityAdapter && position.atr && !position.trailDistance) {
      trailDist = position.atr * config.volatilityMultiplier / position.entryPrice;
      trailDist = Math.max(config.trailingStep * 0.5, Math.min(config.trailingStep * 2, trailDist));
      position.trailDistance = trailDist;
    }
    
    const newTrailSL = direction === 'buy'
      ? newHigh * (1 - trailDist)
      : newHigh * (1 + trailDist);

    const currentSL = position.stopLoss;
    const effectiveMove = direction === 'buy'
      ? (currentPrice - currentSL) / currentSL
      : (currentSL - currentPrice) / currentSL;

    if (effectiveMove <= 0) {
      log(`✂️ [ESTRANGULADOR] ${position.symbol} -> CORTE | HW: ${newHigh} | Diff: ${(effectiveMove * 100).toFixed(2)}%`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({ ...position, reason: 'TRAILING_STOP' }));
      await saveTradeReceipt(position, currentPrice, 'TRAILING_STOP');
      position.state = POSITION_STATE.CLOSED;
      return { shouldClose: true, reason: 'TRAILING_STOP', stopLoss: currentSL };
    }

    position.highWater = newHigh;
    position.stopLoss = newTrailSL;
    return { shouldClose: false, stopLoss: newTrailSL, state: POSITION_STATE.TRAILING, highWater: newHigh };
  }

  return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
}

// ... (previous imports)

// ━━ VOLATILITY SHIELD: Escudo de Protección ante Turbulencias ━━
const VOLATILITY_SHIELD_CONFIG = {
  HIGH_VOL_THRESHOLD: 0.04,      // 4% ATR pct = Riesgo al 50%
  EXTREME_VOL_THRESHOLD: 0.07,   // 7% ATR pct = Pausar nuevas / Cerrar abiertas
  RISK_MULTIPLIER_HIGH: 0.5,     // Reducción de munición
  EMERGENCY_PAUSE_MS: 300000,    // 5 min de pausa total
};

let globalVolatilityPauseUntil = 0;

async function checkVolatilityShield(symbol) {
  try {
    const oracleKey = `oracle:features:${symbol}`;
    const oracleDataRaw = await redis.get(oracleKey);
    if (!oracleDataRaw) return { multiplier: 1.0, pause: false };

    const data = JSON.parse(oracleDataRaw);
    const vol = parseFloat(data.volatility || 0);
    const regime = (data.regime || 'NORMAL').toUpperCase();

    if (vol >= VOLATILITY_SHIELD_CONFIG.EXTREME_VOL_THRESHOLD || regime.includes('EXTREME')) {
      log(`🛑 [VOL-SHIELD] EXTREMA VOLATILIDAD detectada en ${symbol}: ${(vol * 100).toFixed(2)}%`);
      globalVolatilityPauseUntil = Date.now() + VOLATILITY_SHIELD_CONFIG.EMERGENCY_PAUSE_MS;
      return { multiplier: 0, pause: true, reason: 'EXTREME_VOLATILITY' };
    }

    if (vol >= VOLATILITY_SHIELD_CONFIG.HIGH_VOL_THRESHOLD || regime.includes('HIGH_VOL')) {
      log(`⚠️ [VOL-SHIELD] Alta volatilidad en ${symbol}: ${(vol * 100).toFixed(2)}%. Aplicando factor ${VOLATILITY_SHIELD_CONFIG.RISK_MULTIPLIER_HIGH}x`);
      return { multiplier: VOLATILITY_SHIELD_CONFIG.RISK_MULTIPLIER_HIGH, pause: false };
    }

    return { multiplier: 1.0, pause: false };
  } catch (e) {
    return { multiplier: 1.0, pause: false };
  }
}

// [LEY 5] v10.18 BULLETPROOF — Null-safety type guard
function parseSafe(data, fallback = {}) {
  if (typeof data === 'string') {
    try { return JSON.parse(data); } catch (e) { return fallback; }
  }
  if (typeof data === 'object' && data !== null) return data;
  return fallback;
}

async function processSignalDetected(message) {  // [v10.18 BULLETPROOF] Fix JSON.parse("[object Object]")
  try {
    const signal = parseSafe(message);
    if (!signal || !signal.symbol) return;
    
    // 🛡️ BARRERA DE INTEGRIDAD v8.2.2 - Filtrado de Señales Fantasma
    if (!signal || !signal.symbol || signal.symbol === 'undefined' || signal.symbol === '') {
      log(`🗑️ [TRASH] Señal fantasma descartada en RiskManager.`);
      return;
    }

// ═══════════════════════════════════════════════════════════════════════
// [LEY 7] TITANIUM LEASH v10.15 — HARD LIMIT ABSOLUTO: MAX 8 OPERACIONES
    // ═══════════════════════════════════════════════════════════════════════
    // ANTES de evaluar NINGUNA señal, consultar cuántas posiciones abiertas
    // existen. Si >= 8, abortar INMEDIATAMENTE. Sin excepciones.
    // [v10.15 OMEGA-ALPHA] Subido de 3 → 8 para doctrina de diversificación.
    // Este bloqueo es la PRIMERA barrera — antes de Neural Filter, antes de
    // SWARM, antes de todo. Es el bozal de titanio del CEO.
    // ═══════════════════════════════════════════════════════════════════════
    // [LEY 1] Fix: Uso estricto de MODE_PREFIX para evitar Data Bleed
    const TITANIUM_LEASH_NSMODE_PREFIX = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase() === 'LIVE' ? 'executor:live' : 'executor:paper';
    const TITANIUM_LEASH_MAX = 8;
    try {
      const openTradesMembers = await redis.smembers(`${TITANIUM_LEASH_NSMODE_PREFIX}:open_trades`).catch(() => []);
      const openTradesCount = openTradesMembers?.length || 0;
      if (openTradesCount >= TITANIUM_LEASH_MAX) {
        log(`🔒 [TITANIUM LEASH] ████ Límite de ${TITANIUM_LEASH_MAX} operaciones alcanzado (${openTradesCount} abiertas). Señal ${signal.symbol} IGNORADA. ████`);
        await redis.incr('metrics:titanium_leash_block_count').catch(() => {});
        return;
      }
      log(`🔒 [TITANIUM LEASH] ✅ ${openTradesCount}/${TITANIUM_LEASH_MAX} posiciones — señal ${signal.symbol} permitida`);
    } catch (leashErr) {
      // Si Redis falla, BLOQUEAR por seguridad (fail-closed, no fail-open)
      log(`🔒 [TITANIUM LEASH] ⚠️ Error consultando posiciones: ${leashErr.message} — BLOQUEANDO señal por seguridad`);
      return;
    }
    
    // [LEY 4] Blacklist Capa 2 — sincronizada con Analyst y Execution Engine
    const DEAD_COINS = ['ZECUSDT', 'ZEC/USDT', 'PIXELUSDT', 'PIXEL/USDT', 'NEOUSDT', 'NEO/USDT', 'IOTAUSDT', 'IOTA/USDT', 'CRVUSDT', 'CRV/USDT', 'AXSUSDT', 'AXS/USDT', 'PEPEUSDT', 'PEPE/USDT', '1000PEPEUSDT', '1000PEPE/USDT', 'SHIBUSDT', 'SHIB/USDT', '1000SHIBUSDT', '1000SHIB/USDT'];
    const normalizedSymbol = (signal.symbol || '').replace('/', '').toUpperCase();
    if (DEAD_COINS.includes(normalizedSymbol) || DEAD_COINS.includes(signal.symbol)) {
      log(`🛑 [GATE] Señal RECHAZADA: Símbolo en BLACKLIST de Bybit: ${signal.symbol}`);
      return;
    }

    const refined = await calculateRiskLevels(signal);
    
    // v10.2: Check if signal was rejected by ATR gate
    if (refined.rejected) {
      log(`🚫 [ATR-GATE] Señal rechazada: ${refined.symbol} | ${refined.rejectionReason}`);
      return;
    }
    
    const symbol = refined.symbol || signal.symbol;
    const direction = refined.direction || signal.direction || signal.side || 'buy';
    
    // ━━ EMERGENCY PAUSE CHECK ━━
    if (Date.now() < globalVolatilityPauseUntil) {
      log(`🚫 [VOL-SHIELD] Sistema en PAUSA DEFENSIVA por volatilidad. Señal ignorada: ${symbol}`);
      return;
    }

    // ━━ NEURAL FILTER v10.0: The Neural Consensus Engine ━━
    // Reads from ALL agents: Oracle Eye, WFA, OrderFlowTox, Sentiment, Whale
    // RULE: Phantom agents can only VETO (reduce confidence), NEVER force trades
    // All reads are FAIL-SAFE: if agent is down → multiplier = 1.0 (neutral)
    try {
      const oracleKey = `oracle:features:${symbol}`;
      const wfaKey = `wfa:latest:${symbol}`;
      
      // ═══ Read ALL sources in parallel (fail-safe) ═══
      const [oracleDataRaw, wfaDataRaw, toxDataRaw, sentimentRaw, whaleRaw, neuralWeightsRaw] = await Promise.all([
        redis.get(oracleKey).catch(() => null),
        redis.get(wfaKey).catch(() => null),
        redis.get(`toxicity:score:${symbol}`).catch(() => null),
        redis.get('macro:sentiment').catch(() => null),
        redis.get(`whale:alert:${symbol}`).catch(() => null),
        redis.hgetall('system:neural:weights').catch(() => null)
      ]);
      
      // ═══ Parse with neutral fallbacks ═══
      const oracleData = oracleDataRaw ? JSON.parse(oracleDataRaw) : {};
      const wfaData = wfaDataRaw ? JSON.parse(wfaDataRaw) : {};
      const toxData = toxDataRaw ? JSON.parse(toxDataRaw) : {};
      const whaleData = whaleRaw ? JSON.parse(whaleRaw) : {};
      
      // ═══ Neural Weights (auto-evolutionary, or defaults) ═══
      const weights = {
        oracle:    parseFloat(neuralWeightsRaw?.oracle    || '0.20'),
        wfa:       parseFloat(neuralWeightsRaw?.wfa       || '0.25'),
        orderflow: parseFloat(neuralWeightsRaw?.orderflow || '0.15'),
        sentiment: parseFloat(neuralWeightsRaw?.sentiment || '0.10'),
        whale:     parseFloat(neuralWeightsRaw?.whale     || '0.10'),
        analyst:   parseFloat(neuralWeightsRaw?.analyst   || '0.20'),
      };
      
      // ═══ Extract scores (all normalized to 0-1, higher = more confident) ═══
      const regime = (oracleData.regime || 'NEUTRAL').toUpperCase();
      const oracleConfidence = parseFloat(oracleData.confidence || 0.5);
      const wfaScore = parseFloat(wfaData.score || wfaData.fitness || 0.75); // v10.2: WFA neutral fallback = 0.75 (optimistic, not pessimistic)
      const toxicityScore = parseFloat(toxData.toxicityScore || toxData.score || 0); // 0-100, higher = more toxic
      const sentimentLabel = sentimentRaw || 'neutral';
      const whalePressure = parseFloat(whaleData.pressure || 0); // -1 to +1

      // ═══ v10.9.1 POST-RESTART WARMUP DETECTION ═══
      // After PM2 restart, Oracle Eye and WFA need time to recalibrate their models.
      // During this "learning" window, their scores are unreliably low, starving the
      // composite score and blocking ALL signals (Analysis Paralysis).
      // Detection: Oracle has no data OR very low confidence OR explicit LEARN status;
      //            WFA has no score data at all.
      // Fix: Use neutral fallback scores so the system can operate in SMC-only mode
      // while the neural agents warm up. Self-heals automatically once agents calibrate.
      const isOracleLearning = !oracleDataRaw || oracleConfidence < 0.30 ||
        (oracleData.status && String(oracleData.status).toUpperCase().includes('LEARN'));
      const isWfaCalibrating = !wfaDataRaw || (!wfaData.score && !wfaData.fitness);
      const isWarmupMode = isOracleLearning || isWfaCalibrating;

      if (isWarmupMode) {
        log(`🧬 [WARMUP v10.9.1] Post-restart learning mode ACTIVE | Oracle learning: ${isOracleLearning} (conf=${oracleConfidence.toFixed(2)}) | WFA calibrating: ${isWfaCalibrating} | Neutral fallbacks engaged`);
      }
      
      // ═══ Convert to multipliers (all in 0.0 to 1.0 range) ═══
      // Oracle: penalize if regime contradicts direction
      const isLong = direction === 'buy' || direction === 'LONG';
      const isShort = direction === 'sell' || direction === 'SHORT';
      let oracleMultiplier = oracleConfidence;
      if (isLong && regime.includes('CRASH')) oracleMultiplier = 0.1;
      else if (isShort && regime.includes('TREND') && !regime.includes('DOWN')) oracleMultiplier = 0.2;
      else if (regime === 'CHOPPY') oracleMultiplier = 0.5;
      else if (regime === 'SIDELINES') oracleMultiplier = 0.4;
      // ═══ NEUTRAL regime boost: Allow NEUTRAL with high SMC confidence (v10.1) ═══
      else if (regime === 'NEUTRAL') {
        const smcScore = parseFloat(signal.hotScore || 70);
        if (smcScore >= 80) oracleMultiplier = 0.85; // Strong SMC + NEUTRAL = go
        else if (smcScore >= 75) oracleMultiplier = 0.70; // Moderate SMC + NEUTRAL = go
        else oracleMultiplier = 0.55; // Weak SMC + NEUTRAL = cautious
      }
      // ═══ v10.9.1: LOW_VOL_RANGE boost — Don't penalize ranging markets with strong SMC ═══
      else if (regime === 'LOW_VOL_RANGE') {
        const smcScore = parseFloat(signal.hotScore || 70);
        if (smcScore >= 80) oracleMultiplier = Math.max(oracleMultiplier, 0.80); // A+ setup in range = green light
        else if (smcScore >= 70) oracleMultiplier = Math.max(oracleMultiplier, 0.65); // Decent setup in range
        else oracleMultiplier = Math.max(oracleMultiplier, 0.50); // Floor: don't kill ranges
      }

      // ═══ v10.9.1: WARMUP MODE — Neutral fallback for Oracle during post-restart learning ═══
      // When Oracle is calibrating, its raw confidence is unreliably low (0.1-0.3).
      // We floor the multiplier at 0.65 (neutral-optimistic) so the composite isn't starved.
      // This does NOT force trades — other agents (Tox, Whale, Sentiment) still have veto power.
      // Self-heals: once Oracle confidence rises above 0.30, warmup mode disengages automatically.
      if (isWarmupMode) {
        oracleMultiplier = Math.max(oracleMultiplier, 0.65);
      }
      
      // WFA: direct pass-through (with warmup neutral fallback)
      // v10.9.1: During WFA calibration, floor at 0.70 to prevent composite starvation
      const wfaMultiplier = isWarmupMode ? Math.max(wfaScore, 0.70) : wfaScore;
      
      // Toxicity: high toxicity → reduce confidence (toxic > 60 is dangerous)
      const toxMultiplier = toxicityScore > 60 ? 0.3 : toxicityScore > 40 ? 0.6 : 1.0;
      
      // Sentiment: extreme fear/greed can modify conviction — [v13.5.4] SYMMETRIC
      let sentimentMultiplier = 1.0;
      if (isLong) {
        if (sentimentLabel === 'extreme_fear') sentimentMultiplier = 0.6;  // Contrarian caution
        else if (sentimentLabel === 'extreme_greed') sentimentMultiplier = 0.7; // Top signal
        else if (sentimentLabel === 'fear') sentimentMultiplier = 0.8;
      } else {
        // SHORT symmetry: fear = good for shorts, greed = caution
        if (sentimentLabel === 'extreme_greed') sentimentMultiplier = 0.6;  // SHORT contrarian
        else if (sentimentLabel === 'extreme_fear') sentimentMultiplier = 0.7; // SHORT top signal
        else if (sentimentLabel === 'greed') sentimentMultiplier = 0.8;
      }
      
      // Whale: if whale is selling and we want long → reduce
      let whaleMultiplier = 1.0;
      if (whalePressure < -0.5 && isLong) whaleMultiplier = 0.6;
      else if (whalePressure > 0.5 && isShort) whaleMultiplier = 0.6;
      
      // ═══ Composite Neural Score (weighted average) ═══
      const compositeScore = (
        weights.oracle    * oracleMultiplier +
        weights.wfa       * wfaMultiplier +
        weights.orderflow * (1.0 - toxicityScore / 100) + // Invert: low tox = high score
        weights.sentiment * sentimentMultiplier +
        weights.whale     * whaleMultiplier +
        weights.analyst   * (parseFloat(signal.hotScore || 70) / 100)
      );
      
      // ═══ Log the Neural Consensus ═══
      log(`🧠 [NEURAL-FILTER v10.0] ${symbol} | Composite: ${compositeScore.toFixed(3)} | Oracle: ${oracleMultiplier.toFixed(2)} (${regime}) | WFA: ${wfaMultiplier.toFixed(2)} | Tox: ${toxMultiplier.toFixed(2)} | Sent: ${sentimentMultiplier.toFixed(2)} | Whale: ${whaleMultiplier.toFixed(2)}`);
      log(`🧠 [NEURAL-WEIGHTS] oracle:${weights.oracle} wfa:${weights.wfa} flow:${weights.orderflow} sent:${weights.sentiment} whale:${weights.whale} analyst:${weights.analyst}`);
      
      // ═══ COMPOSITE VETO GATE v10.2 + v10.9.1 WARMUP BYPASS ━━
// CEO-APPROVED 29-Apr-2026: ELITE MODE v10.11 — Threshold 75% (Warmup 70%)
// v10.9.1: During post-restart warmup, relax threshold to 70% to prevent analysis paralysis.
//          This is SAFE because: (1) all IMMUTABLE shields remain active (SL, Vol 4%/7%, StairLock, HWM)
//          (2) SWARM limits still cap concurrent trades (3) Self-heals when Oracle confidence > 0.30
// IF confidence_score >= threshold AND regime IN [...] AND signals_SMC >= 1 THEN execute()
      const CONFIDENCE_THRESHOLD = isWarmupMode ? Math.max(CONFIDENCE_THRESHOLD_BASE - 5, 60) : CONFIDENCE_THRESHOLD_BASE;  // Doctrina Maestra: env configurable
      const ALLOWED_REGIMES = ['LOW_VOL_RANGE', 'TRENDING', 'TRENDING_UP', 'TRENDING_DOWN'];
      const MIN_CONFLUENCE_SIGNALS = 1;

      // Verificar confidence score
      // v10.2: ALWAYS use compositeScoreNormalized as primary (signal.hotScore is raw Scout default=50, unreliable)
      const compositeScoreNormalized = compositeScore * 100; // Convertir a escala 0-100
      const confidence_score = compositeScoreNormalized; // Neural composite is the source of truth

      // Contar señales SMC (OB, FVG, Liquidity Sweep, etc.)
      let signals_SMC = 0;
      if (signal.orderBlockScore && signal.orderBlockScore > 20) signals_SMC++;
      if (signal.fvgDetected || (signal.fvgScore && signal.fvgScore > 20)) signals_SMC++;
      if (signal.liquiditySweep || (signal.liqScore && signal.liqScore > 20)) signals_SMC++;
      if (signal.bullishOrderBlock || signal.bearishOrderBlock) signals_SMC++;
      // v10.2: Si la confianza compuesta (multi-agente) >= 70%, contar como señal SMC de consenso
      // Rationale: 78.7% composite = Oracle + WFA + Sentiment + Whale + Analyst ALL agree → strong conviction
      if (confidence_score >= 70) signals_SMC++;

      const regimePermitido = ALLOWED_REGIMES.some(r => regime.includes(r)) || regime === 'NEUTRAL';

      // CONTRATO EXACTO: Aplicar lógica especificada
      if (confidence_score < CONFIDENCE_THRESHOLD) {
        log(`🚫 [GATE] Confidence ${confidence_score.toFixed(0)}% < ${CONFIDENCE_THRESHOLD}% | ${symbol} BLOQUEADO`);
        await redis.incr('metrics:confidence_veto_count');
        return;
      }

      if (!regimePermitido) {
        log(`🚫 [GATE] Regime '${regime}' no en ${ALLOWED_REGIMES.join(', ')} | ${symbol} BLOQUEADO`);
        await redis.incr('metrics:regime_veto_count');
        return;
      }

      if (signals_SMC < MIN_CONFLUENCE_SIGNALS) {
        log(`🚫 [GATE] confluence_signals=${signals_SMC} < ${MIN_CONFLUENCE_SIGNALS} | ${symbol} BLOQUEADO`);
        await redis.incr('metrics:confluence_veto_count');
        return;
      }

      // ═══ [LEY 5][LEY 6] FEE INTELLIGENCE ENGINE v11.4.0 ═══
      // Fee-Viability Filter: Reject trades where round-trip fees consume
      // > X% of projected profit. Uses adaptive threshold from SelfLearning.
      // Does NOT write to open_trades or modify positions (LEY 6 compliance).
      try {
        const positionSizeForFee = parseFloat(refined.positionSizeUSD) || parseFloat(process.env.POSITION_SIZE_USD) || 50;
        const leverageForFee = parseFloat(refined.leverage) || parseFloat(process.env.MAX_LEVERAGE) || 10;
        const atrForFee = parseFloat(refined.atr) || parseFloat(await redis.get(`atr:5m:${symbol}`)) || 0;
        const priceForFee = parseFloat(refined.price || signal.price || signal.entryPrice) || 0;

        const feeCheck = await checkFeeViability({
          symbol: symbol,
          positionSizeUSD: positionSizeForFee,
          leverage: leverageForFee,
          atrValue: atrForFee,
          entryPrice: priceForFee,
          redis
        });

        if (!feeCheck.pass) {
          log(`🚫 [FEE-INTEL] ${symbol} RECHAZADO | ${feeCheck.reason} | Projected: $${feeCheck.details.projectedProfit} | Fees: $${feeCheck.details.feeRoundTrip} | Ratio: ${feeCheck.details.feeRatio}`);
          await redis.incr('metrics:fee_intel_veto_count');
          return;
        }

        if (feeCheck.details.feeRatio && parseFloat(feeCheck.details.feeRatio) > 2.0) {
          log(`⚠️ [FEE-INTEL] ${symbol} | Fee ratio alta: ${feeCheck.details.feeRatio}x (umbral: ${feeCheck.details.minMultiplier}x) | ACEPTADO con cautela`);
        }
      } catch (feeErr) {
        log(`⚠️ [FEE-INTEL] Error en Fee-Viability check: ${feeErr.message} | Procediendo sin filtro`);
      }

      log(`✅ [GATE PASS] ${symbol} | confidence: ${confidence_score.toFixed(0)}% (threshold:${CONFIDENCE_THRESHOLD}%) | regime: ${regime} | confluence: ${signals_SMC} señales${isWarmupMode ? ' | 🧬 WARMUP MODE' : ''}`);

      // ═══ [LEY 5][LEY 6] v13.0 OMEGA: Sentido Araña — Groq Oracle JIT Veto ═══
      try {
        const oraclePrice = refined.price || signal.price || signal.entryPrice || 0;
        const oracleDir = direction || (isLong ? 'buy' : 'sell');
        const oracleResult = await groqAsk(symbol, oracleDir, oraclePrice, regime);
        if (oracleResult.decision === 'VETO') {
          log(`\u{1F6AB} [ORACLE-VETO] ${symbol} ${oracleDir} | Razón: ${oracleResult.reason} | Signal BLOQUEADA por Sentido Araña`);
          await redis.incr('metrics:oracle_veto_count');
          return;
        }
        log(`\u2705 [ORACLE-PASS] ${symbol} ${oracleDir} | Sentido Araña: limpio`);
      } catch (oracleErr) {
        log(`\u26a0\ufe0f [ORACLE] Error ${oracleErr.message} | Continuando sin veto`);
      }

      // ═══ Hard regime conflict check (backward compatible) ═══
      if (isLong && regime.includes('CRASH')) {
        log(`🚫 [NEURAL-BLOCK] LONG in CRASH regime | ${symbol}`);
        return;
      }

      // ━━ VOLATILITY SHIELD CHECK ━━
      const volShield = await checkVolatilityShield(symbol);
      if (volShield.pause) {
        log(`🛑 [VOL-SHIELD] Bloqueando entrada por riesgo extremo: ${symbol}`);
        return;
      }
      if (volShield.multiplier < 1.0) {
        refined.hotScore = refined.hotScore * volShield.multiplier;
        log(`📉 [VOL-SHIELD] Riesgo mitigado: HotScore ajustado a ${refined.hotScore.toFixed(1)} | ${symbol}`);
      }
      
      // ═══ Store agent votes for Neural Ledger post-trade learning ═══
      const voteKey = `neural:votes:${signal.tradeId || symbol + ':' + Date.now()}`;
      await redis.set(voteKey, JSON.stringify({
        oracle: oracleMultiplier > 0.5 ? direction : 'HOLD',
        wfa: wfaMultiplier > 0.5 ? direction : 'HOLD',
        orderflow: toxMultiplier > 0.5 ? direction : 'HOLD',
        sentiment: sentimentMultiplier > 0.7 ? direction : 'HOLD',
        whale: whaleMultiplier > 0.7 ? direction : 'HOLD',
        compositeScore,
        timestamp: Date.now()
      }), 'EX', 86400); // 24h TTL
      
      log(`✅ [NEURAL-FILTER v10.0] PASS: ${symbol} authorized | Composite: ${compositeScore.toFixed(3)} | Votes stored`);
    } catch (e) {
      log(`⚠️ [NEURAL-FILTER] Error en evaluación ML: ${e.message} | Procediendo con cautela (SMC-only mode)`);
    }

    // ━━ SWARM CONTROL: Verificar antes de aprobar ━━
// ... rest of processSignalDetected ...
    const initialCapital = parseFloat(process.env.VAULT_CAPITAL) || 5000;
    
    // 1. Verificar límite de posiciones
    const swarmCheck1 = await checkSwarmMaxPositions(redis);
    if (!swarmCheck1.allowed) {
      log(`[SWARM-BLOCK] ${swarmCheck1.reason} | Señal rechazada: ${signal.symbol}`);
      return;
    }
    
    // 2. Verificar cooldown del activo
    const swarmCheck2 = await checkSwarmCooldown(redis, signal.symbol);
    if (!swarmCheck2.allowed) {
      log(`[SWARM-BLOCK] ${swarmCheck2.reason} | Señal rechazada: ${signal.symbol}`);
      return;
    }
    
    // 3. Verificar correlación direccional
    const swarmCheck3 = await checkSwarmCorrelation(redis, signal.direction);
    if (!swarmCheck3.allowed) {
      log(`[SWARM-BLOCK] ${swarmCheck3.reason} | Señal rechazada: ${signal.symbol}`);
      return;
    }
    
    // 4. Verificar Vault diario
    const swarmCheck4 = await checkSwarmVault(redis, initialCapital);
    if (!swarmCheck4.allowed) {
      log(`[VAULT-BLOCK] ${swarmCheck4.reason} | Señal rechazada: ${signal.symbol}`);
      return;
    }
    
    // [LEY 1] v10.13 FIX: Verificar margen para AMBOS modos (LIVE y PAPER)
    // Solo bloquear si AMBOS modos rechazan — previene data bleed de margen
    const estimatedMargin = refined.positionSizeUSD ? (parseFloat(refined.positionSizeUSD) / (parseFloat(refined.leverage) || parseFloat(process.env.MAX_LEVERAGE) || 1)) : (currentBalance * (calculateAdaptiveRisk(currentBalance, highWaterMark) || 0.03) / (parseFloat(process.env.MAX_LEVERAGE) || 1));
    const originalMode = process.env.EXECUTOR_MODE || 'PAPER';
    const modes = ['LIVE', 'PAPER'];
    let anyModeAllowed = false;
    const marginResults = [];
    for (const mode of modes) {
      process.env.EXECUTOR_MODE = mode;
      const modeMarginCheck = await checkSwarmMarginExposure(redis, estimatedMargin);
      marginResults.push({ mode, ...modeMarginCheck });
      if (modeMarginCheck.allowed) anyModeAllowed = true;
    }
    process.env.EXECUTOR_MODE = originalMode;
    
    if (!anyModeAllowed) {
      const blockedBy = marginResults.filter(r => !r.allowed).map(r => `${r.mode}(${r.cumulativeMargin?.toFixed(2) || '?'}/${r.availableBalance?.toFixed(2) || '?'})`).join(', ');
      log(`[MARGIN-BLOCK] Ambos modos rechazan | ${blockedBy} | Señal: ${signal.symbol}`);
      return;
    }
    
    log(`[MARGIN-SHIELD] ✅ Señal permitida | LIVE: ${marginResults[0].allowed ? 'OK' : 'FULL'} | PAPER: ${marginResults[1].allowed ? 'OK' : 'FULL'} | ${signal.symbol}`);
    
    // Si pasamos todos los filtros SWARM, aprobar
    await redis.publish('RISK_DECISION', JSON.stringify(refined));
    console.log(`[RISK] Risk refined -> ${refined.symbol} | ${refined.direction} | Entry:${refined.entry} | Target:${refined.target} | SL:${refined.stopLoss} | ATR:${refined.atr} | [QTY FIX v10.3] Qty:${refined.qty} | USD:$${refined.positionSizeUSD}`);
    console.log(`[RISK] [QTY CALCULATION] ${refined.qtyCalculationInfo}`);

    // 🛡️ v10.0: SALA DE ESPERA TÁCTICA - Cache pending setups en Redis
    const pendingSetup = {
      symbol: refined.symbol,
      direction: refined.direction,
      entry: refined.entry,
      target: refined.target,
      stopLoss: refined.stopLoss,
      qty: refined.qty,
      positionSizeUSD: refined.positionSizeUSD,
      timestamp: Date.now(),
      atr: refined.atr,
      riskPercentage: refined.riskPercentage || 0
    };
    try {
      await redis.hSet('titanium:pending_setups', refined.symbol, JSON.stringify(pendingSetup));
      await redis.expire('titanium:pending_setups', 3600); // Expire en 1 hora
      console.log(`[WAITING ROOM] Setup cached for ${refined.symbol}`);
    } catch (err) {
      console.error('[WAITING ROOM] Error caching setup:', err.message);
    }
  } catch (err) {
    console.error('[RISK] Error:', err.stack);
  }
}

let redisSubscriber;

async function connectToRedis() {
  // Subscriber: conexion simple con ioredis
  redisSubscriber = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 5000),
    lazyConnect: true,
    enableReadyCheck: true,
    connectTimeout: 15000
  });

  try {
    await redisSubscriber.connect();
    console.log('[RISK] Subscriber Redis conectado');
  } catch (err) {
    console.error('[RISK] Error conectando subscriber:', err.message);
    // ioredis se reconecta automáticamente
  }

  await redisSubscriber.subscribe('ANALYSIS_COMPLETE', 'PRICE_UPDATE', 'POSITION_OPEN', 'DEFCON_TRIGGER');
  
  redisSubscriber.on('message', async (channel, message) => {
    if (channel === 'ANALYSIS_COMPLETE') {
      // ━━ v7.0: Solo procesar señales que PASARON las barreras del Analyst ━━
      try {
        const analysisResult = typeof message === 'object' ? message : JSON.parse(message);
        if (!analysisResult || !analysisResult.symbol) return;
        if (!analysisResult.confirmed) {
          log(`🚫 [GATE] Señal RECHAZADA por Analyst: ${analysisResult.symbol} | Razón: ${analysisResult.rejectionReason || 'baja confianza'}`);
          return;
        }
        await processSignalDetected(analysisResult);
      } catch (e) {
        log(`⚠️ Error procesando ANALYSIS_COMPLETE: ${e.message}`);
      }
    } else if (channel === 'PRICE_UPDATE') {
      await processPriceUpdate(message);
    } else if (channel === 'POSITION_OPEN') {
      await registerPosition(message);
    } else if (channel === 'DEFCON_TRIGGER') {
      // ━━ v7.0: Flash Crash Guardian → Activar DEFCON 1 inmediatamente ━━
      try {
        const defconData = JSON.parse(message);
        log(`🚨 [DEFCON TRIGGER RECIBIDO] De: ${defconData.source} | Severidad: ${defconData.severity} | Activos: ${defconData.crashingAssets}`);
        // Forzar verificación inmediata de todas las posiciones
        await checkDefconTrigger();
      } catch (e) {
        log(`⚠️ Error procesando DEFCON_TRIGGER: ${e.message}`);
      }
    }
  });

  console.log('[RISK] Suscrito a ANALYSIS_COMPLETE, PRICE_UPDATE, POSITION_OPEN, DEFCON_TRIGGER');
}

async function processPriceUpdate(message) {
  try {
    const data = JSON.parse(message);
    const { symbol, price } = data;
    if (!symbol || !price) return;

    const position = positionStates.get(symbol);
    if (!position) return;

    const currentPrice = parseFloat(price);
    const result = await calculateTrailingStop(position, currentPrice);

    if (result.shouldClose) {
      log(`🚨 CIERRE: ${symbol} | Razón: ${result.reason}`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: position.symbol,
        tradeId: position.tradeId,
        reason: result.reason,
        exitPrice: currentPrice,
        finalSL: result.stopLoss,
        state: position.state,
        pnl: position.direction === 'buy'
          ? currentPrice - position.entryPrice
          : position.entryPrice - currentPrice
      }));
      
      await saveTradeReceipt(position, currentPrice, result.reason);
      await trackPnLMetrics(position, currentPrice, result.reason);
      positionStates.delete(symbol);
    } else if (result.stopLoss !== position.stopLoss) {
      position.stopLoss = result.stopLoss;
      position.state = result.state;
      if (result.highWater) position.highWater = result.highWater;
      await redis.set(`trailing_sl:${symbol}`, result.stopLoss.toString());
      log(`📊 SL actualitzado: ${symbol} -> ${result.stopLoss} [Estado: ${result.state}]`);
    }
  } catch (e) {
    log(`Error procesando precio: ${e.message}`);
  }
}

async function registerPosition(message) {
  try {
    const pos = JSON.parse(message);
    const atr = pos.atr ? parseFloat(pos.atr) : await fetchATR(pos.symbol);
    
    positionStates.set(pos.symbol, {
      ...pos,
      state: POSITION_STATE.INITIAL,
      initialSL: pos.stopLoss,
      entryPrice: pos.entryPrice,
      highWater: pos.entryPrice,
      atr,
      createdAt: Date.now()
    });
    log(`📌 Posición registrada: ${pos.symbol} | Entry: ${pos.entryPrice} | SL: ${pos.stopLoss} | ATR: ${atr}`);

    // 🛡️ v10.0: SALA DE ESPERA - Limpiar setup de pending cuando se ejecuta
    try {
      await redis.hdel('titanium:pending_setups', pos.symbol);
      log(`[WAITING ROOM] ✅ Setup removido de espera para ${pos.symbol} (ORDEN EJECUTADA)`);
    } catch (err) {
      log(`[WAITING ROOM] ⚠️ Error limpiando setup: ${err.message}`);
    }
  } catch (e) {
    log(`Error registering posición: ${e.message}`);
  }
}

async function fetchATR(symbol) {
  // ━━ Priorizar Redis sobre API externa ━━
  try {
    const atrFromRedis = await redis.get(`atr:${symbol}`);
    if (atrFromRedis && parseFloat(atrFromRedis) > 0) {
      return parseFloat(atrFromRedis);
    }
  } catch (_) {}

  try {
    const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
    const atr = calculateATR(ohlcv, 14);
    if (atr > 0) await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 3600);
    return atr;
  } catch (e) {
    return 0;
  }
}

const pnlMetrics = {
  totalTrades: 0,
  winningTrades: 0,
  losingTrades: 0,
  totalPnL: 0,
  byReason: {},
  lastUpdate: 0
};

async function trackPnLMetrics(position, exitPrice, reason) {
  const pnl = position.direction === 'buy'
    ? exitPrice - position.entryPrice
    : position.entryPrice - exitPrice;
  
  pnlMetrics.totalTrades++;
  pnlMetrics.totalPnL += pnl;
  
  if (pnl > 0) {
    pnlMetrics.winningTrades++;
  } else {
    pnlMetrics.losingTrades++;
  }
  
  if (!pnlMetrics.byReason[reason]) {
    pnlMetrics.byReason[reason] = { count: 0, pnl: 0 };
  }
  pnlMetrics.byReason[reason].count++;
  pnlMetrics.byReason[reason].pnl += pnl;
  
  pnlMetrics.lastUpdate = Date.now();
  
  await redis.set('metrics:trailing', JSON.stringify(pnlMetrics));
  await redis.set(`metrics:trailing:${position.symbol}`, JSON.stringify({
    ...pnlMetrics,
    lastSymbol: position.symbol,
    lastExit: exitPrice,
    lastPnL: pnl,
    lastReason: reason
  }));
  
  const winRate = pnlMetrics.totalTrades > 0 
    ? (pnlMetrics.winningTrades / pnlMetrics.totalTrades * 100).toFixed(1) 
    : '0';
  log(`📊 [MÉTRICAS] Trades: ${pnlMetrics.totalTrades} | WinRate: ${winRate}% | PnL Total: ${pnlMetrics.totalPnL.toFixed(2)}`);
}

// ═══════════════════════════════════════════════════════════════════
// 🚨 DEFCON 1 — COLA DE LIQUIDACIÓN PRIORIZADA
// En Flash Crash: cerrar posiciones en orden de pérdida más rápida
// Delay de 150ms entre cada cierre para respetar Rate Limit
// ═══════════════════════════════════════════════════════════════════
let isDefconActive = false;

async function defconLiquidationQueue(positionsToClose, reason = 'DEFCON_FLASH_CRASH') {
  if (isDefconActive) {
    log(`🚨 [DEFCON] Ya hay una liquidación en curso — encolando ${positionsToClose.length} posiciones`);
    return;
  }
  isDefconActive = true;

  log(`🚨═══════════════════════════════════════════════════════════════🚨`);
  log(`🚨 [DEFCON 1] FLASH CRASH DETECTADO — Cola de Liquidación Activada`);
  log(`🚨 Posiciones a cerrar: ${positionsToClose.length} | Delay: ${DEFCON_CONFIG.liquidationDelayMs}ms`);
  log(`🚨═══════════════════════════════════════════════════════════════🚨`);

  // ━━ PRIORIZACIÓN: Ordenar por PnL descendente (peores primero) ━━
  const prioritized = positionsToClose
    .map(pos => {
      const entryPrice = parseFloat(pos.entryPrice) || 0;
      const currentPrice = parseFloat(pos.currentPrice) || entryPrice;
      const pnl = pos.direction === 'buy'
        ? currentPrice - entryPrice
        : entryPrice - currentPrice;
      const pnlPercent = entryPrice > 0 ? (pnl / entryPrice) * 100 : 0;
      return { ...pos, pnl, pnlPercent, currentPrice };
    })
    .sort((a, b) => a.pnl - b.pnl); // Ascendente: los que pierden más van primero

  let closed = 0;
  let errors = 0;

  for (const pos of prioritized) {
    try {
      log(`🔴 [DEFCON] Cerrando #${closed + 1}/${prioritized.length}: ${pos.symbol} | PnL: ${pos.pnlPercent.toFixed(2)}% | $${pos.pnl.toFixed(4)}`);

      // Publicar cierre ordenado
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: pos.symbol,
        tradeId: pos.tradeId,
        reason,
        exitPrice: pos.currentPrice,
        finalSL: pos.stopLoss,
        state: pos.state,
        pnl: pos.pnl,
        defconPriority: closed + 1
      }));

      // Guardar recibo forense
      await saveTradeReceipt(pos, pos.currentPrice, reason);
      await trackPnLMetrics(pos, pos.currentPrice, reason);

      // Limpiar estado
      positionStates.delete(pos.symbol);

      closed++;

      // ━━ DELAY DE 150MS — Respetar Rate Limit del Exchange ━━
      if (closed < prioritized.length) {
        await new Promise(resolve => setTimeout(resolve, DEFCON_CONFIG.liquidationDelayMs));
      }
    } catch (e) {
      log(`❌ [DEFCON] Error cerrando ${pos.symbol}: ${e.message}`);
      errors++;
    }
  }

  isDefconActive = false;
  log(`🚨 [DEFCON] Liquidación completada: ${closed} cerradas, ${errors} errores de ${prioritized.length} total`);
}

// 🛡️ v10.0: SALA DE ESPERA - Limpiador de setups expirados
// Cada 30s, verifica si los setups han estado esperando > 1 hora
async function cleanExpiredPendingSetups() {
  try {
    const allSetups = await redis.hgetall('titanium:pending_setups').catch(() => ({})) || {};
    const now = Date.now();
    const expirThresholdMs = 3600000; // 1 hora en milisegundos
    let expired = 0;

    for (const [symbol, setupJson] of Object.entries(allSetups)) {
      try {
        const setup = JSON.parse(setupJson);
        const setupAge = now - (setup.timestamp || now);

        // Si el setup tiene más de 1 hora, eliminarlo
        if (setupAge > expirThresholdMs) {
          await redis.hdel('titanium:pending_setups', symbol);
          log(`[WAITING ROOM] ⏱️ Setup expirado para ${symbol} (${Math.floor(setupAge / 60000)}min de espera)`);
          expired++;
        }
      } catch (e) {
        // Si hay error parseando, eliminar el setup corrupto
        await redis.hdel('titanium:pending_setups', symbol);
      }
    }

    if (expired > 0) {
      log(`[WAITING ROOM] 🧹 Limpieza completada: ${expired} setups expirados eliminados`);
    }
  } catch (e) {
    log(`[WAITING ROOM] ⚠️ Error en limpieza de setups: ${e.message}`);
  }
}

async function checkDefconTrigger() {
  const losingPositions = [];

  for (const [symbol, position] of positionStates) {
    if (position.state === POSITION_STATE.CLOSED) continue;

    try {
      // Leer precio actual desde Redis (CERO API calls)
      const priceStr = await redis.get(`current_price:${symbol}`);
      if (!priceStr) continue;
      const currentPrice = parseFloat(priceStr);
      const entryPrice = parseFloat(position.entryPrice) || 0;

      const pnl = position.direction === 'buy'
        ? currentPrice - entryPrice
        : entryPrice - currentPrice;
      const pnlPercent = entryPrice > 0 ? (pnl / entryPrice) * 100 : 0;

      // Activar DEFCON si la pérdida excede el threshold
      if (pnlPercent <= DEFCON_CONFIG.flashCrashThreshold * 100) {
        losingPositions.push({
          ...position,
          currentPrice,
          pnl,
          pnlPercent
        });
      }
    } catch (_) {}
  }

  // Si hay múltiples posiciones en pérdida profunda, activar DEFCON
  if (losingPositions.length >= 3) {
    await defconLiquidationQueue(losingPositions, 'DEFCON_FLASH_CRASH');
  } else if (losingPositions.length > 0) {
    // Cierre individual normal para 1-2 posiciones
    for (const pos of losingPositions) {
      log(`⚠️ [RISK] Posición en pérdida: ${pos.symbol} PnL: ${pos.pnlPercent.toFixed(2)}% — cierre individual`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: pos.symbol,
        tradeId: pos.tradeId,
        reason: 'MAX_RISK',
        exitPrice: pos.currentPrice,
        pnl: pos.pnl
      }));
      await saveTradeReceipt(pos, pos.currentPrice, 'MAX_RISK');
      positionStates.delete(pos.symbol);
    }
  }
}

async function main() {
  // Conexion Redis principal — ioredis con lazyConnect, conectar explicitamente
  try {
    await redis.connect();
    console.log('[RISK] Redis principal conectado');
  } catch (err) {
    console.error('[RISK] Error conectando Redis principal:', err.message);
    // ioredis reintentara automaticamente con retryStrategy
  }

  await connectToRedis();

  // ━━ OMNI-VOLATILITY v7.0 — LOOP PRINCIPAL ━━
  // Monitoreo con precios desde Redis (CERO API calls en evaluación)
  // DEFCON 1 check integrado cada ciclo
  setInterval(async () => {
    if (redis.status === 'ready') {
      // 🦅 FASE 3: PROP FIRM COMPLIANCE CHECK
      if (PROP_FIRM_CONFIG.ENABLED) {
        try {
          const equityStr = await redis.get('titanium:equity');
          if (equityStr) {
            const currentEquity = parseFloat(equityStr);
            const isCompliant = await checkPropFirmCompliance(currentEquity, redis);
            if (!isCompliant) {
              log(`[PROP-SHIELD] 🚨 SISTEMA BLOQUEADO POR VIOLACIÓN DE REGLAS.`);
            }
          }
        } catch (e) {
          log(`⚠️ Error en Prop Firm Compliance Check: ${e.message}`);
        }
      }

      // 🛡️ v10.0: SALA DE ESPERA - Limpiar setups expirados cada ciclo
      await cleanExpiredPendingSetups();

      redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'riskManager',
        timestamp: Date.now(),
        status: `Omni-Volatility v7.0 | PropFirm: ${PROP_FIRM_CONFIG.ENABLED ? 'ACTIVE' : 'OFF'} | DEFCON 1 Activo`
      }));

      for (const [symbol, position] of positionStates) {
        if (position.state === POSITION_STATE.CLOSED) continue;
        try {
          // ━━ LEER PRECIO DESDE REDIS — CERO API CALLS ━━
          let currentPrice = null;
          const priceFromRedis = await redis.get(`current_price:${symbol}`);
          if (priceFromRedis) {
            currentPrice = parseFloat(priceFromRedis);
          } else {
            // Fallback: API externa solo si Redis no tiene precio
            const ticker = await exchange.fetchTicker(symbol);
            currentPrice = ticker.last;
          }

          const result = await calculateTrailingStop(position, currentPrice);

          if (result.shouldClose) {
            log(`🚨 CIERRE: ${symbol} | Razón: ${result.reason}`);
            await redis.publish('CLOSE_POSITION', JSON.stringify({
              symbol: position.symbol,
              tradeId: position.tradeId,
              reason: result.reason,
              exitPrice: currentPrice,
              finalSL: result.stopLoss,
              state: position.state
            }));
            await saveTradeReceipt(position, currentPrice, result.reason);
            await trackPnLMetrics(position, currentPrice, result.reason);
            positionStates.delete(symbol);
          } else if (result.stopLoss !== position.stopLoss) {
            position.stopLoss = result.stopLoss;
            position.state = result.state;
            if (result.highWater) position.highWater = result.highWater;
            await redis.set(`trailing_sl:${symbol}`, result.stopLoss.toString());
          }
        } catch (e) {
          log(`Error en monitoreo: ${symbol} - ${e.message}`);
        }
      }

      // ━━ DEFCON 1 CHECK — Detectar Flash Crash cada ciclo ━━
      await checkDefconTrigger();
    }
  }, TRAILING_CONFIG.checkInterval);

  process.on('SIGTERM', async () => {
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
}

// ━━ SIMETRÍA TOTAL v10.0: Solo ejecutar main() cuando es proceso standalone ━━
// Cuando executorAgent.js importa este módulo, NO debe ejecutar main()
// (que crea subscriptores duplicados → 3x signal amplification)
const isStandaloneProcess = process.argv[1] && (
  process.argv[1].includes('riskManager') || 
  process.argv[1].endsWith('riskManager.js')
);

if (isStandaloneProcess) {
  main().catch(err => {
    console.error('[RISK] Error fatal:', err);
    process.exit(1);
  });
} else {
  console.log('[RISK] Imported as module — skipping main() subscription (no 3x amplification)');
}
