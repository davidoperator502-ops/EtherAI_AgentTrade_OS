#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  ETHERAI QUANTUM ORACLE DASHBOARD v4.0 (CLI Version)            ║
// ║  Panel de Inteligencia Predictiva — In-Memory Redis-Driven            ║
// ║  Actualización: cada 3 segundos | Diseño Silent Luxury                ║
// ║  Arquitectura: CERO API EXTERNA — 100% Redis In-Memory                ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import Redis from 'ioredis';
import os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import { format } from 'date-fns';
import Table from 'cli-table3';
import chalk from 'chalk';

const execAsync = promisify(exec);

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const REFRESH_INTERVAL = 3000;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
  connectTimeout: 10000
});

const CLR = {
  bg: chalk.bgHex('#0a0a0f'),
  header: chalk.hex('#00ff9f').bold,
  accent: chalk.hex('#00c8ff'),
  profit: chalk.hex('#00ff88').bold,
  loss: chalk.hex('#ff3355').bold,
  warn: chalk.hex('#ffaa00').bold,
  dim: chalk.hex('#555577'),
  muted: chalk.hex('#3a3a5c'),
  border: chalk.hex('#1a1a2e'),
  white: chalk.hex('#e0e0f0'),
  alpha: chalk.hex('#8888aa'),
  purple: chalk.hex('#9b59b6'),
  orange: chalk.hex('#e67e22'),
};

async function getPM2Status() {
  try {
    const { stdout } = await execAsync('pm2 jlist', { timeout: 5000 });
    const processes = JSON.parse(stdout);
    const total = processes.length;
    const online = processes.filter(p => p.pm2_env?.status === 'online').length;
    return { total, online, offline: total - online };
  } catch (err) {
    return { total: 0, online: 0, offline: 0, error: err.message };
  }
}

async function getSystemMetrics() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPercent = (usedMem / totalMem) * 100;
  return { totalMem, usedMem, freeMem, memPercent };
}

async function getRedisLatency() {
  const start = Date.now();
  try {
    await redis.ping();
    return Date.now() - start;
  } catch {
    return -1;
  }
}

async function getOpenTrades() {
  try {
    const [paperRaw, liveRaw] = await Promise.all([
      redis.smembers('executor:paper:open_trades'),
      redis.smembers('executor:live:open_trades')
    ]);

    const parseTrades = async (trades, mode) => {
      const result = [];
      for (const tradeStr of trades) {
        try {
          const trade = JSON.parse(tradeStr);
          const orderKey = `executor:${mode}:order:${trade.tradeId}`;
          const orderData = await redis.get(orderKey);
          let order = orderData ? JSON.parse(orderData) : {};
          
          const currentPrice = parseFloat(await redis.get(`current_price:${trade.symbol}`)) || 0;
          const [signalTarget, signalSL, trailingSL, atr] = await Promise.all([
            redis.get(`signal_target:${trade.symbol}`),
            redis.get(`signal_sl:${trade.symbol}`),
            redis.get(`trailing_sl:${trade.symbol}`),
            redis.get(`atr:${trade.symbol}`)
          ]);

          const entryPrice = parseFloat(order.entryPrice) || 0;
          const direction = order.direction || 'buy';
          
          let pnl = 0;
          if (entryPrice > 0 && currentPrice > 0) {
            pnl = direction === 'buy' 
              ? ((currentPrice - entryPrice) / entryPrice) * 100 
              : ((entryPrice - currentPrice) / entryPrice) * 100;
          }

          result.push({
            ...trade,
            ...order,
            currentPrice,
            pnl,
            target: signalTarget ? parseFloat(signalTarget) : null,
            stopLoss: trailingSL ? parseFloat(trailingSL) : (signalSL ? parseFloat(signalSL) : null),
            atr: atr ? parseFloat(atr) : null,
            timeOpen: Date.now() - (trade.openedAt || Date.now()),
            direction
          });
        } catch (e) {}
      }
      return result;
    };

    return {
      paper: await parseTrades(paperRaw, 'paper'),
      live: await parseTrades(liveRaw, 'live')
    };
  } catch (err) {
    return { paper: [], live: [] };
  }
}

async function getTradeHistory() {
  try {
    const [paperRaw, liveRaw] = await Promise.all([
      redis.lrange('audit:trade_history:paper', 0, 499),
      redis.lrange('audit:trade_history:live', 0, 499)
    ]);
    return {
      paper: paperRaw.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean),
      live: liveRaw.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean)
    };
  } catch {
    return { paper: [], live: [] };
  }
}

async function getVolatilityData() {
  try {
    const atrKeys = await redis.keys('atr:*');
    const volatilityData = new Map();
    
    for (const key of atrKeys) {
      const symbol = key.replace('atr:', '');
      const [atr, price, regimeData, hotScore] = await Promise.all([
        redis.get(key),
        redis.get(`current_price:${symbol}`),
        redis.hget('volatility:regime', symbol),
        redis.get(`hotscore:${symbol}`)
      ]);

      const atrVal = parseFloat(atr) || 0;
      const priceVal = parseFloat(price) || 0;
      const hotVal = parseFloat(hotScore) || 0;
      
      let regime = {};
      try { regime = regimeData ? JSON.parse(regimeData) : {}; } catch {}
      
      if (priceVal > 0) {
        volatilityData.set(symbol, {
          atr: atrVal,
          atrPct: (atrVal / priceVal) * 100,
          price: priceVal,
          hotScore: hotVal,
          regime: regime.newRegime || 'UNKNOWN',
          realizedVol: regime.realizedVol || 0,
          bbWidth: regime.bbWidth || 0
        });
      }
    }
    return volatilityData;
  } catch {
    return new Map();
  }
}

function calculateCronobiologia(history) {
  const allTrades = [...history.paper, ...history.live];
  const hourlyStats = new Map();
  const symbolStats = new Map();

  for (const trade of allTrades) {
    if (!trade.entryTime) continue;
    const hour = new Date(trade.entryTime).getUTCHours();
    const symbol = trade.symbol;
    const pnl = parseFloat(trade.pnl) || 0;
    const duration = parseFloat(trade.durationMinutes) || 0;

    if (!hourlyStats.has(hour)) hourlyStats.set(hour, { count: 0, wins: 0, totalPnl: 0, totalDuration: 0 });
    const hourData = hourlyStats.get(hour);
    hourData.count++;
    if (pnl > 0) hourData.wins++;
    hourData.totalPnl += pnl;
    hourData.totalDuration += duration;

    if (!symbolStats.has(symbol)) symbolStats.set(symbol, { count: 0, wins: 0, totalPnl: 0, totalDuration: 0, hours: new Set() });
    const symData = symbolStats.get(symbol);
    symData.count++;
    symData.hours.add(hour);
    if (pnl > 0) symData.wins++;
    symData.totalPnl += pnl;
    symData.totalDuration += duration;
  }

  for (const [hour, data] of hourlyStats) {
    data.winRate = data.count > 0 ? (data.wins / data.count) * 100 : 0;
    data.avgDuration = data.count > 0 ? data.totalDuration / data.count : 0;
  }

  for (const [symbol, data] of symbolStats) {
    data.winRate = data.count > 0 ? (data.wins / data.count) * 100 : 0;
    data.avgDuration = data.count > 0 ? data.totalDuration / data.count : 0;
    data.hours = Array.from(data.hours).sort((a, b) => a - b);
  }

  return { hourlyStats, symbolStats };
}

function calculateAdvancedMetrics(history) {
  const allTrades = [...history.paper, ...history.live]
    .filter(t => t.pnl !== undefined && t.entryTime)
    .sort((a, b) => (a.entryTime || 0) - (b.entryTime || 0));

  if (allTrades.length < 2) {
    return { sharpeRatio: 0, maxDrawdown: 0, winStreak: 0, lossStreak: 0, totalTrades: allTrades.length };
  }

  const returns = allTrades.map(t => parseFloat(t.pnl) || 0);
  const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  
  const variance = returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / returns.length;
  const stdDev = Math.sqrt(variance);
  
  const riskFreeRate = 0.02 / 100;
  const annualizedReturn = meanReturn * 252;
  const annualizedStdDev = stdDev * Math.sqrt(252);
  const sharpeRatio = annualizedStdDev > 0 ? (annualizedReturn - riskFreeRate) / annualizedStdDev : 0;

  let peak = 0;
  let maxDrawdown = 0;
  let cumulative = 0;
  for (const ret of returns) {
    cumulative += ret;
    if (cumulative > peak) peak = cumulative;
    const drawdown = peak - cumulative;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
  }

  let winStreak = 0;
  let lossStreak = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;
  for (const ret of returns) {
    if (ret > 0) {
      currentWinStreak++;
      currentLossStreak = 0;
      if (currentWinStreak > winStreak) winStreak = currentWinStreak;
    } else {
      currentLossStreak++;
      currentWinStreak = 0;
      if (currentLossStreak > lossStreak) lossStreak = currentLossStreak;
    }
  }

  return {
    sharpeRatio: sharpeRatio || 0,
    maxDrawdown: maxDrawdown || 0,
    winStreak: winStreak || 0,
    lossStreak: lossStreak || 0,
    totalTrades: allTrades.length,
    avgReturn: meanReturn || 0,
    totalPnL: returns.reduce((a, b) => a + b, 0) || 0
  };
}

function formatMemory(bytes) {
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function formatTimeOpen(ms) {
  const mins = Math.floor(ms / 60000);
  const hours = Math.floor(mins / 60);
  return hours > 0 ? `${hours}h ${mins % 60}m` : `${mins}m`;
}

function renderControlGrid(pm2, sys, redisLatency) {
  const memPct = sys.memPercent;
  const redisPct = Math.min(100, (redisLatency / 100) * 100);
  
  const table = new Table({
    head: [CLR.header(' METRIC '), CLR.header(' VALUE '), CLR.header(' STATUS ')],
    colWidths: [20, 25, 30],
    style: { head: [], border: [] }
  });
  
  table.push([
    CLR.accent('PM2 Processes'),
    `${pm2.online}/${pm2.total} online`,
    pm2.online > 0 ? CLR.profit('● ONLINE') : CLR.loss('○ OFFLINE')
  ]);
  table.push([
    CLR.accent('RAM Usage'),
    CLR.white(formatMemory(sys.usedMem) + ' / ' + formatMemory(sys.totalMem)),
    memPct > 80 ? CLR.loss(`${memPct.toFixed(1)}%`) : memPct > 60 ? CLR.warn(`${memPct.toFixed(1)}%`) : CLR.profit(`${memPct.toFixed(1)}%`)
  ]);
  table.push([
    CLR.accent('Redis Latency'),
    redisLatency >= 0 ? `${redisLatency}ms` : 'ERR',
    redisLatency < 50 ? CLR.profit('EXCELLENT') : redisLatency < 100 ? CLR.warn('OK') : CLR.loss('SLOW')
  ]);
  
  return table;
}

function renderRadarTable(trades, cronobiologia) {
  const allTrades = [...trades.live.map(t => ({ ...t, mode: 'LIVE' })), ...trades.paper.map(t => ({ ...t, mode: 'PAPER' }))];
  const { symbolStats } = cronobiologia;
  
  const table = new Table({
    head: [
      CLR.header(' SYMBOL '), CLR.header(' MODE '), CLR.header(' DIR '), CLR.header(' ENTRY '),
      CLR.header(' CURRENT '), CLR.header(' PnL% '), CLR.header(' TARGET '), CLR.header(' SL '),
      CLR.header(' OPENED UTC '), CLR.header(' ELAPSED '), CLR.header(' ETA ')
    ],
    colWidths: [10, 7, 5, 11, 11, 9, 11, 11, 12, 8, 14],
    style: { head: [], border: [], 'padding-left': 1, 'padding-right': 1 }
  });

  for (const trade of allTrades) {
    const pnl = trade.pnl || 0;
    const pnlStr = pnl >= 0 ? CLR.profit(`+${pnl.toFixed(2)}%`) : CLR.loss(`${pnl.toFixed(2)}%`);
    const targetStr = trade.target ? CLR.accent('$' + trade.target.toFixed(4)) : CLR.dim('-');
    const slStr = trade.stopLoss ? CLR.warn('$' + trade.stopLoss.toFixed(4)) : CLR.dim('-');
    const modeStr = trade.mode === 'LIVE' ? CLR.profit('LIVE') : CLR.orange('PAPER');
    const dirStr = (trade.direction || trade.side || '-') === 'buy' ? CLR.profit('▲') : CLR.loss('▼');
    
    // ━━ CORRECCIÓN 2: Fechas exactas UTC y tiempo transcurrido ━━
    const openedAtMs = trade.openedAt || trade.timestamp || Date.now();
    const openedUTC = format(new Date(openedAtMs), 'HH:mm:ss');
    const elapsedStr = formatTimeOpen(trade.timeOpen || (Date.now() - openedAtMs));
    
    // ━━ CORRECCIÓN 3: ETA basado en velocidad ATR (no hardcodeado) ━━
    const symData = symbolStats.get(trade.symbol);
    let etaStr;
    if (symData && symData.count >= 3) {
      // Datos históricos suficientes → usar STT promedio del símbolo
      const avgMin = Math.round(symData.avgDuration * 0.5);
      const avgMax = Math.round(symData.avgDuration * 1.5);
      etaStr = CLR.profit(`${avgMin}-${avgMax}m`);
    } else if (trade.atr && trade.entryPrice && trade.target) {
      // Sin historial suficiente → cálculo basado en velocidad ATR
      const distanceToTarget = Math.abs(trade.target - trade.entryPrice);
      const atrPerMinute = trade.atr / 15; // ATR es por vela de 15min
      const estimatedMinutes = atrPerMinute > 0 ? Math.round(distanceToTarget / atrPerMinute) : 0;
      const etaMin = Math.max(1, Math.round(estimatedMinutes * 0.6));
      const etaMax = Math.round(estimatedMinutes * 1.4);
      etaStr = CLR.warn(`~${etaMin}-${etaMax}m`);
    } else {
      etaStr = CLR.dim('[Recopilando...]');
    }
    
    table.push([
      CLR.white(trade.symbol),
      modeStr,
      dirStr,
      trade.entryPrice ? trade.entryPrice.toFixed(4) : '-',
      trade.currentPrice ? trade.currentPrice.toFixed(4) : '-',
      pnlStr,
      targetStr,
      slStr,
      CLR.alpha(openedUTC),
      CLR.white(elapsedStr),
      etaStr
    ]);
  }

  if (allTrades.length === 0) {
    table.push([CLR.dim('No active trades'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-'), CLR.dim('-')]);
  }

  return table;
}

function renderBacktestSection(cronobiologia) {
  const { hourlyStats, symbolStats } = cronobiologia;
  let content = '';
  
  content += CLR.purple('┌─────────────────────────────────────────────────────────────────────┐') + '\n';
  content += CLR.purple('│') + CLR.purple(' 🧬 CRONOBIOLOGÍA HORARIA (UTC) ') + CLR.purple('│') + '\n';
  content += CLR.purple('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  
  // ━━ CORRECCIÓN 1: Fallback graceful cuando no hay datos ━━
  if (hourlyStats.size === 0) {
    content += CLR.dim('  ⏸️  [Recopilando datos históricos...]') + '\n';
    content += CLR.dim('  El motor predictivo necesita al menos 20 operaciones') + '\n';
    content += CLR.dim('  para calcular patrones de cronobiología.') + '\n';
  } else {
    const sortedHours = Array.from(hourlyStats.keys()).sort((a, b) => a - b).slice(0, 6);
    for (const hour of sortedHours) {
      const data = hourlyStats.get(hour);
      const winRateStr = data.winRate >= 50 ? `+${data.winRate.toFixed(1)}%` : `${data.winRate.toFixed(1)}%`;
      const winStr = data.winRate >= 50 ? CLR.profit(winRateStr) : CLR.loss(winRateStr);
      const hourStr = String(hour).padStart(2, '0') + ':00';
      content += CLR.accent('  UTC ' + hourStr) + ' | Trades: ' + CLR.white(data.count) + ' | WinRate: ' + winStr + ' | Avg: ' + CLR.white(data.avgDuration.toFixed(0)) + 'm\n';
    }
  }
  
  content += CLR.purple('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  content += CLR.purple('│') + CLR.purple(' ⚡ TOP ACTIVOS POR STT ') + CLR.purple('│') + '\n';
  content += CLR.purple('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  
  // ━━ CORRECCIÓN 1: Fallback graceful cuando no hay datos ━━
  if (symbolStats.size === 0) {
    content += CLR.dim('  ⏸️  [Recopilando datos históricos...]') + '\n';
    content += CLR.dim('  Las estadísticas por activo aparecerán cuando') + '\n';
    content += CLR.dim('  el RiskManager cierre suficientes operaciones.') + '\n';
  } else {
    const topSymbols = Array.from(symbolStats.entries())
      .sort((a, b) => a[1].avgDuration - b[1].avgDuration)
      .slice(0, 5);
    
    for (const [symbol, data] of topSymbols) {
      const winRateStr = data.winRate >= 50 ? `+${data.winRate.toFixed(1)}%` : `${data.winRate.toFixed(1)}%`;
      const winStr = data.winRate >= 50 ? CLR.profit(winRateStr) : CLR.loss(winRateStr);
      const hoursStr = data.hours.slice(0, 4).map(h => String(h).padStart(2, '0')).join(',');
      content += CLR.white('  ' + symbol) + ' | STT: ' + CLR.accent(data.avgDuration.toFixed(0)) + 'm | Win: ' + winStr + ' | Hours: ' + CLR.orange(hoursStr) + '\n';
    }
  }
  
  content += CLR.purple('└─────────────────────────────────────────────────────────────────────┘');
  
  return content;
}

function renderOracleSection(trades, volatility, cronobiologia) {
  const projections = [];
  const allActive = [...trades.live, ...trades.paper];
  const { symbolStats } = cronobiologia;
  
  for (const trade of allActive) {
    const symData = symbolStats.get(trade.symbol);
    const atrData = volatility.get(trade.symbol);
    
    // ━━ CORRECCIÓN 3: Cálculo de ETA basado en datos reales o velocidad ATR ━━
    let etaMin, etaMax, confidence;
    
    if (symData && symData.count >= 5) {
      // Datos históricos suficientes → usar STT promedio real
      etaMin = Math.round(symData.avgDuration * 0.5);
      etaMax = Math.round(symData.avgDuration * 1.5);
      confidence = Math.min(95, 50 + symData.count * 5); // Más trades = más confianza
    } else if (symData && symData.count >= 3) {
      etaMin = Math.round(symData.avgDuration * 0.6);
      etaMax = Math.round(symData.avgDuration * 1.4);
      confidence = Math.min(70, 30 + symData.count * 10);
    } else if (trade.atr && trade.entryPrice && trade.target && trade.atr > 0) {
      // Sin historial suficiente → cálculo basado en velocidad ATR pura
      const distanceToTarget = Math.abs(trade.target - trade.entryPrice);
      const atrPerMinute = trade.atr / 15; // ATR es por vela de 15min
      const estimatedMinutes = atrPerMinute > 0 ? distanceToTarget / atrPerMinute : 0;
      etaMin = Math.max(1, Math.round(estimatedMinutes * 0.6));
      etaMax = Math.round(estimatedMinutes * 1.4);
      confidence = 25; // Baja confianza, solo estimación ATR
    } else {
      etaMin = null;
      etaMax = null;
      confidence = null;
    }

    const targetPnl = trade.target && trade.entryPrice ? Math.abs(trade.target - trade.entryPrice) / trade.entryPrice * 100 : 0;
    const currentPnl = trade.pnl || 0;
    
    const progress = targetPnl > 0 ? Math.min(100, (Math.abs(currentPnl) / targetPnl) * 100) : 0;
    const barWidth = 15;
    const filled = Math.round((progress / 100) * barWidth);
    const bar = '█'.repeat(filled) + '░'.repeat(barWidth - filled);
    
    projections.push({ trade, currentPnl, targetPnl, progress, bar, etaMin, etaMax, confidence, symData });
  }
  
  let content = '';
  content += CLR.orange('┌─────────────────────────────────────────────────────────────────────┐') + '\n';
  content += CLR.orange('│') + CLR.header(' 🔮 PROYECCIÓN DEL ORÁCULO ') + CLR.orange('│') + '\n';
  content += CLR.orange('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  
  if (projections.length === 0) {
    content += CLR.dim('  ⏸️  Sin operaciones activas para proyectar') + '\n';
  } else {
    for (const proj of projections) {
      const pnlStr = proj.currentPnl >= 0 ? CLR.profit(`${proj.currentPnl.toFixed(2)}%`) : CLR.loss(`${proj.currentPnl.toFixed(2)}%`);
      
      // ━━ CORRECCIÓN 1: Confianza real, jamás undefined% ━━
      let confStr;
      if (proj.confidence === null) {
        confStr = CLR.dim('[Recopilando datos...]');
      } else if (proj.confidence >= 70) {
        confStr = CLR.profit(`${proj.confidence}%`);
      } else if (proj.confidence >= 50) {
        confStr = CLR.warn(`${proj.confidence}%`);
      } else {
        confStr = CLR.loss(`${proj.confidence}%`);
      }
      
      // ━━ Ventana de tiempo: real o basada en ATR ━━
      let windowStr;
      if (proj.etaMin !== null && proj.etaMax !== null) {
        windowStr = CLR.accent(`${proj.etaMin}-${proj.etaMax} min`);
      } else {
        windowStr = CLR.dim('[Recopilando datos...]');
      }
      
      const modeLabel = proj.trade.executorMode === 'LIVE' ? CLR.profit('[LIVE]') : CLR.orange('[PAPER]');
      const symInfo = proj.symData ? CLR.dim(` (${proj.symData.count} trades hist.)`) : '';
      
      content += CLR.white(`  ${proj.trade.symbol}`) + ` ${modeLabel}${symInfo}\n`;
      content += `    PnL: ${pnlStr} → Target: ${CLR.accent(proj.targetPnl.toFixed(2))}%\n`;
      content += `    Progress: [${proj.bar}] ${proj.progress.toFixed(0)}%\n`;
      content += `    Window: ${windowStr} | Conf: ${confStr}\n`;
      content += CLR.orange('├─────────────────────────────────────────────────────────────────────┤') + '\n';
    }
  }
  
  content += CLR.orange('└─────────────────────────────────────────────────────────────────────┘');
  
  return content;
}

function renderVolatilityChart(volatility) {
  const data = Array.from(volatility.values())
    .sort((a, b) => b.atrPct - a.atrPct)
    .slice(0, 10);
  
  let content = '';
  content += CLR.accent('┌─────────────────────────────────────────────────────────────────────┐') + '\n';
  content += CLR.accent('│') + CLR.purple(' 📈 TOP 10 VOLATILITY (ATR %) ') + CLR.accent('│') + '\n';
  content += CLR.accent('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  
  for (const v of data) {
    const barWidth = 30;
    const filled = Math.round((v.atrPct / (data[0]?.atrPct || 1)) * barWidth);
    const bar = '▓'.repeat(filled) + '░'.repeat(barWidth - filled);
    const atrStr = v.atrPct > 5 ? CLR.loss(v.atrPct.toFixed(2) + '%') : CLR.profit(v.atrPct.toFixed(2) + '%');
    const symbol = Array.from(volatility.entries()).find(([, val]) => val === v)?.[0] || '?';
    content += CLR.white('  ' + symbol.padEnd(8)) + ' ' + atrStr + ' | ' + bar + '\n';
  }
  
  content += CLR.accent('└─────────────────────────────────────────────────────────────────────┘');
  
  return content;
}

function renderAdvancedMetrics(metrics) {
  if (!metrics.totalTrades || metrics.totalTrades < 2) {
    return '';
  }

  const sharpeStr = metrics.sharpeRatio >= 2 ? CLR.profit(metrics.sharpeRatio.toFixed(2)) : 
                  metrics.sharpeRatio >= 1 ? CLR.warn(metrics.sharpeRatio.toFixed(2)) : 
                  CLR.dim(metrics.sharpeRatio.toFixed(2));
  
  const drawdownStr = metrics.maxDrawdown > 10 ? CLR.loss('-' + metrics.maxDrawdown.toFixed(2) + '%') : 
                    metrics.maxDrawdown > 5 ? CLR.warn('-' + metrics.maxDrawdown.toFixed(2) + '%') : 
                    CLR.profit('-' + metrics.maxDrawdown.toFixed(2) + '%');
  
  const winStreakStr = metrics.winStreak >= 3 ? CLR.profit('🔥 ' + metrics.winStreak) : CLR.dim('0');
  const lossStreakStr = metrics.lossStreak >= 3 ? CLR.loss('⚠️ ' + metrics.lossStreak) : CLR.dim('0');
  
  const totalPnLStr = metrics.totalPnL >= 0 ? CLR.profit('+' + metrics.totalPnL.toFixed(2) + '%') : 
                     CLR.loss(metrics.totalPnL.toFixed(2) + '%');
  
  let content = '';
  content += CLR.accent('┌─────────────────────────────────────────────────────────────────────┐') + '\n';
  content += CLR.accent('│') + CLR.purple(' 📊 MÉTRICAS AVANZADAS (Historial) ') + CLR.accent('│') + '\n';
  content += CLR.accent('├─────────────────────────────────────────────────────────────────────┤') + '\n';
  content += CLR.accent('│') + CLR.white('  Trades: ' + metrics.totalTrades + ' | Total PnL: ' + totalPnLStr + CLR.accent('                     │')) + '\n';
  content += CLR.accent('│') + CLR.white('  Sharpe: ' + sharpeStr + ' | Drawdown: ' + drawdownStr + CLR.accent('                  │')) + '\n';
  content += CLR.accent('│') + CLR.white('  Win Streak: ' + winStreakStr + ' | Loss Streak: ' + lossStreakStr + CLR.accent('            │')) + '\n';
  content += CLR.accent('└─────────────────────────────────────────────────────────────────────┘');
  
return content;
}

async function render() {
  try {
    await redis.connect().catch(() => {});
    
    const [pm2, sys, redisLatency, trades, history, volatility] = await Promise.all([
      getPM2Status(),
      getSystemMetrics(),
      getRedisLatency(),
      getOpenTrades(),
      getTradeHistory(),
      getVolatilityData()
    ]);

    const cronobiologia = calculateCronobiologia(history);
    const advancedMetrics = calculateAdvancedMetrics(history);
    const now = format(new Date(), 'yyyy-MM-dd HH:mm:ss') + ' UTC';
    const totalTrades = trades.paper.length + trades.live.length;
    const livePnl = trades.live.reduce((acc, t) => acc + (t.pnl || 0), 0);
    const paperPnl = trades.paper.reduce((acc, t) => acc + (t.pnl || 0), 0);

    process.stdout.write('\x1Bc');

    console.log(CLR.border('╔══════════════════════════════════════════════════════════════════════════╗'));
    console.log(CLR.border('║') + CLR.header(' ⚔️  ETHERAI QUANTUM ORACLE DASHBOARD v4.0                      ') + CLR.border('║'));
    const livePnlStr = livePnl >= 0 ? '+' + livePnl.toFixed(2) : '' + livePnl.toFixed(2);
    const paperPnlStr = paperPnl >= 0 ? '+' + paperPnl.toFixed(2) : '' + paperPnl.toFixed(2);
    const livePnlColored = livePnl >= 0 ? CLR.profit(livePnlStr) : CLR.loss(livePnlStr);
    const paperPnlColored = paperPnl >= 0 ? CLR.profit(paperPnlStr) : CLR.loss(paperPnlStr);
    const maxTrades = 5;
    const openSlots = Math.max(0, maxTrades - totalTrades);
    const slotsDisplay = totalTrades >= maxTrades ? CLR.loss(openSlots.toString()) : (openSlots <= 1 ? CLR.profit(openSlots.toString()) : openSlots.toString());
    console.log(CLR.border('║') + CLR.dim('  ' + now + ' | Trades: ' + slotsDisplay + '/' + maxTrades + ' | LIVE: ') + livePnlColored + ' | PAPER: ' + paperPnlColored + '  ' + CLR.border('║'));
    console.log(CLR.border('╚══════════════════════════════════════════════════════════════════════════════════╝'));

    console.log(CLR.border('╔══════════════════════════════════════════════════════════════════════════╗'));
    console.log(CLR.border('║') + CLR.header(' 🎛️  GRID DE CONTROL — SALUD DEL DREADNOUGHT                         ') + CLR.border('║'));
    console.log(renderControlGrid(pm2, sys, redisLatency).toString());
    console.log(CLR.border('╚══════════════════════════════════════════════════════════════════════════╝'));

    console.log(CLR.border('╔══════════════════════════════════════════════════════════════════════════╗'));
    console.log(CLR.border('║') + CLR.header(' 🎯 RADAR TÁCTICO — OPERACIONES VIVAS                           ') + CLR.border('║'));
    console.log(renderRadarTable(trades, cronobiologia).toString());
    console.log(CLR.border('╚══════════════════════════════════════════════════════════════════════════╝'));

    console.log(renderBacktestSection(cronobiologia));
    console.log('');
    console.log(renderAdvancedMetrics(advancedMetrics));
    console.log('');
    console.log(renderOracleSection(trades, volatility, cronobiologia));
    console.log('');
    console.log(renderVolatilityChart(volatility));

    console.log(CLR.dim(`\n  Próxima actualización en ${REFRESH_INTERVAL/1000}s... (Ctrl+C para salir)`));
    
  } catch (err) {
    console.error(CLR.loss(`[ORACLE] Error: ${err.message}`));
  }
}

async function main() {
  try {
    await redis.connect();
    console.log(CLR.accent('[ORACLE] Conectado a Redis'));
  } catch (err) {
    console.error(CLR.loss(`[ORACLE] Error conectando: ${err.message}`));
  }

  await render();
  
  const interval = setInterval(render, REFRESH_INTERVAL);
  
  process.on('SIGINT', async () => {
    clearInterval(interval);
    await redis.quit().catch(() => {});
    console.log(CLR.dim('\n[ORACLE] Dashboard cerrado.'));
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    clearInterval(interval);
    await redis.quit().catch(() => {});
    process.exit(0);
  });
}

main().catch(err => {
  console.error(CLR.loss(`[ORACLE] Fatal: ${err.message}`));
  process.exit(1);
});