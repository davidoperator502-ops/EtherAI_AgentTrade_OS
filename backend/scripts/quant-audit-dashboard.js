#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  ETHERAI QUANT AUDIT DASHBOARD v1.0                                ║
// ║  Panel de Auditoría Forense — Veracidad, Efectividad, Cronobiología ║
// ║  Actualización: cada 10 segundos | Diseño oscuro táctico           ║
// ╚══════════════════════════════════════════════════════════════════════╝

import Redis from 'ioredis';
import Table from 'cli-table3';
import chalk from 'chalk';
import { formatDistanceToNow, format } from 'date-fns';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
  connectTimeout: 10000
});

// ━━ Configuración Visual ━━
const CLR = {
  bg:        chalk.bgHex('#0a0a0f'),
  header:    chalk.hex('#00ff9f').bold,
  accent:    chalk.hex('#00c8ff'),
  profit:    chalk.hex('#00ff88').bold,
  loss:      chalk.hex('#ff3355').bold,
  warn:      chalk.hex('#ffaa00').bold,
  dim:       chalk.hex('#555577'),
  muted:     chalk.hex('#3a3a5c'),
  border:    chalk.hex('#1a1a2e'),
  white:     chalk.hex('#e0e0f0'),
  alpha:     chalk.hex('#8888aa'),
  mismatch:  chalk.hex('#ff2222').bgHex('#1a0000').bold,
  aligned:   chalk.hex('#00ff88').bgHex('#001a0a'),
};

const REFRESH_INTERVAL = 10000; // 10 segundos
const TOP_VOLATILE = 8;

// ━━ Funciones de Datos ━━

async function getTradeHistory() {
  const paper = await redis.lrange('audit:trade_history:paper', 0, 9);
  const live = await redis.lrange('audit:trade_history:live', 0, 9);
  return {
    paper: paper.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean),
    live: live.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean),
  };
}

async function getActiveTrades() {
  const paperRaw = await redis.smembers('executor:paper:open_trades');
  const liveRaw = await redis.smembers('executor:live:open_trades');
  const paper = paperRaw.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean);
  const live = liveRaw.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean);
  return { paper, live };
}

async function getVolatileAssets() {
  const atrKeys = await redis.keys('atr:*');
  const priceKeys = await redis.keys('current_price:*');
  
  // Mapa de precios actuales
  const priceMap = {};
  for (const key of priceKeys) {
    const symbol = key.replace('current_price:', '');
    const price = parseFloat(await redis.get(key));
    if (!isNaN(price) && price > 0) priceMap[symbol] = price;
  }

  // Mapa de direcciones
  const dirMap = {};
  const dirKeys = await redis.keys('signal_direction:*');
  for (const key of dirKeys) {
    const symbol = key.replace('signal_direction:', '');
    dirMap[symbol] = await redis.get(key);
  }

  // Mapa de hotScore
  const hotMap = {};
  const hotKeys = await redis.keys('hotscore:*');
  for (const key of hotKeys) {
    const symbol = key.replace('hotscore:', '');
    const raw = await redis.get(key);
    hotMap[symbol] = parseFloat(raw) || 0;
  }

  // Calcular volatilidad relativa
  const assets = [];
  for (const key of atrKeys) {
    const symbol = key.replace('atr:', '');
    const atrRaw = await redis.get(key);
    const atr = parseFloat(atrRaw);
    const price = priceMap[symbol];
    
    if (!isNaN(atr) && atr > 0 && price && !isNaN(price) && price > 0) {
      const atrPct = (atr / price) * 100; // ATR como porcentaje del precio
      assets.push({
        symbol,
        atr,
        price,
        atrPct,
        direction: dirMap[symbol] || '—',
        hotScore: hotMap[symbol] || 0,
      });
    }
  }

  // Ordenar por volatilidad relativa (ATR %)
  assets.sort((a, b) => b.atrPct - a.atrPct);
  return assets.slice(0, TOP_VOLATILE);
}

async function getCapital() {
  const paper = parseFloat(await redis.get('executor:paper:capital')) || 100;
  const live = parseFloat(await redis.get('executor:live:capital')) || 100;
  return { paper, live };
}

async function getMetrics() {
  const raw = await redis.get('metrics:trailing');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// ━━ Renderizado ━━

function renderModule1(trades) {
  const table = new Table({
    head: [
      CLR.header('  ACTIVO  '),
      CLR.header(' MODO '),
      CLR.header('  APERTURA  '),
      CLR.header('   CIERRE   '),
      CLR.header('  DURACIÓN  '),
      CLR.header(' PnL% '),
      CLR.header('    GATILLO    '),
    ],
    colWidths: [12, 7, 13, 13, 12, 9, 17],
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
    chars: {
      'top': '─', 'top-mid': '┬', 'top-left': '╭', 'top-right': '╮',
      'bottom': '─', 'bottom-mid': '┴', 'bottom-left': '╰', 'bottom-right': '╯',
      'left': '│', 'left-mid': '├', 'mid': '─', 'mid-mid': '┼',
      'right': '│', 'right-mid': '┤', 'middle': '│',
    },
  });

  const allTrades = [...trades.paper, ...trades.live]
    .sort((a, b) => (b.exitTime || 0) - (a.exitTime || 0))
    .slice(0, 10);

  if (allTrades.length === 0) {
    table.push([
      CLR.dim('—'), CLR.dim('—'), CLR.dim('—'), CLR.dim('—'),
      CLR.dim('—'), CLR.dim('—'), CLR.dim('Sin datos forenses')
    ]);
    return table;
  }

  for (const t of allTrades) {
    const pnl = parseFloat(t.pnl) || 0;
    const pnlStr = pnl >= 0 
      ? CLR.profit(`+${pnl.toFixed(2)}%`) 
      : CLR.loss(`${pnl.toFixed(2)}%`);
    
    const triggerIcons = {
      'TRAILING_STOP': '🐺 Trailing Stop',
      'STOP_LOSS': '💀 Stop Loss',
      'TAKE_PROFIT': '🎯 Take Profit',
      'MAX_RISK': '⚠️ Max Risk',
      'TIMEOUT': '⏰ Timeout',
    };
    const trigger = triggerIcons[t.trigger] || t.trigger || '—';
    
    const duration = t.durationMinutes 
      ? (parseFloat(t.durationMinutes) >= 60 
        ? `${(parseFloat(t.durationMinutes) / 60).toFixed(1)}h` 
        : `${parseFloat(t.durationMinutes).toFixed(0)}m`)
      : '—';

    const entryTime = t.entryTime 
      ? format(new Date(t.entryTime), 'HH:mm:ss') 
      : '—';
    const exitTime = t.exitTime 
      ? format(new Date(t.exitTime), 'HH:mm:ss')
      : '—';

    table.push([
      CLR.white(t.symbol || '—'),
      CLR.accent((t.mode || '—').padEnd(5)),
      CLR.alpha(entryTime),
      CLR.alpha(exitTime),
      CLR.white(duration),
      pnlStr,
      trigger,
    ]);
  }

  return table;
}

function renderModule2(volatileAssets) {
  const table = new Table({
    head: [
      CLR.header('#'),
      CLR.header('  ACTIVO  '),
      CLR.header('  ATR  '),
      CLR.header(' ATR% '),
      CLR.header('  PRECIO  '),
      CLR.header(' DIR '),
      CLR.header('HOT'),
    ],
    colWidths: [4, 12, 11, 8, 13, 6, 5],
    style: {
      head: [], border: [], 'padding-left': 1, 'padding-right': 1,
    },
    chars: {
      'top': '─', 'top-mid': '┬', 'top-left': '╭', 'top-right': '╮',
      'bottom': '─', 'bottom-mid': '┴', 'bottom-left': '╰', 'bottom-right': '╯',
      'left': '│', 'left-mid': '├', 'mid': '─', 'mid-mid': '┼',
      'right': '│', 'right-mid': '┤', 'middle': '│',
    },
  });

  volatileAssets.forEach((a, i) => {
    const dirIcon = a.direction === 'buy' ? '🟢' : a.direction === 'sell' ? '🔴' : '⚫';
    const hotBar = a.hotScore > 70 ? '🔥' : a.hotScore > 40 ? '⚡' : '❄️';
    
    table.push([
      CLR.alpha(`${i + 1}`),
      CLR.white(a.symbol),
      CLR.accent(a.atr.toFixed(4)),
      a.atrPct > 5 ? CLR.loss(`${a.atrPct.toFixed(1)}%`) : CLR.profit(`${a.atrPct.toFixed(1)}%`),
      CLR.white(`$${a.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`),
      dirIcon,
      hotBar,
    ]);
  });

  if (volatileAssets.length === 0) {
    table.push([CLR.dim('—'), CLR.dim('Sin datos de volatilidad'), '—', '—', '—', '—', '—']);
  }

  return table;
}

function renderModule3(activeTrades, volatileAssets) {
  const volatileSymbols = new Set(volatileAssets.slice(0, 5).map(a => a.symbol));
  const allActive = [...activeTrades.paper, ...activeTrades.live];
  
  const table = new Table({
    head: [
      CLR.header('  ACTIVO  '),
      CLR.header(' MODO '),
      CLR.header(' EN TOP-5 VOLÁTIL? '),
      CLR.header(' ALINEACIÓN '),
    ],
    colWidths: [12, 7, 20, 16],
    style: {
      head: [], border: [], 'padding-left': 1, 'padding-right': 1,
    },
    chars: {
      'top': '─', 'top-mid': '┬', 'top-left': '╭', 'top-right': '╮',
      'bottom': '─', 'bottom-mid': '┴', 'bottom-left': '╰', 'bottom-right': '╯',
      'left': '│', 'left-mid': '├', 'mid': '─', 'mid-mid': '┼',
      'right': '│', 'right-mid': '┤', 'middle': '│',
    },
  });

  let mismatchCount = 0;

  for (const t of allActive) {
    const isVolatile = volatileSymbols.has(t.symbol);
    const alignment = isVolatile
      ? CLR.aligned('  ✅ ALINEADO  ')
      : CLR.mismatch('  ⚠️ MISMATCH  ');
    
    if (!isVolatile) mismatchCount++;

    table.push([
      CLR.white(t.symbol || '—'),
      CLR.accent((t.executorMode || '—').padEnd(5)),
      isVolatile ? CLR.profit('  SÍ — Alta volatilidad') : CLR.loss('  NO — Baja volatilidad'),
      alignment,
    ]);
  }

  if (allActive.length === 0) {
    table.push([
      CLR.dim('—'), CLR.dim('—'), CLR.dim('Sin trades activos'), CLR.dim('—')
    ]);
  }

  return { table, mismatchCount, totalTrades: allActive.length };
}

function renderCapitalBar(capital) {
  const pnlPaper = capital.paper - 100;
  const pnlLive = capital.live - 100;
  const pnlPaperPct = ((capital.paper - 100) / 100 * 100).toFixed(2);
  const pnlLivePct = ((capital.live - 100) / 100 * 100).toFixed(2);

  const paperBar = pnlPaper >= 0 ? CLR.profit : CLR.loss;
  const liveBar = pnlLive >= 0 ? CLR.profit : CLR.loss;

  return [
    `  ${CLR.accent('PAPER')} $${capital.paper.toFixed(2)} ${paperBar(`(${pnlPaper >= 0 ? '+' : ''}${pnlPaperPct}%)`)}`,
    `  ${CLR.accent('LIVE ')} $${capital.live.toFixed(2)} ${liveBar(`(${pnlLive >= 0 ? '+' : ''}${pnlLivePct}%)`)}`,
  ].join('\n');
}

// ━━ Bucle Principal ━━

async function render() {
  try {
    await redis.connect().catch(() => {}); // ignora si ya está conectado
    
    const [trades,volatileAssets, activeTrades, capital, metrics] = await Promise.all([
      getTradeHistory(),
      getVolatileAssets(),
      getActiveTrades(),
      getCapital(),
      getMetrics(),
    ]);

    const { table: alignmentTable, mismatchCount, totalTrades } = renderModule3(activeTrades, volatileAssets);
    const now = format(new Date(), 'yyyy-MM-dd HH:mm:ss');

    // Limpiar pantalla
    process.stdout.write('\x1Bc');

    console.log(CLR.border('╔══════════════════════════════════════════════════════════════════════════╗'));
    console.log(CLR.border('║') + CLR.header('  ⚔️  ETHERAI QUANT AUDIT DASHBOARD v1.0                              ') + CLR.border('║'));
    console.log(CLR.border('║') + CLR.dim(`  ${now} UTC  |  Refresh: ${REFRESH_INTERVAL/1000}s                           `) + CLR.border('║'));
    console.log(CLR.border('╠══════════════════════════════════════════════════════════════════════════╣'));
    
    // Capital
    console.log(CLR.border('║') + CLR.header('  💰 CAPITAL Y PnL                                                      ') + CLR.border('║'));
    console.log(CLR.border('║') + '  ' + renderCapitalBar(capital) + CLR.border('║'));
    console.log(CLR.border('╠══════════════════════════════════════════════════════════════════════════╣'));

    // Módulo 1 — Trade Forensics
    console.log(CLR.border('║') + CLR.header('  🔬 MÓDULO 1: TRADE FORENSICS — Últimos Cierres Autónomos              ') + CLR.border('║'));
    console.log(renderModule1(trades).toString());
    console.log(CLR.border('╠══════════════════════════════════════════════════════════════════════════╣'));

    // Módulo 2 — Volatility Matrix
    console.log(CLR.border('║') + CLR.header('  🗺️  MÓDULO 2: VOLATILITY MATRIX — Ranking de Volatilidad              ') + CLR.border('║'));
    console.log(renderModule2(volatileAssets).toString());
    console.log(CLR.border('╠══════════════════════════════════════════════════════════════════════════╣'));

    // Módulo 3 — Alignment Check
    const mismatchAlert = mismatchCount > 0 
      ? CLR.mismatch(` ⚠️  ${mismatchCount}/${totalTrades} MISMATCH DETECTADO ⚠️`)
      : CLR.aligned(' ✅ TODOS ALINEADOS CON ALTA VOLATILIDAD');
    
    console.log(CLR.border('║') + CLR.header('  🎯 MÓDULO 3: ALIGNMENT CHECK — Trades vs Volatilidad                   ') + CLR.border('║'));
    console.log(alignmentTable.toString());
    console.log(CLR.border('║') + '  ' + mismatchAlert + '                                        ' + CLR.border('║'));
    console.log(CLR.border('╠══════════════════════════════════════════════════════════════════════════╣'));

    // Métricas del RiskManager
    if (metrics) {
      const winRate = metrics.totalTrades > 0 
        ? (metrics.winningTrades / metrics.totalTrades * 100).toFixed(1) 
        : '0.0';
      console.log(CLR.border('║') + CLR.header('  📊 MÉTRICAS RISK MANAGER                                               ') + CLR.border('║'));
      console.log(CLR.border('║') + `  Trades: ${CLR.white(metrics.totalTrades || 0)}  |  WinRate: ${parseFloat(winRate) >= 50 ? CLR.profit(`${winRate}%`) : CLR.loss(`${winRate}%`)}  |  PnL Total: ${metrics.totalPnL >= 0 ? CLR.profit(`+${(metrics.totalPnL || 0).toFixed(4)}`) : CLR.loss(`${(metrics.totalPnL || 0).toFixed(4)}`)}` + CLR.border('║'));
      
      if (metrics.byReason && Object.keys(metrics.byReason).length > 0) {
        const reasonStr = Object.entries(metrics.byReason)
          .map(([reason, data]) => `${reason}: ${data.count} (${data.pnl >= 0 ? '+' : ''}${(data.pnl || 0).toFixed(2)})`)
          .join('  |  ');
        console.log(CLR.border('║') + `  ${CLR.alpha(reasonStr)}` + CLR.border('║'));
      }
    }

    console.log(CLR.border('╚══════════════════════════════════════════════════════════════════════════╝'));
    console.log(CLR.dim(`  Próxima actualización en ${REFRESH_INTERVAL/1000}s... (Ctrl+C para salir)`));
    
  } catch (err) {
    console.error(CLR.loss(`[AUDIT] Error: ${err.message}`));
  }
}

// ━━ Main Loop ━━

async function main() {
  try {
    await redis.connect();
    console.log(CLR.accent('[AUDIT] Conectado a Redis'));
  } catch (err) {
    if (!err.message.includes('already')) {
      console.error(CLR.loss(`[AUDIT] Error conectando Redis: ${err.message}`));
    }
  }

  // Render inicial
  await render();

  // Bucle de actualización
  const interval = setInterval(render, REFRESH_INTERVAL);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    clearInterval(interval);
    await redis.quit().catch(() => {});
    console.log(CLR.dim('\n[AUDIT] Dashboard cerrado.'));
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    clearInterval(interval);
    await redis.quit().catch(() => {});
    process.exit(0);
  });
}

main().catch(err => {
  console.error(CLR.loss(`[AUDIT] Error fatal: ${err.message}`));
  process.exit(1);
});