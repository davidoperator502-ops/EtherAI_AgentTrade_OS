import Redis from 'ioredis';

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
    await redis.set('learning:qtable', JSON.stringify({
      qTable: this.qTable,
      explorationRate: this.explorationRate
    }));
  }

  async load() {
    const saved = await redis.get('learning:qtable');
    if (saved) {
      const data = JSON.parse(saved);
      this.qTable = data.qTable || {};
      this.explorationRate = data.explorationRate || LEARNING_PARAMS.explorationRate;
      console.log('[LEARNING] 📂 Q-table cargada, exploration:', this.explorationRate.toFixed(3));
    }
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

async function learnFromTrade(trade) {
  const features = await extractFeatures(trade);
  const state = ql.stateKey(features);
  const reward = await calculateReward(trade);
  
  ql.update(state, 'hold', reward, state);
  
  await redis.lpush('learning:features', JSON.stringify({ features, reward, timestamp: Date.now() }));
  await redis.ltrim('learning:features', 0, LEARNING_PARAMS.rewardWindow - 1);
  
  console.log('[LEARNING] 📚 Aprendió de trade:', { state: state.substring(0, 50), reward: reward.toFixed(3) });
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
          if (data.strategy) {
            const reward = await calculateReward(data);
            await recordReward(data.strategy, reward);
          }
          break;
          
        case 'SIGNAL_PROCESSED':
          const rec = await getStrategyRecommendation(data);
          await redis.publish('STRATEGY_RECOMMENDATION', JSON.stringify(rec));
          break;
          
        case 'STRATEGY_REQUEST':
          const recommendation = await getStrategyRecommendation(data);
          await redis.publish('STRATEGY_RECOMMENDATION', JSON.stringify(recommendation));
          break;
      }
    } catch (e) {
      console.error('[LEARNING] Error procesando mensaje:', e.message);
    }
  });
}

async function heartbeat() {
  await ql.load();
  
  let tradeCount = 0;
  
  setInterval(async () => {
    try {
      tradeCount++;
      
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

async function main() {
  await redis.connect();
  await subscribe();
  await heartbeat();
  
  console.log('[LEARNING] 🤖 SelfLearningEngine iniciado');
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