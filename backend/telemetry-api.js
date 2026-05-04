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

  const liveTrades = await redis.smembers('executor:live:open_trades').catch(() => []);
  const paperTrades = await redis.smembers('executor:paper:open_trades').catch(() => []);

  const liveOrders = [];
  for (const stub of liveTrades) {
    try {
      const trade = JSON.parse(stub);
      const orderKey = `executor:live:order:${trade.tradeId}`;
      const orderData = await redis.get(orderKey).catch(() => null);
      const priceData = await redis.get(`current_price:${trade.symbol}`).catch(() => null);
      const tpData = await redis.get(`signal_target:${trade.symbol}`).catch(() => null);
      const slData = await redis.get(`signal_sl:${trade.symbol}`).catch(() => null);
      const atrData = await redis.get(`atr:${trade.symbol}`).catch(() => null);
      liveOrders.push({
        ...trade,
        order: orderData ? JSON.parse(orderData) : null,
        currentPrice: priceData ? parseFloat(priceData) : null,
        takeProfit: tpData ? parseFloat(tpData) : null,
        stopLoss: slData ? parseFloat(slData) : null,
        atr: atrData ? parseFloat(atrData) : null,
      });
    } catch { /* skip malformed */ }
  }

  const paperOrders = [];
  for (const stub of paperTrades) {
    try {
      const trade = JSON.parse(stub);
      const orderKey = `executor:paper:order:${trade.tradeId}`;
      const orderData = await redis.get(orderKey).catch(() => null);
      const priceData = await redis.get(`current_price:${trade.symbol}`).catch(() => null);
      const tpData = await redis.get(`signal_target:${trade.symbol}`).catch(() => null);
      const slData = await redis.get(`signal_sl:${trade.symbol}`).catch(() => null);
      const atrData = await redis.get(`atr:${trade.symbol}`).catch(() => null);
      paperOrders.push({
        ...trade,
        order: orderData ? JSON.parse(orderData) : null,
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
  const paperAudit = await redis.lrange('audit:trade_history:paper', 0, 49).catch(() => []);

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
    paperTrades: paperOrders,
    liveCount: liveTrades.length,
    paperCount: paperTrades.length,
    radar,
    capital,
    mode: modeRaw || 'PAPER',
    berserker: berserkerRaw === 'true',
    stairlock: stairlockRaw ? parseFloat(stairlockRaw) : null,
    audit: {
      live: liveAudit.map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean),
      paper: paperAudit.map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean),
    },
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

  const executorPaper = pm2List.filter(p => p.name === 'EtherAI-Executor-PAPER');
  if (executorPaper.length > 1) {
    anomalies.push({
      severity: 'CRITICAL',
      type: 'CLONE_ARMY',
      message: `${executorPaper.length} instancias de EtherAI-Executor-PAPER detectadas. Solo debe haber 1.`,
      processes: executorPaper.map(p => ({ name: p.name, pid: p.pid, restarts: p.restarts })),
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

  const liveCount = await redis.scard('executor:live:open_trades').catch(() => 0);
  const paperCount = await redis.scard('executor:paper:open_trades').catch(() => 0);
  const maxConcurrentLive = parseInt(await redis.get('executor:live:max_concurrent').catch(() => '5'));
  const maxConcurrentPaper = parseInt(await redis.get('executor:paper:max_concurrent').catch(() => '50'));

  if (liveCount > maxConcurrentLive) {
    anomalies.push({
      severity: 'CRITICAL',
      type: 'OVER_CAPACITY',
      message: `LIVE: ${liveCount} trades abiertos vs max ${maxConcurrentLive}.`,
    });
  }
  if (paperCount > maxConcurrentPaper) {
    anomalies.push({
      severity: 'WARNING',
      type: 'OVER_CAPACITY',
      message: `PAPER: ${paperCount} trades abiertos vs max ${maxConcurrentPaper}.`,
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
    const isCloneArmy = pm2List.filter(p => p.name === 'EtherAI-Executor-LIVE').length > 1
      || pm2List.filter(p => p.name === 'EtherAI-Executor-PAPER').length > 1;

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
    pipeline.scard('executor:live:open_trades');
    pipeline.scard('executor:paper:open_trades');
    pipeline.get('metrics:deadman:status');
    pipeline.get('system:version');

    const results = await pipeline.exec();

    const liveCount = results[6][1];
    const paperCount = results[7][1];

    res.json({
      timestamp: Date.now(),
      version: results[9]?.[1] || 'v10.12',
      mode: results[0]?.[1] || 'PAPER',
      berserker: results[1]?.[1] === 'true',
      stairlock: results[2]?.[1] ? parseFloat(results[2][1]) : null,
      capital: results[3]?.[1] ? JSON.parse(results[3][1]) : null,
      killSwitch: {
        engaged: results[4]?.[1] === 'true',
        reason: results[5]?.[1] || null,
      },
      liveOpenTrades: liveCount,
      paperOpenTrades: paperCount,
      deadman: results[8]?.[1] || 'unknown',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// [v13.4 OMEGA] Omega Status endpoint for Panopticon Shield/Oracle/Neural widgets
app.get('/api/omega-status', async (_req, res) => {
  try {
    const keys = ['oracle:groq:enabled', 'metrics:oracle_veto_count', 'human_feedback:enabled', 'watchdog:heartbeat',
      'force_leverage_minimum', 'max_leverage', 'kelly_fraction', 'watchdog:enabled',
      'max_concurrent_trades:live', 'max_concurrent_trades:paper', 'metrics:correlation_tsunami_blocked',
      'selflearning:fee_threshold', 'titanium:balance', 'titanium:paper_balance'];
    const values = await redis.mget(...keys).catch(() => keys.map(() => null));
    const watchdogHb = values[3];
    const watchdogAlive = watchdogHb ? (Date.now() - parseInt(watchdogHb, 10)) < 60000 : false;
    res.json({
      timestamp: Date.now(),
      oracleEnabled: values[0] === 'true' || values[0] === null,
      oracleVetoCount: values[1] ? parseInt(values[1]) : 0,
      humanFeedbackEnabled: values[2] === 'true',
      watchdogAlive,
      watchdogEnabled: values[7] !== 'false',
      leverageFloor: values[4] ? parseInt(values[4]) : 3,
      maxLeverage: values[5] ? parseInt(values[5]) : parseInt(process.env.MAX_LEVERAGE) || 10,
      kellyFraction: values[6] ? parseFloat(values[6]) : parseFloat(process.env.KELLY_FRACTION) || 0.5,
      liveMaxTrades: values[8] ? parseInt(values[8]) : 4,
      paperMaxTrades: values[9] ? parseInt(values[9]) : 4,
      tsunamiBlocked: values[10] ? parseInt(values[10]) : 0,
      feeThreshold: values[11] ? parseFloat(values[11]) : 3.0,
      liveBalance: values[12] ? parseFloat(values[12]) : null,
      paperBalance: values[13] ? parseFloat(values[13]) : null,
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

    const liveTrades = await redis.smembers('executor:live:open_trades').catch(() => []);
    const paperTrades = await redis.smembers('executor:paper:open_trades').catch(() => []);

    res.json({
      timestamp: Date.now(),
      pipeline: {
        scout: { activeAssets: symbols.length, passing: Object.keys(scoutData).length },
        analyst: { barriers },
        riskManager: { vetoes: { confidence: barriers.confidence_veto_count, regime: barriers.regime_veto_count, confluence: barriers.confluence_veto_count } },
        executor: { liveOpen: liveTrades.length, paperOpen: paperTrades.length },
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
      (async () => { const keys = await redis.keys('oracle:features:*').catch(() => []); const symbols = keys.map(k => k.replace('oracle:features:', '')); const hotscores = await redis.mget(...symbols.map(s => `hotscore:${s}`)).catch(() => symbols.map(() => null)); const scoutData = {}; for (let i = 0; i < symbols.length; i++) { if (hotscores[i] && parseFloat(hotscores[i]) > 50) { scoutData[symbols[i]] = { hotscore: parseFloat(hotscores[i]) }; } } const metricsKeys = ['metrics:barrier_sector_rejected', 'metrics:barrier_atr_rejected', 'metrics:barrier_correlation_rejected', 'metrics:confidence_veto_count', 'metrics:regime_veto_count', 'metrics:confluence_veto_count', 'metrics:fee_intel_veto_count', 'metrics:fee_trap_rejected_intel', 'metrics:vol_floor_veto_count']; const metricsValues = await redis.mget(...metricsKeys).catch(() => metricsKeys.map(() => null)); const barriers = {}; metricsKeys.forEach((k, i) => { barriers[k.replace('metrics:', '')] = metricsValues[i] ? parseInt(metricsValues[i]) : 0; }); const liveTrades = await redis.smembers('executor:live:open_trades').catch(() => []); const paperTrades = await redis.smembers('executor:paper:open_trades').catch(() => []); return { scout: { activeAssets: symbols.length, passing: Object.keys(scoutData).length }, analyst: { barriers }, riskManager: { vetoes: { confidence: barriers.confidence_veto_count, regime: barriers.regime_veto_count, confluence: barriers.confluence_veto_count } }, executor: { liveOpen: liveTrades.length, paperOpen: paperTrades.length } }; })(),
      (async () => { const pipeline = redis.pipeline(); pipeline.get('mode:current'); pipeline.get('berserker:active'); pipeline.get('berserker:stairlock:core'); pipeline.get('capital:allocation'); pipeline.get(' Kill_Switch:engaged'); pipeline.get(' Kill_Switch:reason'); pipeline.scard('executor:live:open_trades'); pipeline.scard('executor:paper:open_trades'); pipeline.get('metrics:deadman:status'); pipeline.get('system:version'); const results = await pipeline.exec(); return { timestamp: Date.now(), version: results[9]?.[1] || 'v10.12', mode: results[0]?.[1] || 'PAPER', berserker: results[1]?.[1] === 'true', stairlock: results[2]?.[1] ? parseFloat(results[2][1]) : null, capital: results[3]?.[1] ? JSON.parse(results[3][1]) : null, killSwitch: { engaged: results[4]?.[1] === 'true', reason: results[5]?.[1] || null }, liveOpenTrades: results[6]?.[1] || 0, paperOpenTrades: results[7]?.[1] || 0, deadman: results[8]?.[1] || 'unknown' }; })(),
      detectAnomalies(pm2List),
    ]);

    const healthData = {
      timestamp: Date.now(),
      pm2: { total: pm2List.length, online: pm2List.filter(p => p.status === 'online').length, offline: pm2List.length - pm2List.filter(p => p.status === 'online').length, processes: pm2List },
      system: { memoryUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024), rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024), uptime: pm2List.filter(p => p.status === 'online').reduce((min, p) => Math.min(min, p.uptime), Infinity) || 0 },
    };

    // [v10.15 OMEGA-ALPHA + v11.5.1 FEE INTELLIGENCE + v13.4 OMEGA] Read metrics for dashboard
    const omegaKeys = ['metrics:correlation_tsunami_blocked', 'titanium:balance', 'titanium:paper_balance', 'selflearning:fee_threshold',
      'oracle:groq:enabled', 'metrics:oracle_veto_count', 'human_feedback:enabled', 'watchdog:heartbeat',
      'force_leverage_minimum', 'max_leverage', 'kelly_fraction', 'watchdog:enabled',
      'max_concurrent_trades:live', 'max_concurrent_trades:paper'];
    const omegaValues = await redis.mget(...omegaKeys).catch(() => omegaKeys.map(() => null));
    const watchdogHb = omegaValues[7];
    const watchdogAlive = watchdogHb ? (Date.now() - parseInt(watchdogHb, 10)) < 60000 : false;
    const omegaAlpha = {
      tsunamiBlockedCount: omegaValues[0] ? parseInt(omegaValues[0]) : 0,
      liveBalance: omegaValues[1] ? parseFloat(omegaValues[1]) : null,
      paperBalance: omegaValues[2] ? parseFloat(omegaValues[2]) : null,
      feeThreshold: omegaValues[3] ? parseFloat(omegaValues[3]) : 3.0,
      kellyFraction: parseFloat(process.env.KELLY_FRACTION) || 0.5,
      maxLeverage: parseInt(process.env.MAX_LEVERAGE) || 10,
      sectorMax: 2,
      concurrentMax: 8,
      oracleEnabled: omegaValues[4] === 'true' || omegaValues[4] === null,
      oracleVetoCount: omegaValues[5] ? parseInt(omegaValues[5]) : 0,
      humanFeedbackEnabled: omegaValues[6] === 'true',
      watchdogAlive,
      watchdogEnabled: omegaValues[11] !== 'false',
      leverageFloor: omegaValues[8] ? parseInt(omegaValues[8]) : 3,
      liveMaxTrades: omegaValues[12] ? parseInt(omegaValues[12]) : 4,
      paperMaxTrades: omegaValues[13] ? parseInt(omegaValues[13]) : 4,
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
  });

  console.log('[TELEMETRY] Starting Panopticon stream (1s interval) on Redis channel panopticon:stream');
  setInterval(publishPanopticonStream, STREAM_INTERVAL);
}

start();