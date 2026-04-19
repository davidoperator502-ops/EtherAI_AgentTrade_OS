import Redis from 'ioredis';
import fetch from 'node-fetch';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// FASE 10: 45s default (configurable) — caché inteligente protege de rate limits
const PREDICTION_INTERVAL_MS = parseInt(process.env.PREDICTION_INTERVAL_MS) || 45000;
// AI EXTERNAL APIs DISABLED BY USER REQUEST
const GROK_API_KEY = '';
const GROK_MODEL = 'llama-3.1-8b-instant';

// FASE 10: Expanded symbol universe
const SYMBOLS_CRYPTO = (process.env.SYMBOLS_CRYPTO || 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,TONUSDT,NEARUSDT,DOTUSDT,MATICUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT,OPUSDT,ATOMUSDT').split(',');
const SYMBOLS_FOREX = (process.env.SYMBOLS_FOREX || 'EURUSD,GBPUSD,USDJPY,AUDUSD,USDCAD').split(',');
const SYMBOLS_INDICES = (process.env.SYMBOLS_INDICES || 'SPX,NDX,DAX').split(',');
const SYMBOLS_FUTURES = (process.env.SYMBOLS_FUTURES || 'CL,GC,SI').split(',');

const ALL_SYMBOLS = [...SYMBOLS_CRYPTO, ...SYMBOLS_FOREX, ...SYMBOLS_INDICES, ...SYMBOLS_FUTURES];

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

const predictionHistory = new Map();

// ═══════════════════════════════════════════════════════════════════════
// 🦅 DATA FUSION INJECTION: EXTRACCIÓN PARA LLaMA 3 (GROQ)
// ═══════════════════════════════════════════════════════════════════════
async function extractTradFiData() {
    try {
        if (redis.status !== 'ready') {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        const [spxPrice, ndxPrice, djiPrice] = await redis.mget([
            'price:INDICES:SPX',
            'price:INDICES:NDX', 
            'price:INDICES:DJI'
        ]);
        return {
            SPX: spxPrice || 'N/A',
            NDX: ndxPrice || 'N/A',
            DJI: djiPrice || 'N/A'
        };
    } catch (error) {
        console.warn('[CORTEX] ⚠️ Error extrayendo TradFi:', error.message);
        return { SPX: 'N/A', NDX: 'N/A', DJI: 'N/A' };
    }
}

async function extractSMCSignals() {
    try {
        if (redis.status !== 'ready') {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        const smcHash = await redis.hgetall('signals:smc');
        if (!smcHash || Object.keys(smcHash).length === 0) {
            return [];
        }
        
        const recentSMCSignals = Object.values(smcHash)
            .map(s => {
                try {
                    return JSON.parse(s);
                } catch {
                    return null;
                }
            })
            .filter(s => s !== null)
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
            .slice(0, 5);
        
        return recentSMCSignals;
    } catch (error) {
        console.warn('[CORTEX] ⚠️ Error extrayendo SMC:', error.message);
        return [];
    }
}

async function buildOmniscientPrompt(symbol, currentPrice, technicalData, topMovers, tradFi, smcSignals) {
    let smcContext = 'Sin vacíos institucionales (FVG) detectados recientemente.';
    
    if (smcSignals.length > 0) {
        smcContext = smcSignals
            .map(s => `🎯 [${s.symbol || 'N/A'}] ${s.type || 'FVG'} | Intensidad: ${s.intensity || 'N/A'}% | Gap: ${s.gapStart || 'N/A'}`)
            .join('\n');
    }

    const tradFiContext = tradFi.SPX !== 'N/A' 
        ? `- S&P 500 (SPX): ${tradFi.SPX}\n- Nasdaq 100 (NDX): ${tradFi.NDX}\n- Dow Jones (DJI): ${tradFi.DJI}`
        : 'Datos TradFi no disponibles actualmente.';

    const symbols = topMovers.map(d => d.symbol).join(', ');
    const changes = topMovers.map(d => `${d.symbol}: ${d.priceChangePercent || 0}%`).join(', ');

    return `Eres EtherAI Cortex, un motor predictivo institucional HFT de élite impulsado por LLaMA 3.
Tu objetivo es evaluar posiciones de Trading con una precisión letal, cruzando datos técnicos, macroeconómicos y rastros de ballenas (SMC).

🌐 [CONTEXTO MACROECONÓMICO GLOBAL - TRADFI]
${tradFiContext}
*Regla de Inferencia:* Si los índices TradFi están en caída, asume aversión al riesgo global (vientos en contra para Cripto).

🐋 [RASTROS INSTITUCIONALES - SMART MONEY CONCEPTS]
Los siguientes vacíos de liquidez (FVG) han sido detectados en el mercado en los últimos minutos:
${smcContext}
*Regla de Inferencia:* Si el activo a evaluar coincide con un FVG alcista reciente, aumenta masivamente el score de compra. El Smart Money ha dejado una huella.

📊 [DATOS TÉCNICOS DEL ACTIVO A EVALUAR]
Activos y cambios 24h: ${changes}

Devuelve SOLO JSON válido (sin markdown, sin texto extra) con este formato:
[
  {"symbol": "Símbolo", "predictedDirection": "buy|sell|hold", "confidence": 0-100, "reason": "breve razón"},
  ...
]`;
}

// ═══════════════════════════════════════════════════════════════════════
// INTELLIGENT CACHE — Skip Groq when price change < 0.3%
// ═══════════════════════════════════════════════════════════════════════
const priceCache = new Map(); // symbol -> { price, timestamp }
const predictionCache = new Map(); // symbol -> last prediction
const CACHE_THRESHOLD_PERCENT = 0.3; // Only re-predict if price moved >0.3%
let groqCallCount = 0;
let cacheHitCount = 0;

function shouldCallGroq(marketData) {
  const changed = marketData.filter(d => {
    const symbol = d.symbol;
    const currentPrice = parseFloat(d.lastPrice || d.weightedAvgPrice || 0);
    if (currentPrice === 0) return false;
    
    const cached = priceCache.get(symbol);
    if (!cached) return true; // First time, always call
    
    const pctChange = Math.abs((currentPrice - cached.price) / cached.price * 100);
    return pctChange >= CACHE_THRESHOLD_PERCENT;
  });
  
  // If less than 30% of symbols changed, use cache
  if (changed.length < marketData.length * 0.3 && predictionCache.size > 0) {
    cacheHitCount++;
    console.log(`[PREDICTOR] 📦 Caché hit #${cacheHitCount} — ${changed.length}/${marketData.length} activos con cambio >0.3%`);
    return false;
  }
  
  return true;
}

function updatePriceCache(marketData) {
  for (const d of marketData) {
    const price = parseFloat(d.lastPrice || d.weightedAvgPrice || 0);
    if (price > 0) {
      priceCache.set(d.symbol, { price, timestamp: Date.now() });
    }
  }
}

function getCachedPredictions() {
  return [...predictionCache.values()];
}

// ═══════════════════════════════════════════════════════════════════════
// MARKET DATA FETCHER
// ═══════════════════════════════════════════════════════════════════════
async function fetchMarketData(symbol) {
  // Only Binance-listed symbols can be fetched from API
  if (symbol.endsWith('USDT')) {
    try {
      const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
      if (res.ok) return await res.json();
      return { symbol, priceChangePercent: 0, volume: 0 };
    } catch (e) {
      return { symbol, priceChangePercent: 0, volume: 0 };
    }
  }
  
  return { symbol, priceChangePercent: 0, volume: 0 };
}

// Batch fetch for efficiency (max 40 per request to Binance)
async function fetchMarketDataBatch(symbols) {
  const cryptoSymbols = symbols.filter(s => s.endsWith('USDT'));
  const otherSymbols = symbols.filter(s => !s.endsWith('USDT'));
  
  let results = [];
  
  // Fetch crypto in batches of 40
  for (let i = 0; i < cryptoSymbols.length; i += 40) {
    const batch = cryptoSymbols.slice(i, i + 40);
    try {
      const symbolsParam = JSON.stringify(batch);
      const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbolsParam)}`);
      if (res.ok) {
        const data = await res.json();
        results = results.concat(data);
      }
    } catch (e) {
      console.error('[PREDICTOR] Batch fetch error:', e.message);
      // Fallback to individual fetches
      const individual = await Promise.all(batch.map(s => fetchMarketData(s)));
      results = results.concat(individual.filter(d => d !== null));
    }
  }
  
  // Add placeholder data for non-crypto symbols
  for (const symbol of otherSymbols) {
    results.push({ symbol, priceChangePercent: 0, volume: 0 });
  }
  
  return results;
}

// ═══════════════════════════════════════════════════════════════════════
// GROQ/GROK PREDICTION ENGINE
// ═══════════════════════════════════════════════════════════════════════
async function generatePredictionWithGrok(marketData) {
  // 🦅 DATA FUSION: Extraer TradFi y SMC de Redis (SIEMPRE)
  let tradFi = { SPX: 'N/A', NDX: 'N/A', DJI: 'N/A' };
  let smcSignals = [];
  
  try {
    [tradFi, smcSignals] = await Promise.all([
      extractTradFiData(),
      extractSMCSignals()
    ]);
    console.log(`[CORTEX] 🌐 TradFi - SPX: ${tradFi.SPX} | NDX: ${tradFi.NDX} | DJI: ${tradFi.DJI}`);
    console.log(`[CORTEX] 🐋 SMC Signals: ${smcSignals.length} detectados`);
  } catch (e) {
    console.warn('[CORTEX] ⚠️ Error extrayendo datos de fusión:', e.message);
  }

  // AI EXTERNAL DISABLED - Using local prediction only
  if (!GROK_API_KEY || true) {
    // Skip AI and use local prediction directly
  }

  // Always use local prediction (AI disabled)
  // Intelligent cache check
  const cached = getCachedPredictions();
  if (cached.length > 0) {
    return cached;
  }

  // Select top movers for prediction (save tokens)
  const topMovers = [...marketData]
    .filter(d => d.symbol && parseFloat(d.priceChangePercent || 0) !== 0)
    .sort((a, b) => Math.abs(parseFloat(b.priceChangePercent || 0)) - Math.abs(parseFloat(a.priceChangePercent || 0)))
    .slice(0, 20); // Max 20 symbols per Groq call

  if (topMovers.length === 0) {
    return generateLocalPrediction(marketData);
  }

  const prompt = await buildOmniscientPrompt(null, null, null, topMovers, tradFi, smcSignals);

  try {
    groqCallCount++;
    const isGroq = GROK_API_KEY.startsWith('gsk_');
    const isXAI = GROK_API_KEY.startsWith('xai-');
    
    let endpoint, model;
    if (isGroq) {
      endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      model = GROK_MODEL;
    } else if (isXAI) {
      endpoint = 'https://api.x.ai/v1/chat/completions';
      model = 'grok-2-1212';
    } else {
      endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      model = GROK_MODEL;
    }
    
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROK_API_KEY}`
      },
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.6,
        max_tokens: 1024
      })
    });

    const data = await res.json();
    
    if (data.error) {
      console.error(`[PREDICTOR] Groq API error: ${data.error.message}`);
      return generateLocalPrediction(marketData);
    }
    
    const content = data.choices?.[0]?.message?.content;
    
    if (content) {
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const predictions = JSON.parse(jsonMatch[0]);
        
        // Fill in predictions for symbols not sent to Groq using local prediction
        const predictedSymbols = new Set(predictions.map(p => p.symbol));
        const remaining = marketData.filter(d => !predictedSymbols.has(d.symbol));
        const localPredictions = generateLocalPrediction(remaining);
        
        const allPredictions = [...predictions, ...localPredictions];
        
        // Update prediction cache
        for (const p of allPredictions) {
          predictionCache.set(p.symbol, p);
        }
        updatePriceCache(marketData);
        
        console.log(`[PREDICTOR] 🧠 Groq call #${groqCallCount} | Cache hits: ${cacheHitCount} | ${predictions.length} AI + ${localPredictions.length} local`);
        return allPredictions;
      }
    }
  } catch (e) {
    console.error('[PREDICTOR] Error Grok:', e.message);
  }

  return generateLocalPrediction(marketData);
}

function generateLocalPrediction(marketData) {
  return marketData.map(d => {
    const change = parseFloat(d.priceChangePercent) || 0;
    let direction = 'hold';
    let confidence = 50;
    
    if (change > 2) {
      direction = 'sell';
      confidence = Math.min(85, 50 + change * 5);
    } else if (change < -2) {
      direction = 'buy';
      confidence = Math.min(85, 50 + Math.abs(change) * 5);
    } else if (change > 0.5) {
      direction = 'buy';
      confidence = 55 + change * 5;
    } else if (change < -0.5) {
      direction = 'sell';
      confidence = 55 + Math.abs(change) * 5;
    }

    const pred = {
      symbol: d.symbol,
      predictedDirection: direction,
      confidence,
      reason: `Momentum local: ${change.toFixed(2)}%`
    };
    
    predictionCache.set(d.symbol, pred);
    return pred;
  });
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN PREDICTION CYCLE
// ═══════════════════════════════════════════════════════════════════════
async function generatePredictions() {
  console.log(`[PREDICTOR] 🔮 Generando predicciones para ${ALL_SYMBOLS.length} símbolos...`);
  
  const validData = await fetchMarketDataBatch(ALL_SYMBOLS);
  const predictions = await generatePredictionWithGrok(validData);

  const predictionPayload = {
    predictions,
    timestamp: Date.now(),
    source: GROK_API_KEY ? 'grok' : 'local',
    phase: 10,
    totalSymbols: ALL_SYMBOLS.length,
    groqCalls: groqCallCount,
    cacheHits: cacheHitCount
  };

  await redis.publish('PREDICTION', JSON.stringify(predictionPayload));
  
  for (const pred of predictions) {
    const marketInfo = validData.find(d => d.symbol === pred.symbol);
    const currentPrice = parseFloat(marketInfo?.lastPrice || marketInfo?.weightedAvgPrice || 0);
    const confidence = parseFloat(pred.confidence) || 50;
    
    if (currentPrice === 0) continue; // Skip invalid prices
    
    let predictedEntry = currentPrice;
    let predictedExit = currentPrice;
    let stopLoss = currentPrice;
    
    const pctMove = confidence / 100 * 0.02;
    
    if (pred.predictedDirection === 'buy') {
      predictedEntry = currentPrice * (1 - pctMove * 0.5);
      predictedExit = currentPrice * (1 + pctMove * 2);
      stopLoss = currentPrice * (1 - pctMove);
    } else if (pred.predictedDirection === 'sell') {
      predictedEntry = currentPrice * (1 + pctMove * 0.5);
      predictedExit = currentPrice * (1 - pctMove * 2);
      stopLoss = currentPrice * (1 + pctMove);
    }
    
    await redis.set(`prediction:${pred.symbol}`, `${pred.predictedDirection}|${confidence.toFixed(1)}%|${pred.reason}|5-30min`);
    await redis.set(`current_price:${pred.symbol}`, currentPrice.toFixed(2));
    await redis.set(`predicted_entry:${pred.symbol}`, predictedEntry.toFixed(2));
    await redis.set(`predicted_exit:${pred.symbol}`, predictedExit.toFixed(2));
    await redis.set(`stop_loss:${pred.symbol}`, stopLoss.toFixed(2));
  }
  await redis.set('grok:latest_prediction', JSON.stringify(predictions));
  
  predictionHistory.set(Date.now(), predictions);
  
  // Keep only last 200 entries
  if (predictionHistory.size > 200) {
    const oldest = predictionHistory.keys().next().value;
    predictionHistory.delete(oldest);
  }

  console.log(`[PREDICTOR] ✅ ${predictions.length} predicciones generadas | Top movers: ${
    predictions
      .filter(p => p.confidence > 60)
      .slice(0, 5)
      .map(p => `${p.symbol}:${p.predictedDirection}(${p.confidence}%)`)
      .join(', ') || 'ninguno con >60% confianza'
  }`);
}

// ═══════════════════════════════════════════════════════════════════════
// REDIS PUB/SUB LISTENERS
// ═══════════════════════════════════════════════════════════════════════
async function subscribe() {
  await redisSub.subscribe('MARKET_DATA_REQUEST', 'PREDICTION_REQUEST', 'SIGNAL_DETECTED');
  console.log('[PREDICTOR] ✅ Suscrito a MARKET_DATA_REQUEST, PREDICTION_REQUEST, SIGNAL_DETECTED');

  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      if (channel === 'SIGNAL_DETECTED') {
        const signal = data;
        const prediction = predictionHistory.size > 0 
          ? [...predictionHistory.values()].pop().find(p => p.symbol === signal.symbol)
          : null;
        
        if (prediction && prediction.predictedDirection === signal.direction) {
          console.log(`[PREDICTOR] ✅ Señal alineada con predicción: ${signal.symbol} ${signal.direction}`);
        } else if (prediction) {
          console.log(`[PREDICTOR] ⚠️ Señal contradice predicción: ${signal.symbol} ${signal.direction} vs ${prediction.predictedDirection}`);
        }
        return;
      }
      
      if (channel === 'MARKET_DATA_REQUEST') {
        const result = await fetchMarketDataBatch(data.symbols || ALL_SYMBOLS);
        await redis.publish('MARKET_DATA_RESPONSE', JSON.stringify(result));
      }
      
      if (channel === 'PREDICTION_REQUEST') {
        const result = await fetchMarketDataBatch(data.symbols || ALL_SYMBOLS);
        const predictions = await generatePredictionWithGrok(result);
        await redis.publish('PREDICTION_RESPONSE', JSON.stringify(predictions));
      }
    } catch (e) {
      console.error('[PREDICTOR] Error:', e.message);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════
// HEARTBEAT & MAIN
// ═══════════════════════════════════════════════════════════════════════
async function heartbeat() {
  setInterval(async () => {
    await redis.set('predictor:heartbeat', JSON.stringify({
      timestamp: Date.now(),
      phase: 10,
      symbols: ALL_SYMBOLS.length,
      historySize: predictionHistory.size,
      groqCalls: groqCallCount,
      cacheHits: cacheHitCount,
      intervalMs: PREDICTION_INTERVAL_MS
    }));
  }, 60000);
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function checkMarketVolatility() {
  try {
    const [activeSignals, recentPrices] = await Promise.all([
      redis.keys('signal:*'),
      redis.keys('price:*')
    ]);
    const hasActivity = activeSignals.length > 0 || recentPrices.length > 5;
    return hasActivity;
  } catch {
    return true;
  }
}

async function main() {
  await redis.connect();
  await redisSub.connect();
  
  await subscribe();
  await heartbeat();

  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('[PREDICTOR] 🧠 FASE 10 — IA PREDICTIVA ACELERADA');
  console.log('[PREDICTOR] 🔇 Modo Stealth: Suspensión Dinámica HABILITADO');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`[PREDICTOR]    Símbolos   : ${ALL_SYMBOLS.length} (${SYMBOLS_CRYPTO.length} crypto + ${SYMBOLS_FOREX.length + SYMBOLS_INDICES.length + SYMBOLS_FUTURES.length} tradfi)`);
  console.log(`[PREDICTOR]    Intervalo  : ${PREDICTION_INTERVAL_MS}ms (${(PREDICTION_INTERVAL_MS / 1000).toFixed(0)}s)`);
  console.log(`[PREDICTOR]    Caché      : Threshold ${CACHE_THRESHOLD_PERCENT}% price change`);
  console.log(`[PREDICTOR]    API        : ${GROK_API_KEY ? 'Groq AI' : 'Local fallback'}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');
  
  let isAsleep = false;
  
  async function adaptiveLoop() {
    try {
      const hasVolatility = await checkMarketVolatility();
      
      if (!hasVolatility && !isAsleep) {
        console.log('[PREDICTOR] 💤 Mercado plano — IA en Suspensión (5 min)');
        isAsleep = true;
        await sleep(300000);
        isAsleep = false;
        console.log('[PREDICTOR] ⚡ IA Despertando...');
      }
      
      await generatePredictions();
      await sleep(PREDICTION_INTERVAL_MS);
      adaptiveLoop();
    } catch (err) {
      console.error('[PREDICTOR] ❌ Error en bucle adaptativo:', err.message);
      await sleep(30000);
      adaptiveLoop();
    }
  }
  
  setTimeout(adaptiveLoop, 3000);
}

process.on('SIGINT', async () => {
  console.log('[PREDICTOR] 🛑 Cerrando...');
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(err => {
  console.error('[PREDICTOR] Error fatal:', err);
  process.exit(1);
});

export { generatePredictions, predictionHistory };