import express from 'express';
import cors from 'cors';
import Redis from 'ioredis';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const app = express();
const PORT = process.env.TELEMETRY_PORT || 3099;

app.use(cors());
app.use(express.json());

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
});
const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();

async function getPM2List() {
  try {
    const { stdout } = await execAsync('pm2 jlist', { timeout: 8000 });
    const processes = JSON.parse(stdout);
    return processes
      .filter(p => p.name && p.name.startsWith('EtherAI'))
      .map(p => ({
        name: p.name,
        pid: p.pid,
        status: p.pm2_env?.status || 'unknown',
        restarts: p.pm2_env?.restart_time ?? 0,
        uptime: p.pm2_env?.pm_uptime ? Date.now() - p.pm2_env.pm_uptime : 0,
        memory: p.monit?.memory || 0,
        cpu: p.monit?.cpu || 0,
        execMode: p.pm2_env?.exec_mode || 'fork',
      }));
  } catch {
    return [];
  }
}

async function getRedisState() {
  const pipeline = redis.pipeline();

  const liveTrades = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`).catch(() => []);

  const liveOrders = [];
  for (const stub of liveTrades) {
    try {
      const trade = JSON.parse(stub);
      const orderKey = `executor:${MODE_PREFIX}:order:${trade.tradeId}`;
      const orderData = await redis.get(orderKey).catch(() => null);
      const priceData = await redis.get(`current_price:${trade.symbol}`).catch(() => null);
      const tpData = await redis.get(`signal_target:${trade.symbol}`).catch(() => null);
      const slData = await redis.get(`signal_sl:${trade.symbol}`).catch(() => null);
      const atrData = await redis.get(`atr:${trade.symbol}`).catch(() => null);
      const parsedOrder = orderData ? JSON.parse(orderData) : null;
      liveOrders.push({
        ...trade,
        order: parsedOrder,
        exchange: parsedOrder?.exchange || 'hyperliquid',
        currentPrice: priceData ? parseFloat(priceData) : null,
        takeProfit: tpData ? parseFloat(tpData) : null,
        stopLoss: slData ? parseFloat(slData) : null,
        atr: atrData ? parseFloat(atrData) : null,
      });
    } catch { /* skip malformed */ }
  }



  const oracleKeys = await redis.keys('oracle:features:*').catch(() => []);
  const radar = [];
  for (const key of oracleKeys.slice(0, 20)) {
    try {
      const data = await redis.get(key);
      if (!data) continue;
      const parsed = JSON.parse(data);
      const symbol = key.replace('oracle:features:', '');
      const priceRaw = await redis.get(`current_price:${symbol}`).catch(() => null);
      const hotscoreRaw = await redis.get(`hotscore:${symbol}`).catch(() => null);
      radar.push({
        symbol,
        regime: parsed.regime || 'unknown',
        confidence: parsed.confidence || 0,
        volatility: parsed.volatility || 0,
        action: parsed.action || parsed.features?.action || 'HOLD',
        hotscore: hotscoreRaw ? parseFloat(hotscoreRaw) : null,
        price: priceRaw ? parseFloat(priceRaw) : null,
        timestamp: parsed.timestamp || 0,
      });
    } catch { /* skip */ }
  }

  const capitalRaw = await redis.get('capital:allocation').catch(() => null);
  const capital = capitalRaw ? JSON.parse(capitalRaw) : null;

  const modeRaw = await redis.get('mode:current').catch(() => null);
  const berserkerRaw = await redis.get('berserker:active').catch(() => null);
  const stairlockRaw = await redis.get('berserker:stairlock:core').catch(() => null);

  const liveAudit = await redis.lrange('audit:trade_history:live', 0, 49).catch(() => []);

  const metricsKeys = [
    'metrics:barrier_sector_rejected',
    'metrics:barrier_atr_rejected',
    'metrics:barrier_correlation_rejected',
    'metrics:confidence_veto_count',
    'metrics:regime_veto_count',
    'metrics:confluence_veto_count',
    'metrics:fee_intel_veto_count',
    'metrics:fee_trap_rejected_intel',
    'metrics:vol_floor_veto_count',
  ];
  const metricsValues = await redis.mget(...metricsKeys).catch(() => metricsKeys.map(() => null));
  const metrics = {};
  metricsKeys.forEach((k, i) => {
    metrics[k] = metricsValues[i] ? parseInt(metricsValues[i]) : 0;
  });

  const smcSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT'];
  const smc = {};
  for (const sym of smcSymbols) {
    try {
      const metaRaw = await redis.get(`smc:meta:${sym}`).catch(() => null);
      if (metaRaw) {
        const meta = JSON.parse(metaRaw);
        smc[sym] = {
          symbol: sym.replace('USDT', ''),
          obCount: (meta.bullObsCount || 0) + (meta.bearObsCount || 0),
          fvgCount: meta.fvgsCount || 0,
          sweepCount: meta.sweepsCount || 0,
          strength: Math.min(100, Math.round(((meta.bullObsCount || 0) + (meta.bearObsCount || 0) + (meta.fvgsCount || 0)) / 8 * 100)),
        };
      }
    } catch { /* skip */ }
  }

  return {
    liveTrades: liveOrders,
    liveCount: liveTrades.length,
    radar,
    capital,
    mode: modeRaw || 'LIVE',
    berserker: berserkerRaw === 'true',
    stairlock: stairlockRaw ? parseFloat(stairlockRaw) : null,
    audit: liveAudit.map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean),
    metrics,
    smc,
  };
}

async function detectAnomalies(pm2List) {
  const anomalies = [];

  const executorLive = pm2List.filter(p => p.name === 'EtherAI-Executor-LIVE');
  if (executorLive.length > 1) {
    anomalies.push({
      severity: 'CRITICAL',
      type: 'CLONE_ARMY',
      message: `${executorLive.length} instancias de EtherAI-Executor-LIVE detectadas. Solo debe haber 1.`,
      processes: executorLive.map(p => ({ name: p.name, pid: p.pid, restarts: p.restarts })),
    });
  }

  const IGNORED_CRASH_LOOP = ['EtherAI-Dashboard', 'EtherAI-Foresight', 'EtherAI-QuantumBacktester'];
  const IGNORED_OFFLINE = ['WF-Snapshot', 'WF-Evolution', 'WF-Backup', 'WF-Health', 'EtherAI-Dashboard', 'EtherAI-Foresight', 'EtherAI-ATR-Backfill'];

  for (const proc of pm2List) {
    if (proc.restarts >= 15 && !IGNORED_CRASH_LOOP.includes(proc.name)) {
      anomalies.push({
        severity: proc.restarts >= 50 ? 'CRITICAL' : 'WARNING',
        type: 'CRASH_LOOP',
        message: `${proc.name} tiene ${proc.restarts} reinicios. ${proc.restarts >= 50 ? 'CRASH LOOP CRITICO.' : 'Posible crash loop.'}`,
        process: proc.name,
        restarts: proc.restarts,
      });
    }
    if (proc.status !== 'online' && !IGNORED_OFFLINE.includes(proc.name)) {
      anomalies.push({
        severity: 'WARNING',
        type: 'AGENT_OFFLINE',
        message: `${proc.name} esta ${proc.status}.`,
        process: proc.name,
        status: proc.status,
      });
    }
  }

  const liveCount = await redis.scard(`executor:${MODE_PREFIX}:open_trades`).catch(() => 0);
  const maxConcurrentLive = parseInt(await redis.get(`executor:${MODE_PREFIX}:max_concurrent`).catch(() => '5'));

  if (liveCount > maxConcurrentLive) {
    anomalies.push({
      severity: 'CRITICAL',
      type: 'OVER_CAPACITY',
      message: `LIVE: ${liveCount} trades abiertos vs max ${maxConcurrentLive}.`,
    });
  }

  const killEngaged = await redis.get(' Kill_Switch:engaged').catch(() => null);
  if (killEngaged === 'true' || killEngaged === true) {
    const reason = await redis.get(' Kill_Switch:reason').catch(() => 'Unknown');
    anomalies.push({
      severity: 'CRITICAL',
      type: 'KILL_SWITCH',
      message: `Kill Switch ACTIVADO. Razon: ${reason}`,
    });
  }

  const deadmanStatus = await redis.get('metrics:deadman:status').catch(() => null);
  if (!deadmanStatus || (deadmanStatus !== 'healthy' && deadmanStatus !== 'HEALTHY' && deadmanStatus !== 'OK')) {
    anomalies.push({
      severity: 'WARNING',
      type: 'DEADMAN',
      message: `Deadman switch status: ${deadmanStatus || 'UNKNOWN'}`,
    });
  }

  // [v11.4.0+v11.5.1] FEE INTELLIGENCE anomalies
  const feeIntelVetoCount = await redis.get('metrics:fee_intel_veto_count').catch(() => null);
  const volFloorVetoCount = await redis.get('metrics:vol_floor_veto_count').catch(() => null);
  const feeTrapCount = await redis.get('metrics:fee_trap_rejected_intel').catch(() => null);

  if (feeTrapCount && parseInt(feeTrapCount) > 20) {
    anomalies.push({
      severity: 'WARNING',
      type: 'FEE_EVOLUTION',
      message: `Fee Intelligence: ${parseInt(feeTrapCount)} trades blocked by fee-viability filter. Consider adjusting ATR_MIN_VOLATILITY_PCT or reviewing blacklisted symbols.`,
    });
  }

  if (volFloorVetoCount && parseInt(volFloorVetoCount) > 15) {
    anomalies.push({
      severity: 'WARNING',
      type: 'VOL_FLOOR',
      message: `Volatility Floor: ${parseInt(volFloorVetoCount)} trades rejected for insufficient volatility (ATR < ${process.env.ATR_MIN_VOLATILITY_PCT || '0.3'}%).`,
    });
  }

  return anomalies;
}

async function getGhostSniperMetrics(redis) {
  const keys = ['metrics:ghost_maker_attempts', 'metrics:ghost_maker_fills',
    'metrics:ghost_maker_rejections', 'metrics:ghost_smart_fallbacks',
    'metrics:ghost_aborts', 'metrics:ghost_maker_skips',
    'metrics:ghost_saved_fees_usd',
    'metrics:reaper_tp_maker_closes', 'metrics:reaper_sl_market_closes',
    'metrics:reaper_timeout_market_closes', 'metrics:reaper_error_closes'];
  const values = await redis.mget(...keys).catch(() => keys.map(() => null));
  const attempts = parseInt(values[0]) || 0;
  const fills = parseInt(values[1]) || 0;
  const rejections = parseInt(values[2]) || 0;
  const fallbacks = parseInt(values[3]) || 0;
  const aborts = parseInt(values[4]) || 0;
  const skips = parseInt(values[5]) || 0;
  const savedFeesUSD = parseFloat(values[6]) || 0;
  const tpMakerCloses = parseInt(values[7]) || 0;
  const slMarketCloses = parseInt(values[8]) || 0;
  const timeoutMarketCloses = parseInt(values[9]) || 0;
  const errorCloses = parseInt(values[10]) || 0;
  const total = fills + rejections + fallbacks + aborts + skips;
  const fillRate = total > 0 ? (fills / total * 100).toFixed(1) : '--';
  const lastRaw = await redis.get('ghost_sniper:last_entry').catch(() => null);
  const last = lastRaw ? JSON.parse(lastRaw) : null;
  return { attempts, fills, rejections, fallbacks, aborts, skips, total, fillRate, last, savedFeesUSD, tpMakerCloses, slMarketCloses, timeoutMarketCloses, errorCloses };
}

async function getQTableMetrics(redis) {
  try {
    const qTableRaw = await redis.hgetall('selflearning:q_table');
    if (!qTableRaw) return { size: 0, topRewards: [], topPenalties: [], ghostConfidence: 0.85, ghostSkipMaker: 0, ghostQFill: 0, ghostQRejection: 0, ghostQAbort: 0 };
    const entries = Object.entries(qTableRaw)
      .filter(([k]) => k.startsWith('ghost:'))
      .map(([k, v]) => ({ symbol: k.replace('ghost:', ''), qValue: parseFloat(v) || 0 }))
      .sort((a, b) => b.qValue - a.qValue);
    const topRewards = entries.slice(0, 5);
    const topPenalties = entries.slice(-5).reverse();
    const ghostConfidence = parseFloat(await redis.get('selflearning:ghost_confidence_threshold').catch(() => '0.85')) || 0.85;
    const ghostSkipMaker = parseInt(await redis.get('metrics:ghost_q_skip_maker').catch(() => '0')) || 0;
    const ghostQFill = parseInt(await redis.get('metrics:ghost_q_fill').catch(() => '0')) || 0;
    const ghostQRejection = parseInt(await redis.get('metrics:ghost_q_rejection').catch(() => '0')) || 0;
    const ghostQAbort = parseInt(await redis.get('metrics:ghost_q_abort').catch(() => '0')) || 0;
    return { size: entries.length, topRewards, topPenalties, ghostConfidence, ghostSkipMaker, ghostQFill, ghostQRejection, ghostQAbort };
  } catch {
    return { size: 0, topRewards: [], topPenalties: [], ghostConfidence: 0.85, ghostSkipMaker: 0, ghostQFill: 0, ghostQRejection: 0, ghostQAbort: 0 };
  }
}

app.get('/api/ghost-sniper', async (_req, res) => {
  try {
    const data = await getGhostSniperMetrics(redis);
    res.json({ timestamp: Date.now(), ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', async (_req, res) => {
  try {
    const pm2List = await getPM2List();
    const total = pm2List.length;
    const online = pm2List.filter(p => p.status === 'online').length;
    const offline = total - online;

    const systemMem = process.memoryUsage();

    const uptimeSeconds = pm2List
      .filter(p => p.status === 'online')
      .reduce((min, p) => Math.min(min, p.uptime), Infinity);

    res.json({
      timestamp: Date.now(),
      pm2: {
        total,
        online,
        offline,
        processes: pm2List,
      },
      system: {
        memoryUsedMB: Math.round(systemMem.heapUsed / 1024 / 1024),
        memoryTotalMB: Math.round(systemMem.heapTotal / 1024 / 1024),
        rssMB: Math.round(systemMem.rss / 1024 / 1024),
        uptime: isFinite(uptimeSeconds) ? uptimeSeconds : 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/redis-state', async (_req, res) => {
  try {
    const state = await getRedisState();
    res.json({ timestamp: Date.now(), ...state });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/anomalies', async (_req, res) => {
  try {
    const pm2List = await getPM2List();
    const anomalies = await detectAnomalies(pm2List);
    const isCloneArmy = pm2List.filter(p => p.name === 'EtherAI-Executor-LIVE').length > 1;

    res.json({
      timestamp: Date.now(),
      isCloneArmy,
      anomalyCount: anomalies.length,
      anomalies,
      systemStable: anomalies.filter(a => a.severity === 'CRITICAL').length === 0,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v7/status', async (_req, res) => {
  try {
    const pipeline = redis.pipeline();
    pipeline.get('mode:current');
    pipeline.get('berserker:active');
    pipeline.get('berserker:stairlock:core');
    pipeline.get('capital:allocation');
    pipeline.get(' Kill_Switch:engaged');
    pipeline.get(' Kill_Switch:reason');
    pipeline.scard(`executor:${MODE_PREFIX}:open_trades`);
    pipeline.get('metrics:deadman:status');
    pipeline.get('system:version');

    const results = await pipeline.exec();

    const liveCount = results[6][1];

    res.json({
      timestamp: Date.now(),
      version: results[8]?.[1] || 'v10.12',
      mode: results[0]?.[1] || 'LIVE',
      berserker: results[1]?.[1] === 'true',
      stairlock: results[2]?.[1] ? parseFloat(results[2][1]) : null,
      capital: results[3]?.[1] ? JSON.parse(results[3][1]) : null,
      killSwitch: {
        engaged: results[4]?.[1] === 'true',
        reason: results[5]?.[1] || null,
      },
      liveOpenTrades: liveCount,
      deadman: results[7]?.[1] || 'unknown',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// [v13.4 OMEGA] Omega Status endpoint for Panopticon Shield/Oracle/Neural widgets
// Fixed index mapping [v18.1] — was reading wrong Redis keys due to array resize
app.get('/api/omega-status', async (_req, res) => {
  try {
    const keys = ['human_feedback:enabled', 'watchdog:heartbeat',
      'force_leverage_minimum', 'max_leverage', 'kelly_fraction', 'watchdog:enabled',
      'max_concurrent_trades:live', 'metrics:correlation_tsunami_blocked',
      'selflearning:fee_threshold', 'titanium:balance'];
    const values = await redis.mget(...keys).catch(() => keys.map(() => null));
    //  [0]=human_feedback:enabled [1]=watchdog:heartbeat [2]=force_leverage_minimum
    //  [3]=max_leverage [4]=kelly_fraction [5]=watchdog:enabled
    //  [6]=max_concurrent_trades:live [7]=correlation_tsunami_blocked
    //  [8]=selflearning:fee_threshold [9]=titanium:balance
    const watchdogHb = values[1];
    const watchdogAlive = watchdogHb ? (Date.now() - parseInt(watchdogHb, 10)) < 60000 : false;
    res.json({
      timestamp: Date.now(),
      oracleEnabled: values[0] != null ? values[0] === 'true' : true,
      oracleVetoCount: parseInt(await redis.get('metrics:confidence_veto_count').catch(() => '0')) || 0,
      humanFeedbackEnabled: values[0] === 'true',
      watchdogAlive,
      watchdogEnabled: values[5] !== 'false',
      leverageFloor: values[2] ? parseInt(values[2]) : 3,
      maxLeverage: values[3] ? parseInt(values[3]) : parseInt(process.env.MAX_LEVERAGE) || 10,
      kellyFraction: values[4] ? parseFloat(values[4]) : parseFloat(process.env.KELLY_FRACTION) || 0.5,
      liveMaxTrades: values[6] ? parseInt(values[6]) : 4,
      tsunamiBlocked: values[7] ? parseInt(values[7]) : 0,
      feeThreshold: values[8] ? parseFloat(values[8]) : 3.0,
      liveBalance: values[9] ? parseFloat(values[9]) : null,
      qTable: await getQTableMetrics(redis),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/pipeline-metrics', async (_req, res) => {
  try {
    const keys = await redis.keys('oracle:features:*').catch(() => []);
    const symbols = keys.map(k => k.replace('oracle:features:', ''));

    const hotscores = await redis.mget(...symbols.map(s => `hotscore:${s}`)).catch(() => symbols.map(() => null));

    const scoutData = {};
    for (let i = 0; i < symbols.length; i++) {
      const sym = symbols[i];
      if (hotscores[i] && parseFloat(hotscores[i]) > 50) {
        scoutData[sym] = { hotscore: parseFloat(hotscores[i]) };
      }
    }

    const metricsKeys = [
      'metrics:barrier_sector_rejected',
      'metrics:barrier_atr_rejected',
      'metrics:barrier_correlation_rejected',
      'metrics:confidence_veto_count',
      'metrics:regime_veto_count',
      'metrics:confluence_veto_count',
    ];
    const metricsValues = await redis.mget(...metricsKeys).catch(() => metricsKeys.map(() => null));
    const barriers = {};
    metricsKeys.forEach((k, i) => {
      barriers[k.replace('metrics:', '')] = metricsValues[i] ? parseInt(metricsValues[i]) : 0;
    });

    const liveTrades = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`).catch(() => []);

    res.json({
      timestamp: Date.now(),
      pipeline: {
        scout: { activeAssets: symbols.length, passing: Object.keys(scoutData).length },
        analyst: { barriers },
        riskManager: { vetoes: { confidence: barriers.confidence_veto_count, regime: barriers.regime_veto_count, confluence: barriers.confluence_veto_count } },
        executor: { liveOpen: liveTrades.length },
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const STREAM_INTERVAL = 1000;

async function publishPanopticonStream() {
  try {
    const pm2List = await getPM2List();
    const [redisData, pipelineData, statusData, anomalyData] = await Promise.all([
      getRedisState(),
      (async () => { const keys = await redis.keys('oracle:features:*').catch(() => []); const symbols = keys.map(k => k.replace('oracle:features:', '')); const hotscores = await redis.mget(...symbols.map(s => `hotscore:${s}`)).catch(() => symbols.map(() => null)); const scoutData = {}; for (let i = 0; i < symbols.length; i++) { if (hotscores[i] && parseFloat(hotscores[i]) > 50) { scoutData[symbols[i]] = { hotscore: parseFloat(hotscores[i]) }; } } const metricsKeys = ['metrics:barrier_sector_rejected', 'metrics:barrier_atr_rejected', 'metrics:barrier_correlation_rejected', 'metrics:confidence_veto_count', 'metrics:regime_veto_count', 'metrics:confluence_veto_count', 'metrics:fee_intel_veto_count', 'metrics:fee_trap_rejected_intel', 'metrics:vol_floor_veto_count']; const metricsValues = await redis.mget(...metricsKeys).catch(() => metricsKeys.map(() => null)); const barriers = {}; metricsKeys.forEach((k, i) => { barriers[k.replace('metrics:', '')] = metricsValues[i] ? parseInt(metricsValues[i]) : 0; }); const liveTrades = await redis.smembers(`executor:${MODE_PREFIX}:open_trades`).catch(() => []); return { scout: { activeAssets: symbols.length, passing: Object.keys(scoutData).length }, analyst: { barriers }, riskManager: { vetoes: { confidence: barriers.confidence_veto_count, regime: barriers.regime_veto_count, confluence: barriers.confluence_veto_count } }, executor: { liveOpen: liveTrades.length } }; })(),
      (async () => { const pipeline = redis.pipeline(); pipeline.get('mode:current'); pipeline.get('berserker:active'); pipeline.get('berserker:stairlock:core'); pipeline.get('capital:allocation'); pipeline.get(' Kill_Switch:engaged'); pipeline.get(' Kill_Switch:reason'); pipeline.scard(`executor:${MODE_PREFIX}:open_trades`); pipeline.get('metrics:deadman:status'); pipeline.get('system:version'); const results = await pipeline.exec(); return { timestamp: Date.now(), version: results[8]?.[1] || 'v10.12', mode: results[0]?.[1] || 'LIVE', berserker: results[1]?.[1] === 'true', stairlock: results[2]?.[1] ? parseFloat(results[2][1]) : null, capital: results[3]?.[1] ? JSON.parse(results[3][1]) : null, killSwitch: { engaged: results[4]?.[1] === 'true', reason: results[5]?.[1] || null }, liveOpenTrades: results[6]?.[1] || 0, deadman: results[7]?.[1] || 'unknown' }; })(),
      detectAnomalies(pm2List),
    ]);

    const healthData = {
      timestamp: Date.now(),
      pm2: { total: pm2List.length, online: pm2List.filter(p => p.status === 'online').length, offline: pm2List.length - pm2List.filter(p => p.status === 'online').length, processes: pm2List },
      system: { memoryUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024), rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024), uptime: pm2List.filter(p => p.status === 'online').reduce((min, p) => Math.min(min, p.uptime), Infinity) || 0 },
    };

    // [v10.15 OMEGA-ALPHA + v11.5.1 FEE INTELLIGENCE + v13.4 OMEGA] Read metrics for dashboard
    // Fixed index mapping [v18.1] — was reading wrong Redis keys
    //  [0]=tsunami_blocked [1]=titanium:balance [2]=fee_threshold
    //  [3]=human_feedback:enabled [4]=watchdog:heartbeat [5]=force_leverage_minimum
    //  [6]=max_leverage [7]=kelly_fraction [8]=watchdog:enabled [9]=max_concurrent_trades:live
    const omegaKeys = ['metrics:correlation_tsunami_blocked', 'titanium:balance', 'selflearning:fee_threshold',
      'human_feedback:enabled', 'watchdog:heartbeat',
      'force_leverage_minimum', 'max_leverage', 'kelly_fraction', 'watchdog:enabled',
      'max_concurrent_trades:live'];
    const omegaValues = await redis.mget(...omegaKeys).catch(() => omegaKeys.map(() => null));
    const watchdogHb = omegaValues[4];
    const watchdogAlive = watchdogHb ? (Date.now() - parseInt(watchdogHb, 10)) < 60000 : false;
    const omegaAlpha = {
      tsunamiBlockedCount: omegaValues[0] ? parseInt(omegaValues[0]) : 0,
      liveBalance: omegaValues[1] ? parseFloat(omegaValues[1]) : null,
      feeThreshold: omegaValues[2] ? parseFloat(omegaValues[2]) : 3.0,
      kellyFraction: parseFloat(process.env.KELLY_FRACTION) || 0.5,
      maxLeverage: parseInt(process.env.MAX_LEVERAGE) || 10,
      sectorMax: 2,
      concurrentMax: 8,
      oracleEnabled: omegaValues[3] != null ? omegaValues[3] === 'true' : true,
      oracleVetoCount: parseInt(await redis.get('metrics:confidence_veto_count').catch(() => '0')) || 0,
      humanFeedbackEnabled: omegaValues[3] === 'true',
      watchdogAlive,
      watchdogEnabled: omegaValues[8] !== 'false',
      leverageFloor: omegaValues[5] ? parseInt(omegaValues[5]) : 3,
      liveMaxTrades: omegaValues[9] ? parseInt(omegaValues[9]) : 4,
      // [v1.0] SmartLiveFire daemon stats
      liveFireData: await redis.hgetall('livefire:stats').catch(() => ({})),
      liveFireCounter: parseInt(await redis.get('livefire:counter').catch(() => '0')) || 0,
      // [v18.0] GHOST SNIPER ELITE metrics [LEY 10]
      ghostSniper: await getGhostSniperMetrics(redis),
      // [FASE Q] Q-Table dashboard data
      qTable: await getQTableMetrics(redis),
    };

    const payload = {
      timestamp: Date.now(),
      health: healthData,
      redisState: redisData,
      anomalies: {
        anomalyCount: anomalyData.length,
        systemStable: anomalyData.filter(a => a.severity === 'CRITICAL').length === 0,
        isCloneArmy: anomalyData.some(a => a.type === 'CLONE_ARMY'),
        anomalies: anomalyData,
      },
      pipeline: pipelineData,
      v7Status: statusData,
      omegaAlpha,  // [v10.15]
    };

    await redis.publish('panopticon:stream', JSON.stringify(payload));

    const criticals = anomalyData.filter(a => a.severity === 'CRITICAL');
    if (criticals.length > 0) {
      await redis.publish('panopticon:alerts', JSON.stringify({
        timestamp: Date.now(),
        severity: 'CRITICAL',
        count: criticals.length,
        items: criticals,
      }));
    }
  } catch (err) {
    console.error('[TELEMETRY] Stream publish error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════
// [FASE Q] PASO 10: Q-Table Full Data Endpoint
// ═══════════════════════════════════════════════════════════════════
app.get('/api/qtable', async (_req, res) => {
  try {
    const qTableRaw = await redis.hgetall('selflearning:q_table');
    if (!qTableRaw) return res.json({ timestamp: Date.now(), entries: [], size: 0, ghost: null, self: null });
    const ghostEntries = [];
    const selfEntries = [];
    for (const [field, value] of Object.entries(qTableRaw)) {
      if (field.startsWith('ghost:')) ghostEntries.push({ symbol: field.replace('ghost:', ''), qValue: parseFloat(value) || 0 });
      else if (field.startsWith('state:')) selfEntries.push({ field, qValue: parseFloat(value) || 0 });
    }
    ghostEntries.sort((a, b) => b.qValue - a.qValue);
    const ghostConfThreshold = parseFloat(await redis.get('selflearning:ghost_confidence_threshold').catch(() => '0.85')) || 0.85;
    const ghostFill = parseInt(await redis.get('metrics:ghost_q_fill').catch(() => '0')) || 0;
    const ghostRejection = parseInt(await redis.get('metrics:ghost_q_rejection').catch(() => '0')) || 0;
    const ghostAbort = parseInt(await redis.get('metrics:ghost_q_abort').catch(() => '0')) || 0;
    const ghostSkipMaker = parseInt(await redis.get('metrics:ghost_q_skip_maker').catch(() => '0')) || 0;
    const ghostAttempts = parseInt(await redis.get('metrics:ghost_maker_attempts').catch(() => '0')) || 0;
    const ghostFills = parseInt(await redis.get('metrics:ghost_maker_fills').catch(() => '0')) || 0;
    const confidenceThresh = parseFloat(await redis.get('selflearning:confidence_threshold').catch(() => '68')) || 68;
    const winRate = parseFloat(await redis.get('selflearning:win_rate').catch(() => '0')) || 0;
    res.json({
      timestamp: Date.now(),
      size: ghostEntries.length,
      entries: ghostEntries,
      ghost: { fill: ghostFill, rejection: ghostRejection, abort: ghostAbort, skipMaker: ghostSkipMaker, attempts: ghostAttempts, fills: ghostFills, confidenceThreshold: ghostConfThreshold },
      self: { entries: selfEntries.length, confidenceThreshold: confidenceThresh, winRate }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// [FASE Q] PASO 11: Reset Q-Value for a symbol
// ═══════════════════════════════════════════════════════════════════
app.post('/api/qtable/reset', express.json(), async (req, res) => {
  try {
    const { symbol, confirm } = req.body || {};
    if (!symbol) return res.status(400).json({ error: 'symbol required' });
    if (confirm !== true) return res.status(400).json({ error: 'confirm:true required' });
    const field = symbol === '*ALL*' ? null : `ghost:${symbol}`;
    if (field) {
      await redis.hdel('selflearning:q_table', field);
      await redis.publish('panopticon:alerts', JSON.stringify({
        timestamp: Date.now(), severity: 'WARNING',
        count: 1, items: [{ type: 'QTABLE_RESET', message: `Q-Value reset for ${symbol}`, symbol }]
      }));
      res.json({ success: true, symbol, message: `Q-Value for ${symbol} reset to 0` });
    } else {
      const qTable = await redis.hgetall('selflearning:q_table');
      const pipeline = redis.pipeline();
      let count = 0;
      for (const field of Object.keys(qTable)) {
        if (field.startsWith('ghost:')) { pipeline.hdel('selflearning:q_table', field); count++; }
      }
      await pipeline.exec();
      await redis.publish('panopticon:alerts', JSON.stringify({
        timestamp: Date.now(), severity: 'CRITICAL',
        count: 1, items: [{ type: 'QTABLE_RESET_ALL', message: `All ${count} ghost Q-Values reset` }]
      }));
      res.json({ success: true, symbol: '*ALL*', message: `All ${count} ghost entries reset` });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// [FASE Q] PASO 13: Export Q-Table as CSV
// ═══════════════════════════════════════════════════════════════════
app.get('/api/qtable/export', async (_req, res) => {
  try {
    const qTableRaw = await redis.hgetall('selflearning:q_table');
    if (!qTableRaw) return res.json({ csv: 'symbol,qValue,type\n', count: 0 });
    let csv = 'field,qValue,type,symbol\n';
    let count = 0;
    for (const [field, value] of Object.entries(qTableRaw)) {
      const type = field.startsWith('ghost:') ? 'ghost' : field.startsWith('state:') ? 'selflearning' : 'meta';
      const symbol = field.startsWith('ghost:') ? field.replace('ghost:', '') : field.startsWith('state:') ? field.replace('state:', '') : field;
      csv += `"${field}",${parseFloat(value) || 0},${type},"${symbol}"\n`;
      count++;
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=q_table_${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// [FASE Q] PASO 13: Import Q-Table from CSV JSON
// ═══════════════════════════════════════════════════════════════════
app.post('/api/qtable/import', express.json(), async (req, res) => {
  try {
    const { entries, confirm } = req.body || {};
    if (!entries || !Array.isArray(entries)) return res.status(400).json({ error: 'entries array required' });
    if (confirm !== true) return res.status(400).json({ error: 'confirm:true required' });
    const pipeline = redis.pipeline();
    let imported = 0;
    for (const { field, qValue } of entries) {
      if (field && typeof qValue === 'number' && !isNaN(qValue)) {
        pipeline.hset('selflearning:q_table', field, qValue.toFixed(4));
        imported++;
      }
    }
    await pipeline.exec();
    res.json({ success: true, imported, message: `${imported} entries imported` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  try {
    await redis.connect();
    console.log(`[TELEMETRY] Redis conectado en ${redis.options.host}:${redis.options.port}`);
  } catch {
    console.log('[TELEMETRY] Redis conexion fallida - reintentando en background...');
  }

  app.listen(PORT, () => {
    console.log(`[TELEMETRY] Panopticon API corriendo en puerto ${PORT}`);
    console.log(`[TELEMETRY] Endpoints:`);
    console.log(`  GET /api/health          - PM2 & System Health`);
    console.log(`  GET /api/redis-state     - Redis State & Positions`);
    console.log(`  GET /api/anomalies       - Anomaly Detection`);
    console.log(`  GET /api/v7/status       - System Status Summary`);
    console.log(`  GET /api/pipeline-metrics - Pipeline Flow Metrics`);
    console.log(`  GET /api/ghost-sniper     - Ghost Sniper Elite Metrics [LEY 10]`);
    console.log(`  GET /api/qtable           - Q-Table Full Data [FASE Q]`);
    console.log(`  POST /api/qtable/reset    - Reset Q-Value for a symbol [FASE Q]`);
    console.log(`  GET /api/qtable/export    - Export Q-Table as CSV [FASE Q]`);
    console.log(`  POST /api/qtable/import   - Import Q-Table from CSV [FASE Q]`);
  });

  console.log('[TELEMETRY] Starting Panopticon stream (1s interval) on Redis channel panopticon:stream');
  setInterval(publishPanopticonStream, STREAM_INTERVAL);
}

start();