import Redis from 'ioredis';
import { calculateAdaptiveFeeMultiplier, calculateFeeWeightsFromHistory } from '../utils/feeIntelligence.js';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const LEARNING_PARAMS = {
  learningRate: 0.1,
  discountFactor: 0.9,
  explorationRate: 0.1,
  minExploration: 0.01,
  explorationDecay: 0.995,
  rewardWindow: 20,
  updateInterval: 10
};

const ACTIONS = ['increase_position', 'decrease_position', 'switch_strategy', 'hold'];
const STATES = ['bull', 'bear', 'sideways', 'volatile', 'calm'];

const FEATURES = ['hotScore', 'regime', 'volume', 'spread', 'correlation', 'drawdown'];

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true,
  lazyConnect: true
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  lazyConnect: true
});

redis.on('error', (err) => console.error('[LEARNING] Redis error:', err.message));
redis.on('connect', () => console.log('[LEARNING] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT));

class QLearning {
  constructor() {
    this.qTable = {};
    this.explorationRate = LEARNING_PARAMS.explorationRate;
  }

  stateKey(features) {
    return FEATURES.map(f => features[f] || 0).join('_');
  }

  getQ(state, action) {
    const key = `${state}_${action}`;
    return this.qTable[key] || 0;
  }

  setQ(state, action, value) {
    const key = `${state}_${action}`;
    this.qTable[key] = value;
  }

  chooseAction(state, explore = true) {
    if (explore && Math.random() < this.explorationRate) {
      return ACTIONS[Math.floor(Math.random() * ACTIONS.length)];
    }

    let bestAction = 'hold';
    let bestQ = -Infinity;

    for (const action of ACTIONS) {
      const q = this.getQ(state, action);
      if (q > bestQ) {
        bestQ = q;
        bestAction = action;
      }
    }

    return bestAction;
  }

  update(state, action, reward, nextState) {
    const currentQ = this.getQ(state, action);
    const maxNextQ = Math.max(...ACTIONS.map(a => this.getQ(nextState, a)));

    const newQ = currentQ + LEARNING_PARAMS.learningRate * (
      reward + LEARNING_PARAMS.discountFactor * maxNextQ - currentQ
    );

    this.setQ(state, action, newQ);
    this.explorationRate = Math.max(
      LEARNING_PARAMS.minExploration,
      this.explorationRate * LEARNING_PARAMS.explorationDecay
    );
  }

  async save() {
    const data = JSON.stringify({
      qTable: this.qTable,
      explorationRate: this.explorationRate
    });
    await redis.set('learning:qtable', data);
    // [FASE Q] Sincronizar con selflearning:q_table hash para unified Q-Table
    const pipeline = redis.pipeline();
    for (const [key, value] of Object.entries(this.qTable)) {
      const [state, ...actionParts] = key.split('_');
      const action = actionParts.join('_');
      pipeline.hset('selflearning:q_table', `state:${state}:${action}`, value.toFixed(4));
    }
    pipeline.hset('selflearning:q_table', 'self:exploration_rate', this.explorationRate.toFixed(4));
    pipeline.hset('selflearning:q_table', 'self:updated_at', Date.now().toString());
    await pipeline.exec();
  }

  async load() {
    const saved = await redis.get('learning:qtable');
    if (saved) {
      const data = JSON.parse(saved);
      this.qTable = data.qTable || {};
      this.explorationRate = data.explorationRate || LEARNING_PARAMS.explorationRate;
      console.log('[LEARNING] 📂 Q-table cargada, exploration:', this.explorationRate.toFixed(3));
    }
    // [FASE Q] Cargar también desde selflearning:q_table para unificar
    try {
      const qTableRaw = await redis.hgetall('selflearning:q_table');
      if (qTableRaw) {
        let merged = 0;
        for (const [field, value] of Object.entries(qTableRaw)) {
          if (field.startsWith('state:')) {
            const parts = field.replace('state:', '').split('_');
            const state = parts[0];
            const action = parts.slice(1).join('_');
            const qVal = parseFloat(value) || 0;
            if (ACTIONS.includes(action) && STATES.includes(state)) {
              const key = `${state}_${action}`;
              if (!this.qTable[key] || Math.abs(qVal) > Math.abs(this.qTable[key])) {
                this.qTable[key] = qVal;
                merged++;
              }
            }
          }
        }
        if (merged > 0) console.log(`[FASE-Q] 🔗 Unificadas ${merged} entradas de selflearning:q_table`);
      }
    } catch (_) { /* non-blocking */ }
  }
}

const ql = new QLearning();

async function extractFeatures(trade) {
  return {
    hotScore: Math.min(100, Math.max(0, trade.hotScore || 50)) / 100,
    regime: trade.regime || 'sideways',
    volume: Math.min(1, Math.max(0, trade.volume || 0.5)),
    spread: Math.min(1, Math.max(0, trade.spread || 0.001)),
    correlation: Math.min(1, Math.max(0, trade.correlation || 0.5)),
    drawdown: Math.min(1, Math.max(0, trade.drawdown || 0))
  };
}

function discretize(features) {
  const disc = {};
  
  if (features.hotScore > 0.7) disc.hotScore = 'high';
  else if (features.hotScore > 0.4) disc.hotScore = 'medium';
  else disc.hotScore = 'low';

  disc.regime = features.regime || 'sideways';
  
  if (features.volume > 0.7) disc.volume = 'high';
  else if (features.volume > 0.4) disc.volume = 'medium';
  else disc.volume = 'low';

  if (features.spread > 0.005) disc.spread = 'wide';
  else disc.spread = 'tight';

  if (features.correlation > 0.7) disc.correlation = 'high';
  else disc.correlation = 'low';

  if (features.drawdown > 0.1) disc.drawdown = 'high';
  else if (features.drawdown > 0.05) disc.drawdown = 'medium';
  else disc.drawdown = 'low';

  return disc;
}

async function calculateReward(outcome) {
  const { pnl = 0, maxDrawdown = 0, duration = 0 } = outcome;
  
  const pnlScore = pnl > 0 ? Math.min(pnl * 10, 1) : Math.max(pnl * 10, -1);
  const drawdownPenalty = maxDrawdown > 0.1 ? -0.5 : maxDrawdown > 0.05 ? -0.2 : 0;
  const durationPenalty = duration > 300000 ? -0.1 : 0;
  
  return pnlScore + drawdownPenalty + durationPenalty;
}

// [LEY 5][v14.2] Map trade direction to Q-Learning action space
// BEFORE: always 'hold' → Q-Table was useless (all states same value)
// AFTER: actual trade outcome maps to the action that was taken
function mapTradeToAction(trade) {
  const reason = (trade.reason || '').toUpperCase();
  const direction = (trade.direction || '').toLowerCase();
  const pnl = parseFloat(trade.pnl) || 0;

  // If the trade was profitable, the action taken was correct
  if (pnl > 0) {
    if (direction === 'buy' || direction === 'long') return 'increase_position';
    if (direction === 'sell' || direction === 'short') return 'decrease_position';
  }
  // If the trade lost and was closed by timeout/oracle → wrong strategy
  if (reason.includes('TIMEOUT') || reason.includes('ORACLE_VETO') || reason.includes('CHOPPY')) {
    return 'switch_strategy';
  }
  // Default: the trade was a hold-type decision (SL/TP hit naturally)
  return 'hold';
}

async function learnFromTrade(trade) {
  // [v14.2.1] PHANTOM GUARD: Don't train on ghost trades
  const tradePnl = parseFloat(trade.pnl);
  if (isNaN(tradePnl)) {
    console.log(`[LEARNING] 👻 Phantom trade detected (pnl=null), skipping: ${trade.symbol || 'unknown'}`);
    return;
  }
  
  const features = await extractFeatures(trade);
  const state = ql.stateKey(features);
  const reward = await calculateReward(trade);
  
  // [v14.2 COGNITIVE FIX] Use actual trade action, not always 'hold'
  const action = mapTradeToAction(trade);
  ql.update(state, action, reward, state);
  
  await redis.lpush('learning:features', JSON.stringify({ features, reward, action, timestamp: Date.now() }));
  await redis.ltrim('learning:features', 0, LEARNING_PARAMS.rewardWindow - 1);
  
  console.log(`[LEARNING] 📚 Aprendió de trade: action=${action} reward=${reward.toFixed(3)} state=${state.substring(0, 50)}`);
}

// ═══════════════════════════════════════════════════════════════════
// 🧠 NEURAL LEDGER v10.0 — Auto-Weighting Engine
// After each trade closes, reads agent votes from Redis and adjusts
// system:neural:weights based on which agents were correct.
// BOUNDS: [0.05, 0.40] per agent, Σ always = 1.0
// ═══════════════════════════════════════════════════════════════════
const NEURAL_LEDGER = {
  LEARNING_RATE: 0.02,
  MIN_WEIGHT: 0.05,
  MAX_WEIGHT: 0.40,
  AGENTS: ['oracle', 'wfa', 'orderflow', 'sentiment', 'whale', 'analyst']
};

async function normalizeWeights() {
  const raw = await redis.hgetall('system:neural:weights');
  if (!raw || Object.keys(raw).length === 0) return;
  
  let sum = 0;
  const parsed = {};
  for (const agent of NEURAL_LEDGER.AGENTS) {
    parsed[agent] = parseFloat(raw[agent] || '0.10');
    sum += parsed[agent];
  }
  
  if (sum === 0) sum = 1;
  
  const pipeline = redis.pipeline();
  for (const agent of NEURAL_LEDGER.AGENTS) {
    const normalized = parsed[agent] / sum;
    const clamped = Math.max(NEURAL_LEDGER.MIN_WEIGHT, Math.min(NEURAL_LEDGER.MAX_WEIGHT, normalized));
    pipeline.hset('system:neural:weights', agent, clamped.toFixed(4));
  }
  await pipeline.exec();
}

async function updateNeuralWeights(tradeResult) {
  try {
    const { symbol, pnl, tradeId, direction } = tradeResult;
    const wasWin = (pnl || 0) > 0;
    
    // Read agent votes stored by RiskManager during signal processing
    // Try trade-specific key first, then symbol-based
    let votesRaw = null;
    if (tradeId) {
      votesRaw = await redis.get(`neural:votes:${tradeId}`);
    }
    // Fallback: find most recent vote for this symbol (SCAN instead of KEYS)
    if (!votesRaw) {
      let latestKey = null;
      let cursor = '0';
      do {
        const [nextCursor, scanKeys] = await redis.scan(cursor, 'MATCH', `neural:votes:${symbol}:*`, 'COUNT', 200);
        cursor = nextCursor;
        for (const k of scanKeys) {
          if (!latestKey || k > latestKey) latestKey = k;
        }
      } while (cursor !== '0');
      if (latestKey) {
        votesRaw = await redis.get(latestKey);
      }
    }
    
    if (!votesRaw) {
      console.log(`[NEURAL-LEDGER] ⚠️ No agent votes found for ${symbol} (tradeId: ${tradeId || 'N/A'}). Skipping weight update.`);
      return;
    }
    
    const votes = JSON.parse(votesRaw);
    const currentWeights = await redis.hgetall('system:neural:weights');
    
    if (!currentWeights || Object.keys(currentWeights).length === 0) {
      console.log('[NEURAL-LEDGER] ⚠️ No weights found in Redis. Run init-neural-weights.cjs first.');
      return;
    }
    
    const updates = {};
    
    const DECAY_FACTOR = 0.01; // lambda: penalización por inactividad o envejecimiento
    const BASE_POSITION_SIZE = parseFloat(process.env.POSITION_SIZE_USD);
    if (isNaN(BASE_POSITION_SIZE)) throw new Error('selfLearningEngine: Missing POSITION_SIZE_USD');
    const pnlPercentage = (Math.abs(parseFloat(pnl || 0)) / BASE_POSITION_SIZE) * 100; // Ej: 5.0 para 5%
    
    for (const agent of NEURAL_LEDGER.AGENTS) {
      const currentWeight = parseFloat(currentWeights[agent] || '0.10');
      const agentVote = votes[agent] || 'HOLD';
      
      // R: +1 si acertó, -1 si falló, 0 si no participó
      let R = 0;
      let correct = false;
      
      // Si el agente emitió un voto direccional
      if (agentVote !== 'HOLD') {
        correct = (agentVote === direction && wasWin) || (agentVote !== direction && !wasWin);
        R = correct ? 1.0 : -1.0;
      } else {
        // En voto HOLD (o inactivo), decae ligeramente pues no aportó dirección al trade 
        // WFA/Oracle pueden emitir HOLD si están en sidelines o fallaron reads
        R = 0; 
      }
      
      // 🧬 ECUACIÓN CUÁNTICA: Recompensa Asimétrica + Decay
      // W_{t+1} = W_t + (alpha * R * PnL) - (lambda * W_t)
      const reward = (NEURAL_LEDGER.LEARNING_RATE * R * pnlPercentage);
      const decay = (DECAY_FACTOR * currentWeight);
      const delta = reward - decay;
      
      const newWeight = Math.max(
        NEURAL_LEDGER.MIN_WEIGHT,
        Math.min(NEURAL_LEDGER.MAX_WEIGHT, currentWeight + delta)
      );
      
      updates[agent] = { old: currentWeight, new: newWeight, vote: agentVote, correct, R };
      await redis.hset('system:neural:weights', agent, newWeight.toFixed(4));
    }
    
    // Normalize to Σ = 1.0
    await normalizeWeights();
    
    // Update metadata
    const metaRaw = await redis.get('system:neural:meta');
    const meta = metaRaw ? JSON.parse(metaRaw) : { totalUpdates: 0 };
    meta.totalUpdates = (meta.totalUpdates || 0) + 1;
    meta.lastUpdate = Date.now();
    meta.lastSymbol = symbol;
    meta.lastPnl = pnl;
    await redis.set('system:neural:meta', JSON.stringify(meta));
    
    // Log
    const updatedWeights = await redis.hgetall('system:neural:weights');
    const weightStr = NEURAL_LEDGER.AGENTS.map(a => 
      `${a}:${parseFloat(updatedWeights[a]).toFixed(3)}${updates[a]?.correct ? '↑' : '↓'}`
    ).join(' | ');
    
    console.log(`[NEURAL-LEDGER] 🧠 Weights updated after ${symbol} (${wasWin ? '✅ WIN' : '❌ LOSS'} $${(pnl || 0).toFixed(2)})`);
    console.log(`[NEURAL-LEDGER] 📊 ${weightStr}`);
    console.log(`[NEURAL-LEDGER] 📈 Total updates: ${meta.totalUpdates}`);
    
  } catch (e) {
    console.error('[NEURAL-LEDGER] ❌ Error updating weights:', e.message);
  }
}

async function getStrategyRecommendation(features) {
  const state = ql.stateKey(discretize(features));
  const action = ql.chooseAction(state, Math.random() < ql.explorationRate);
  
  return { action, state: state.substring(0, 50), exploration: ql.explorationRate };
}

async function updateStrategyParams(strategies) {
  const results = {};
  
  for (const [name, params] of Object.entries(strategies || {})) {
    const rewards = await redis.lrange(`learning:rewards:${name}`, 0, LEARNING_PARAMS.updateInterval - 1);
    
    if (rewards.length >= LEARNING_PARAMS.updateInterval) {
      const rewardValues = rewards.map(r => JSON.parse(r));
      const avgReward = rewardValues.reduce((a, b) => a + b.reward, 0) / rewardValues.length;
      const improved = avgReward > 0;
      
      results[name] = {
        improved,
        avgReward: avgReward.toFixed(3),
        samples: rewardValues.length,
        newParams: improved ? {
          winRate: params.winRate * (improved ? 1.05 : 0.95),
          avgWin: params.avgWin * (improved ? 1.02 : 0.98)
        } : params
      };
    } else {
      results[name] = { improved: null, samples: rewards.length };
    }
  }
  
  return results;
}

async function recordReward(strategyName, reward) {
  await redis.lpush(`learning:rewards:${strategyName}`, JSON.stringify({ reward, timestamp: Date.now() }));
  await redis.ltrim(`learning:rewards:${strategyName}`, 0, LEARNING_PARAMS.rewardWindow - 1);
}

async function subscribe() {
  await redisSub.subscribe('TRADE_COMPLETE', 'SIGNAL_PROCESSED', 'STRATEGY_REQUEST');
  console.log('[LEARNING] ✅ Suscrito a TRADE_COMPLETE, SIGNAL_PROCESSED, STRATEGY_REQUEST');
  
  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case 'TRADE_COMPLETE':
          await learnFromTrade(data);
          // 🧠 NEURAL LEDGER v10.0: Auto-adjust agent weights based on trade outcome
          await updateNeuralWeights(data);
          if (data.strategy) {
            const reward = await calculateReward(data);
            await recordReward(data.strategy, reward);
          }
          break;
          
        case 'SIGNAL_PROCESSED':
          // [v14.2] Store recommendation in Redis key (readable by RiskManager)
          // BEFORE: published to 'STRATEGY_RECOMMENDATION' channel that nobody subscribed to
          const rec = await getStrategyRecommendation(data);
          await redis.set(`selflearning:strategy:${data.symbol || 'global'}`, JSON.stringify(rec), 'EX', 3600);
          break;
          
        case 'STRATEGY_REQUEST':
          const recommendation = await getStrategyRecommendation(data);
          await redis.set(`selflearning:strategy:${data.symbol || 'global'}`, JSON.stringify(recommendation), 'EX', 3600);
          break;
      }
    } catch (e) {
      console.error('[LEARNING] Error procesando mensaje:', e.message);
    }
  });
}

async function heartbeat() {
  await ql.load();
  
  // [v14.3 WATCHDOG-TAMER] Immediate heartbeat on boot!
  // Watchdog checks every 15s. If we wait 60s for the interval, we die at second 15.
  try {
    await redis.set('selflearning:heartbeat', String(Date.now()), 'EX', 120);
    console.log('[LEARNING] 💓 Initial heartbeat sent to Watchdog');
  } catch(e) { console.error('Initial heartbeat error:', e.message); }

  let tradeCount = 0;
  
  setInterval(async () => {
    try {
      tradeCount++;
      
      // [v14.3 WATCHDOG-TAMER] Write heartbeat to Redis so doctrine-enforcer doesn't kill us
      // The Watchdog checks selflearning:heartbeat every 15s with STALE_HEARTBEAT_SEC=120s
      // Without this, it detects "stale heartbeat" and executes pm2 restart every 15s
      await redis.set('selflearning:heartbeat', String(Date.now()), 'EX', 120);
      
      if (tradeCount >= LEARNING_PARAMS.updateInterval) {
        await ql.save();
        console.log('[LEARNING] 📊 Q-table guardada, exploración:', ql.explorationRate.toFixed(3));
        tradeCount = 0;
      }
    } catch (e) {
      console.log('[LEARNING] ⚠️ Heartbeat error:', e.message);
    }
  }, 60000);
}

// ═══════════════════════════════════════════════════════════════════════════
// 🧬 FEE INTELLIGENCE EVOLUTION v11.4.0
// Runs every 24h. Reads trade history, calculates:
//   1. Adaptive fee threshold (selflearning:fee_threshold)
//   2. Per-symbol maker/taker preference (selflearning:fee_weights)
// [LEY 5] Uses env vars for fee rates, never hardcoded
// [LEY 6] READ-ONLY from trade history, WRITES to selflearning:* keys only
// ═══════════════════════════════════════════════════════════════════════════
const FEE_EVOLUTION_INTERVAL_MS = parseInt(process.env.FEE_EVOLUTION_INTERVAL_MS) || 86400000; // 24h

async function feeEvolutionLoop() {
  setInterval(async () => {
    try {
      const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
      const historyKey = `audit:trade_history:${MODE_PREFIX}`;

      console.log('[FEE-EVOLUTION] 🧬 Starting fee evolution cycle...');

      const history = await redis.lrange(historyKey, 0, 500);
      if (!history || history.length === 0) {
        console.log('[FEE-EVOLUTION] ⚠️ No trade history found. Skipping.');
        return;
      }

      const trades = history.map(h => {
        try { return JSON.parse(h); } catch (_) { return null; }
      }).filter(Boolean);

      // 1. Calculate adaptive fee multiplier (threshold for FEE_TRAP rejection)
      const newFeeThreshold = calculateAdaptiveFeeMultiplier(trades);
      await redis.set('selflearning:fee_threshold', newFeeThreshold.toFixed(2));

      // 2. Calculate per-symbol maker preference weights
      const newWeights = calculateFeeWeightsFromHistory(trades);
      if (Object.keys(newWeights).length > 0) {
        await redis.set('selflearning:fee_weights', JSON.stringify(newWeights));
      }

      // 3. Log evolution metrics
      const feeTrapCount = await redis.get('metrics:fee_trap_rejected_intel') || '0';
      const feeIntelVetoCount = await redis.get('metrics:fee_intel_veto_count') || '0';

      console.log(`[FEE-EVOLUTION] 🧬 Cycle complete | Fee threshold: ${newFeeThreshold.toFixed(2)}x | Symbols with preference: ${Object.keys(newWeights).length} | Fee traps rejected: ${feeTrapCount} | Fee intel vetos: ${feeIntelVetoCount}`);

      // 4. Publish evolution event for telemetry
      try {
        const redisPubEvolution = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });
        await redisPubEvolution.connect();
        await redisPubEvolution.publish('FEE_EVOLUTION', JSON.stringify({
          feeThreshold: newFeeThreshold,
          symbolWeights: newWeights,
          tradesAnalyzed: trades.length,
          feeTrapCount: parseInt(feeTrapCount) || 0,
          feeIntelVetoCount: parseInt(feeIntelVetoCount) || 0,
          timestamp: Date.now()
        }));
        await redisPubEvolution.quit();
      } catch (pubErr) {
        console.log('[FEE-EVOLUTION] ⚠️ Could not publish evolution event:', pubErr.message);
      }

    } catch (e) {
      console.error('[FEE-EVOLUTION] ❌ Error in fee evolution cycle:', e.message);
    }
  }, FEE_EVOLUTION_INTERVAL_MS);
}

// ═══════════════════════════════════════════════════════════════════
// [v14.2 COGNITIVE EVOLUTION] Auto-calibrate CONFIDENCE_THRESHOLD by Win-Rate
// Runs every 6h: reads journal:live:resolved_trades, calculates win-rate,
// and writes selflearning:confidence_threshold to Redis.
// RiskManagers read this key instead of static process.env.
// ═══════════════════════════════════════════════════════════════════
const CONFIDENCE_EVOLUTION_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MIN_TRADES_FOR_CALIBRATION = 10; // Need at least 10 trades to be statistically meaningful
const CONFIDENCE_FLOOR = 30; // Never go below 30%
const CONFIDENCE_CEILING = 80; // Never go above 80%

async function evolveConfidenceThreshold() {
  try {
    const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
    // Read last 100 resolved trades from journal
    const trades = await redis.lrange(`journal:${MODE_PREFIX}:resolved_trades`, 0, 99);
    if (!trades || trades.length < MIN_TRADES_FOR_CALIBRATION) {
      console.log(`[LEARNING] 🧬 [CONFIDENCE-EVOLVE] Not enough trades for calibration (${trades?.length || 0}/${MIN_TRADES_FOR_CALIBRATION}). Skipping.`);
      return;
    }

    let wins = 0;
    let losses = 0;
    let totalPnl = 0;
    const recentTrades = [];

    for (const raw of trades) {
      try {
        const t = JSON.parse(raw);
        const pnl = parseFloat(t.pnl);
        
        // [v14.2.1] PHANTOM FILTER: Skip ghost trades that contaminate Win-Rate
        // ATR_SHIELD_HIT with null/NaN PnL and 0-duration = never-executed phantom
        if (isNaN(pnl)) continue; // null/undefined PnL → phantom, skip
        const duration = parseInt(t.durationMinutes) || 0;
        const reason = (t.exitReason || t.closeReason || '').toUpperCase();
        if (reason === 'ATR_SHIELD_HIT' && pnl === 0 && duration === 0) continue; // ATR ghost
        
        totalPnl += pnl;
        if (pnl > 0) wins++;
        else losses++;
        recentTrades.push(t);
      } catch (_) {}
    }

    const totalTrades = wins + losses;
    if (totalTrades < MIN_TRADES_FOR_CALIBRATION) return;

    const winRate = wins / totalTrades;

    // Adaptive threshold formula:
    // - High win-rate (>70%) → lower threshold (allow more trades, system is calibrated)
    // - Low win-rate (<40%) → higher threshold (be more selective)
    // - Neutral win-rate → base threshold from env
    const envBase = parseInt(process.env.CONFIDENCE_THRESHOLD) || 68;
    let adaptiveThreshold;

    if (winRate >= 0.70) {
      // System is performing well → relax threshold to capture more opportunities
      adaptiveThreshold = Math.max(envBase - 15, CONFIDENCE_FLOOR);
    } else if (winRate >= 0.55) {
      // System is OK → slight relaxation
      adaptiveThreshold = Math.max(envBase - 5, CONFIDENCE_FLOOR);
    } else if (winRate >= 0.40) {
      // System is neutral → use base
      adaptiveThreshold = envBase;
    } else {
      // System is underperforming → tighten threshold
      adaptiveThreshold = Math.min(envBase + 10, CONFIDENCE_CEILING);
    }

    // Clamp to bounds
    adaptiveThreshold = Math.max(CONFIDENCE_FLOOR, Math.min(CONFIDENCE_CEILING, adaptiveThreshold));

    // [FASE Q] Leer ghost Q-Table metrics para ajuste fino adicional
    try {
      const ghostQFill = parseInt(await redis.get('metrics:ghost_q_fill').catch(() => '0')) || 0;
      const ghostQAbort = parseInt(await redis.get('metrics:ghost_q_abort').catch(() => '0')) || 0;
      const ghostTotal = ghostQFill + ghostQAbort;
      if (ghostTotal >= 5) {
        const ghostFillRate = ghostQFill / ghostTotal;
        if (ghostFillRate > 0.6) {
          adaptiveThreshold = Math.max(adaptiveThreshold - 3, CONFIDENCE_FLOOR);
          console.log(`[FASE-Q] 📚 Ghost fill rate ${(ghostFillRate * 100).toFixed(0)}% → threshold -3`);
        } else if (ghostFillRate < 0.2) {
          adaptiveThreshold = Math.min(adaptiveThreshold + 5, CONFIDENCE_CEILING);
          console.log(`[FASE-Q] 📚 Ghost fill rate ${(ghostFillRate * 100).toFixed(0)}% → threshold +5`);
        }
      }
    } catch (_) {}

    // Write to Redis — RiskManagers will read this
    await redis.set('selflearning:confidence_threshold', adaptiveThreshold.toString());
    await redis.set('selflearning:win_rate', (winRate * 100).toFixed(1));
    await redis.set('selflearning:calibration_trades', totalTrades.toString());
    await redis.set('selflearning:total_pnl', totalPnl.toFixed(2));
    await redis.set('selflearning:last_calibration', Date.now().toString());

    console.log(`[LEARNING] 🧬 [CONFIDENCE-EVOLVE] WinRate: ${(winRate * 100).toFixed(1)}% | Trades: ${totalTrades} | Threshold: ${envBase} → ${adaptiveThreshold} | PnL: $${totalPnl.toFixed(2)}`);
  } catch (e) {
    console.error(`[LEARNING] ⚠️ [CONFIDENCE-EVOLVE] Error: ${e.message}`);
  }
}

function startConfidenceEvolution() {
  // Run immediately on startup, then every 6h
  // [v14.2.1] Defensive wrapper — setTimeout swallows async errors silently
  const safeEvolve = async () => {
    try {
      console.log('[LEARNING] 🧬 [CONFIDENCE-EVOLVE] Calibration cycle starting...');
      await evolveConfidenceThreshold();
    } catch (e) {
      console.error(`[LEARNING] ⚠️ [CONFIDENCE-EVOLVE] Unhandled error in calibration: ${e.message}`);
    }
  };
  setTimeout(safeEvolve, 30000); // 30s after boot
  setInterval(safeEvolve, CONFIDENCE_EVOLUTION_INTERVAL_MS);
  console.log(`[LEARNING] 🧬 Confidence Evolution activa (cada ${CONFIDENCE_EVOLUTION_INTERVAL_MS / 3600000}h)`);
}

async function main() {
  await redis.connect();
  await subscribe();
  await heartbeat();
  await feeEvolutionLoop(); // [LEY 5][LEY 6] v11.4.0 Fee Intelligence Evolution
  startConfidenceEvolution(); // [v14.2] Win-Rate auto-calibration
  
  console.log('[LEARNING] 🤖 SelfLearningEngine iniciado (v14.2 + Cognitive Evolution)');
}

process.on('SIGINT', async () => {
  console.log('[LEARNING] 🛑 Cerrando...');
  await ql.save();
  console.log('[LEARNING] 📊 Q-table guardada');
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(console.error);

export { QLearning, learnFromTrade, getStrategyRecommendation };