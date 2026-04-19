import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  enableReadyCheck: true,
  lazyConnect: true,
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

const RISK_PARAMS = {
  maxRiskPerTrade: parseFloat(process.env.RISK_PER_TRADE) || 0.025,
  rewardRiskRatio: 2.5,
  atrMultiplierTarget: 3.0,
  atrMultiplierStop: 1.5,
};

const TRAILING_CONFIG = {
  breakEvenActivation: 0.003,
  trailingActivation: 0.015,
  trailingStep: 0.005,
  checkInterval: 3000,
  useVolatilityAdapter: true,
  volatilityMultiplier: 0.5,
};

const MAX_LEVERAGE = parseFloat(process.env.MAX_LEVERAGE) || 10;

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT', 'NGL'];

const positionStates = new Map();
const atrCache = new Map();

const POSITION_STATE = {
  INITIAL: 0,
  BREAKEVEN: 1,
  TRAILING: 2,
  CLOSED: 3,
};

function log(msg, d = '') {
  console.log(`[${new Date().toISOString()}] [TRAILING] ${msg}`, d || '');
}

function getLeverageForSymbol(symbol) {
  const isFuture = COMMODITY_FUTURES.some(c => symbol.includes(c));
  return isFuture ? MAX_LEVERAGE : 1;
}

function calculatePositionSize(capital, price, distanceToSL, symbol) {
  const leverage = getLeverageForSymbol(symbol);
  const riskAmount = capital * RISK_PARAMS.maxRiskPerTrade;
  return (riskAmount * leverage) / (distanceToSL / price);
}

async function calculateRiskLevels(signal) {
  const symbol = signal.symbol;
  const price = parseFloat(signal.price) || 0;
  const hotScore = parseFloat(signal.hotScore) || 50;
  const direction = signal.direction;

  let atr = 0;
  try {
    const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
    atr = calculateATR(ohlcv, 14);
  } catch (e) {
    atr = price * 0.008;
  }

  const strength = hotScore / 100;
  let entry = price;
  let target, stopLoss;

  if (direction === 'buy') {
    target = price + (atr * RISK_PARAMS.atrMultiplierTarget * strength);
    stopLoss = price - (atr * RISK_PARAMS.atrMultiplierStop * strength);
  } else {
    target = price - (atr * RISK_PARAMS.atrMultiplierTarget * strength);
    stopLoss = price + (atr * RISK_PARAMS.atrMultiplierStop * strength);
  }

  const refined = {
    ...signal,
    entry: entry.toFixed(6),
    target: target.toFixed(6),
    stopLoss: stopLoss.toFixed(6),
    atr: atr.toFixed(6),
    volatilityRank: Math.round(strength * 100),
    timestamp: Date.now()
  };

  await redis.set(`signal_entry:${symbol}`, refined.entry);
  await redis.set(`signal_target:${symbol}`, refined.target);
  await redis.set(`signal_sl:${symbol}`, refined.stopLoss);
  await redis.set(`hotscore:${symbol}`, refined.hotScore);
  await redis.set(`atr:${symbol}`, refined.atr);
  await redis.set(`signal_time:${symbol}`, new Date().toLocaleTimeString());
  await redis.set(`signal_direction:${symbol}`, direction);
  await redis.set(`current_price:${symbol}`, price.toFixed(6));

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
      position.state = POSITION_STATE.CLOSED;
      return { shouldClose: true, reason: 'TRAILING_STOP', stopLoss: currentSL };
    }

    position.highWater = newHigh;
    position.stopLoss = newTrailSL;
    return { shouldClose: false, stopLoss: newTrailSL, state: POSITION_STATE.TRAILING, highWater: newHigh };
  }

  return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
}

async function processSignalDetected(message) {
  try {
    const signal = JSON.parse(message);
    const refined = await calculateRiskLevels(signal);
    await redis.publish('RISK_DECISION', JSON.stringify(refined));
    console.log(`[RISK] Risk refined -> ${refined.symbol} | ${refined.direction} | Entry:${refined.entry} | Target:${refined.target} | SL:${refined.stopLoss} | ATR:${refined.atr}`);
  } catch (err) {
    console.error('[RISK] Error:', err.message);
  }
}

let redisSubscriber;

async function connectToRedis() {
  // Fencing de reconexión: reintentar con backoff exponencial
  const MAX_RETRIES = 30;
  const BASE_DELAY = 1000;
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      redisSubscriber = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 5000),
        enableReadyCheck: true,
        connectTimeout: 15000
      });

      // Esperar a que el subscriber esté listo antes de suscribir
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Subscriber connection timeout')), 15000);
        redisSubscriber.on('ready', () => { clearTimeout(timeout); resolve(); });
        redisSubscriber.on('error', (err) => {
          if (err.message.includes('ECONNREFUSED')) {
            clearTimeout(timeout);
            reject(err);
          }
        });
        redisSubscriber.connect().catch(reject);
      });

      await redisSubscriber.subscribe('SIGNAL_DETECTED', 'PRICE_UPDATE', 'POSITION_OPEN');
      
      redisSubscriber.on('message', async (channel, message) => {
        if (channel === 'SIGNAL_DETECTED') {
          processSignalDetected(message);
        } else if (channel === 'PRICE_UPDATE') {
          await processPriceUpdate(message);
        } else if (channel === 'POSITION_OPEN') {
          await registerPosition(message);
        }
      });

      console.log('[RISK] Suscrito a SIGNAL_DETECTED, PRICE_UPDATE, POSITION_OPEN');
      return; // Conexión exitosa
    } catch (err) {
      redisSubscriber?.disconnect?.();
      const delay = Math.min(BASE_DELAY * Math.pow(2, attempt - 1), 30000);
      console.error(`[RISK] Intento ${attempt}/${MAX_RETRIES} de conexión fallida: ${err.message}. Reintentando en ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw new Error('[RISK] No se pudo conectar a Redis después de 30 intentos');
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
  } catch (e) {
    log(`Error registering posición: ${e.message}`);
  }
}

async function fetchATR(symbol) {
  try {
    const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
    return calculateATR(ohlcv, 14);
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

async function main() {
  // Fencing de reconexión para la conexión principal de Redis
  const MAX_RETRIES = 30;
  const BASE_DELAY = 1000;
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await redis.connect();
      console.log('[RISK] Redis principal conectado');
      break; // Conexión exitosa, salir del bucle
    } catch (err) {
      const delay = Math.min(BASE_DELAY * Math.pow(2, attempt - 1), 30000);
      console.error(`[RISK] Redis principal intento ${attempt}/${MAX_RETRIES}: ${err.message}. Reintentando en ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  await connectToRedis();

setInterval(async () => {
  if (redis.status === 'ready') {
    redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
      agent: 'riskManager',
      timestamp: Date.now(),
      status: 'Estrangulador V2.0 Activo'
    }));

    for (const [symbol, position] of positionStates) {
      if (position.state === POSITION_STATE.CLOSED) continue;
      try {
        const ticker = await exchange.fetchTicker(symbol);
        const currentPrice = ticker.last;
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

main().catch(err => {
  console.error('[RISK] Error fatal:', err);
  process.exit(1);
});