#!/usr/bin/env node
/**
 * EtherAI AgentTrade OS v7.1 - QUANTUM LEDGER TERMINAL v5.0
 * Visor 100% desde Redis - SIN APIs externas
 * 
 * FEAUTRES v5.0:
 * - SHADOW MODE: Detecta isShadowTest/executionMode === 'SHADOW' → Magenta brillante
 * - Fricción:Columnas FEES y SLIPP en operaciones cerradas
 * - Kill List Definitiva: Solo símbolos que terminen en USDT
 * - Métricas separadas: PAPER vs SHADOW vs LIVE
 * - Timestamps con segundos: MM-DD HH:mm:ss
 */

import Redis from 'ioredis';
import Table from 'cli-table3';
import chalk from 'chalk';

// ============================================
// CONFIGURACIÓN
// ============================================
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const MAX_ROWS = 25;
const TOP_KILL_LIST = 5;

// ============================================
// UTILIDADES DE FORMATEO
// ============================================

function formatTimestamp(ts) {
  if (!ts) return 'N/A';
  const date = new Date(ts);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}:${ss}`;
}

function truncateId(id) {
  return id ? id.slice(-6) : 'N/A';
}

function formatDirection(side) {
  if (!side) return chalk.gray('N/A');
  const s = side.toUpperCase();
  if (s === 'BUY' || s === 'LONG') return chalk.green('LONG');
  if (s === 'SELL' || s === 'SHORT') return chalk.red('SHORT');
  return chalk.white(s);
}

/**
 * formatMode v5.0 - SHADOW MODE detection
 * Detecta: isShadowTest = true O executionMode === 'SHADOW'
 */
function formatMode(order) {
  // Detectar SHADOW MODE
  const isShadow = order.isShadowTest === true || 
                 order.executionMode === 'SHADOW' ||
                 order.mode === 'SHADOW';
  
  if (isShadow) {
    return chalk.magenta.bold('SHADOW');
  }
  
  // LIVE (Fuego Real)
  const mode = (order.executorMode || order.mode || 'UNKNOWN').toUpperCase();
  if (mode === 'LIVE') {
    return chalk.cyan.bold('LIVE ');
  }
  
  // PAPER (Simulación)
  if (mode === 'PAPER') {
    return chalk.gray('PAPER');
  }
  
  return chalk.white(mode);
}

/**
 * Determina el modo desde cualquier estructura de order/position
 */
function getOrderMode(order) {
  // SHADOW detection
  if (order.isShadowTest === true || 
      order.executionMode === 'SHADOW' ||
      order.mode === 'SHADOW') {
    return 'SHADOW';
  }
  
  const mode = (order.executorMode || order.mode || 'UNKNOWN').toUpperCase();
  if (mode === 'LIVE') return 'LIVE';
  if (mode === 'PAPER') return 'PAPER';
  return 'UNKNOWN';
}

function formatPnL(value, isPercent = false) {
  if (value === undefined || value === null || value === '') return chalk.gray('N/A');
  const num = parseFloat(value);
  if (isNaN(num)) return chalk.gray('N/A');
  const prefix = num >= 0 ? '+' : '';
  const formatted = isPercent 
    ? `${prefix}${num.toFixed(2)}%`
    : `${prefix}$${num.toFixed(2)}`;
  
  if (num > 0) return chalk.green.bold(formatted);
  if (num < 0) return chalk.red.bold(formatted);
  return chalk.white(formatted);
}

/**
 * formatFees v5.0 - Muestra fees simulados
 * Formato: -$0.20 en rojo (porque es costo)
 */
function formatFees(fees) {
  if (fees === undefined || fees === null || fees === '') {
    return chalk.gray('N/A');
  }
  const num = parseFloat(fees);
  if (isNaN(num)) return chalk.gray('N/A');
  
  // Fees siempre son costo (rojo aunque sea negativo en contexto)
  const formatted = `-$${Math.abs(num).toFixed(2)}`;
  return chalk.red(formatted);
}

/**
 * formatSlippage v5.0 - Muestra slippage aplicado
 * Formato: Diferencia entry vs rawEntry
 */
function formatSlippage(slippage) {
  if (slippage === undefined || slippage === null || slippage === '') {
    return chalk.gray('N/A');
  }
  const num = parseFloat(slippage);
  if (isNaN(num)) return chalk.gray('N/A');
  
  // Slippage puede ser positivo (Entrada worse) o negativo
  if (num > 0) {
    return chalk.yellow(`+$${num.toFixed(4)}`);
  } else if (num < 0) {
    return chalk.green(`$${num.toFixed(4)}`);
  }
  return chalk.gray('$0.0000');
}

function calculatePnL(entryPrice, currentPrice, size, side) {
  if (!entryPrice || !currentPrice || !size) {
    return { pnl: chalk.gray('N/A'), pnlPct: chalk.gray('N/A') };
  }
  
  const entry = parseFloat(entryPrice);
  const current = parseFloat(currentPrice);
  const s = parseFloat(size);
  
  if (isNaN(entry) || isNaN(current) || isNaN(s)) {
    return { pnl: chalk.gray('N/A'), pnlPct: chalk.gray('N/A') };
  }
  
  let pnl, pnlPct;
  
  if (side === 'buy' || side === 'LONG') {
    pnl = (current - entry) * s;
    pnlPct = ((current - entry) / entry) * 100;
  } else {
    pnl = (entry - current) * s;
    pnlPct = ((entry - current) / entry) * 100;
  }
  
  return {
    pnl: formatPnL(pnl),
    pnlPct: formatPnL(pnlPct, true)
  };
}

/**
 * isUSDT v5.0 - Filtro DEFINITIVO para Kill List
 * SOLO acepta símbolos que terminen estrictamente en USDT
 * Elimina: DJI, SPX, NDX, GBP/JPY, etc.
 */
function isUSDTCompatible(symbol) {
  if (!symbol) return false;
  
  // REQUIERE que termine en USDT
  if (symbol.endsWith('USDT')) {
    return true;
  }
  
  // Todo lo demás: Forex, índices, acciones -> DESECHAR
  return false;
}

// ============================================
// EXTRACTORES REDIS
// ============================================

/**
 * Extrae posiciones ABIERTAS de los SETs de Redis
 * Soporta SHADOW MODE: Leer isShadowTest desde orden
 */
async function extractOpenPositions(redis) {
  const positions = [];
  const keys = ['executor:live:open_trades', 'executor:paper:open_trades'];
  
  for (const key of keys) {
    try {
      const members = await redis.smembers(key);
      for (const member of members) {
        try {
          const pos = JSON.parse(member);
          // Agregar modo basado en la key
          pos._mode = key.includes('live') ? 'LIVE' : 'PAPER';
          
          // Buscar precio de entrada desde la orden relacionada
          const orderKey = `executor:${pos._mode.toLowerCase()}:order:${pos.tradeId}`;
          try {
            const orderData = await redis.get(orderKey);
            if (orderData) {
              const order = JSON.parse(orderData);
              pos.entryPrice = order.entryPrice || order.price;
              pos.side = order.side;
              pos.size = order.size;
              pos.stopLoss = order.stopLoss;
              // DETECTAR SHADOW desde la orden
              pos.isShadowTest = order.isShadowTest;
              pos.executionMode = order.executionMode;
            }
          } catch {
            // Ignorar si no encuentra orden
          }
          
          // Buscar precio actual desde Redis
          try {
            const currentPrice = await redis.get(`current_price:${pos.symbol}`);
            pos.currentPrice = currentPrice;
          } catch {
            pos.currentPrice = null;
          }
          
          positions.push(pos);
        } catch {
          // Ignorar parse errors
        }
      }
    } catch {
      // Ignorar errores de SET
    }
  }
  
  // Ordenar por openedAt (más reciente primero)
  positions.sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
  
  return positions.slice(0, MAX_ROWS);
}

/**
 * Extrae órdenes CERRADAS de Redis
 * Incluye: feesSimulated, slippageApplied
 */
async function extractClosedOrders(redis) {
  const orders = [];
  let cursor = '0';
  
  do {
    const [newCursor, keys] = await redis.scan(
      cursor, 'MATCH', 'executor:*:order:*', 'COUNT', 200
    );
    cursor = newCursor;
    
    for (const key of keys) {
      try {
        const data = await redis.get(key);
        const order = JSON.parse(data);
        // Solo incluir órdenes con success = true (cerradas)
        if (order.success === true) {
          orders.push(order);
        }
      } catch {
        // Ignorar
      }
    }
  } while (cursor !== '0');
  
  // Ordenar por timestamp (más reciente primero)
  orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  
  return orders.slice(0, MAX_ROWS);
}

/**
 * Extrae Kill List desde atr:ranked
 * SOLO símbolos USDT (filtro definitivo v5.0)
 */
async function extractKillList(redis) {
  const targets = [];
  
  try {
    // Intentar desde atr:ranked (sorted set)
    const ranked = await redis.zrevrange('atr:ranked', 0, TOP_KILL_LIST - 1, 'WITHSCORES');
    
    for (let i = 0; i < ranked.length; i += 2) {
      const symbol = ranked[i];
      const atr = parseFloat(ranked[i + 1]) || 0;
      
      // FILTRO DEFINITIVO: Solo USDT
      if (!isUSDTCompatible(symbol)) continue;
      
      if (targets.find(t => t.symbol === symbol)) continue;
      
      // Obtener sector
      const sector = await redis.get(`sector:${symbol}`) || 'Crypto';
      
      targets.push({ symbol, atr, sector });
    }
  } catch {
    // Si atr:ranked no existe, buscar en signal keys
  }
  
  // Fallback: buscar en signal_target si no hay atr:ranked
  if (targets.length === 0) {
    const patterns = ['signal_target:*', 'signal_entry:*'];
    
    for (const pattern of patterns) {
      let cursor = '0';
      do {
        const [newCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 50);
        cursor = newCursor;
        
        for (const key of keys) {
          const parts = key.split(':');
          const symbol = parts[parts.length - 1];
          
          // FILTRO DEFINITIVO: Solo USDT
          if (!isUSDTCompatible(symbol)) continue;
          if (targets.find(t => t.symbol === symbol)) continue;
          
          const atr = await redis.get(`atr:${symbol}`) || '0';
          const sector = await redis.get(`sector:${symbol}`) || 'Crypto';
          
          targets.push({
            symbol,
            atr: parseFloat(atr) || 0,
            sector
          });
        }
      } while (cursor !== '0');
    }
  }
  
  // Ordenar por ATR (volatilidad)
  targets.sort((a, b) => b.atr - a.atr);
  
  return targets.slice(0, TOP_KILL_LIST);
}

// ============================================
// RENDERIZADO DE TABLAS
// ============================================

function renderOpenTable(positions) {
  if (positions.length === 0) {
    return chalk.gray('  ⚠️ No hay posiciones ABIERTAS');
  }
  
  const table = new Table({
    head: [
      chalk.white('ID'),
      chalk.white('MODO'),
      chalk.white('SÍMBOLO'),
      chalk.white('DIR'),
      chalk.white('ENTRY'),
      chalk.white('MARKET'),
      chalk.white('SIZE'),
      chalk.white('UNRLZD $'),
      chalk.white('UNRLZD %'),
      chalk.white('SL'),
      chalk.white('ABIERTO'),
    ],
    colWidths: [8, 8, 12, 6, 10, 10, 8, 10, 10, 10, 14],
    style: {
      head: [],
      border: [],
      paddingLeft: 1,
      paddingRight: 1,
    },
    chars: {
      top: '─', bottom: '─', left: '│', right: '│',
      'top-mid': '┬', 'bottom-mid': '┴',
      'left-mid': '├', 'right-mid': '┤',
      mid: '─', 'mid-mid': '┼', plain: '│',
    },
  });
  
  for (const pos of positions) {
    const pnlData = calculatePnL(
      pos.entryPrice,
      pos.currentPrice,
      pos.size,
      pos.side
    );
    
    // Detectar SHADOW
    const isShadow = pos.isShadowTest === true || pos.executionMode === 'SHADOW';
    const displayMode = isShadow ? chalk.magenta.bold('SHADOW') : formatMode(pos);
    
    table.push([
      truncateId(pos.tradeId),
      displayMode,
      chalk.white(pos.symbol || 'N/A'),
      formatDirection(pos.side),
      pos.entryPrice ? chalk.white(pos.entryPrice) : chalk.gray('N/A'),
      pos.currentPrice ? chalk.cyan(pos.currentPrice) : chalk.gray('N/A'),
      chalk.gray(String(pos.size || 'N/A')),
      pnlData.pnl,
      pnlData.pnlPct,
      pos.stopLoss ? chalk.red(String(pos.stopLoss)) : chalk.gray('N/A'),
      pos.openedAt ? formatTimestamp(pos.openedAt) : chalk.gray('N/A'),
    ]);
  }
  
  return table.toString();
}

/**
 * renderClosedTable v5.0 - Con columnas FEES y SLIPP
 */
function renderClosedTable(orders) {
  if (orders.length === 0) {
    return chalk.gray('  ⚠️ No hay operaciones CERRADAS');
  }
  
  const table = new Table({
    head: [
      chalk.white('ID'),
      chalk.white('MODO'),
      chalk.white('SÍMBOLO'),
      chalk.white('DIR'),
      chalk.white('ENTRY'),
      chalk.white('EXIT'),
      chalk.white('SIZE'),
      chalk.white('FEES'),
      chalk.white('SLIPP'),
      chalk.white('PnL $'),
      chalk.white('PnL %'),
      chalk.white('GATILLO'),
      chalk.white('CERRADO'),
    ],
    colWidths: [8, 8, 12, 6, 10, 10, 8, 8, 10, 10, 10, 14, 14],
    style: {
      head: [],
      border: [],
      paddingLeft: 1,
      paddingRight: 1,
    },
    chars: {
      top: '─', bottom: '─', left: '│', right: '│',
      'top-mid': '┬', 'bottom-mid': '┴',
      'left-mid': '├', 'right-mid': '┤',
      mid: '─', 'mid-mid': '┼', plain: '│',
    },
  });
  
  for (const order of orders) {
    // Determinar gatillo
    const trigger = order.stopLoss 
      ? chalk.yellow('STOP_LOSS') 
      : order.closeTrigger 
        ? chalk.yellow(order.closeTrigger)
        : order.success 
          ? chalk.green('MANUAL')
          : chalk.gray('N/A');
    
    // Nuevas columnas de fricción
    const fees = formatFees(order.feesSimulated);
    const slippage = formatSlippage(order.slippageApplied);
    
    // Calcular PnL desde receipt si está disponible
    let pnlData = { pnl: chalk.gray('N/A'), pnlPct: chalk.gray('N/A') };
    if (order.pnlAbsolute !== undefined) {
      pnlData = {
        pnl: formatPnL(order.pnlAbsolute),
        pnlPct: formatPnL(order.pnl, true)
      };
    }
    
    table.push([
      truncateId(order.tradeId),
      formatMode(order),
      chalk.white(order.symbol || 'N/A'),
      formatDirection(order.side),
      order.entryPrice ? chalk.white(order.entryPrice) : chalk.gray('N/A'),
      order.exitPrice ? chalk.white(order.exitPrice) : chalk.gray('N/A'),
      chalk.gray(String(order.size || 'N/A')),
      fees,
      slippage,
      pnlData.pnl,
      pnlData.pnlPct,
      trigger,
      order.timestamp ? formatTimestamp(order.timestamp) : chalk.gray('N/A'),
    ]);
  }
  
  return table.toString();
}

function renderKillListTable(killList) {
  if (killList.length === 0) {
    return chalk.gray('  ⚠️ No hay targets en cola (solo USDT)');
  }
  
  const table = new Table({
    head: [
      chalk.white('#'),
      chalk.white('SÍMBOLO'),
      chalk.white('SECTOR'),
      chalk.white('ATR'),
      chalk.white('ESTADO'),
    ],
    colWidths: [4, 14, 14, 12, 28],
    style: {
      head: [],
      border: [],
      paddingLeft: 1,
      paddingRight: 1,
    },
    chars: {
      top: '─', bottom: '─', left: '│', right: '│',
      'top-mid': '┬', 'bottom-mid': '┴',
      'left-mid': '├', 'right-mid': '┤',
      mid: '─', 'mid-mid': '┼', plain: '│',
    },
  });
  
  killList.forEach((target, index) => {
    table.push([
      chalk.cyan(String(index + 1)),
      chalk.white.bold(target.symbol),
      chalk.gray(target.sector),
      target.atr > 0 
        ? chalk.yellow(target.atr.toFixed(4)) 
        : chalk.gray('0.0000'),
      chalk.yellow('⏳ ESPERANDO RUPTURA'),
    ]);
  });
  
  return table.toString();
}

// ============================================
// MAIN
// ============================================

async function main() {
  console.clear();
  
  // Banner v5.0
  console.log(chalk.magenta.bold('╔══════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.magenta.bold('║  ETHERAI AGENTTRADE OS v7.1 - QUANTUM LEDGER TERMINAL v5.0            ║'));
  console.log(chalk.magenta.bold('║        SHADOW MODE + FRICCIÓN + KILL LIST DEFINITIVA              ║'));
  console.log(chalk.magenta.bold('╚══════════════════════════════════════════════════════════════════════╝'));
  console.log('');
  
  let redis = null;
  
  try {
    console.log(chalk.gray('🔌 Conectando a Redis...'));
    redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      lazyConnect: true,
      retryStrategy: (times) => times > 3 ? null : Math.min(times * 200, 2000)
    });
    
    await redis.connect();
    console.log(chalk.green('✅ Redis conectado'));
    console.log('');
    
    // ========================================
    // EXTRAER DATOS
    // ========================================
    console.log(chalk.gray('📊 Extrayendo datos de Redis...'));
    
    const openPositions = await extractOpenPositions(redis);
    const closedOrders = await extractClosedOrders(redis);
    const killList = await extractKillList(redis);
    
    console.log(chalk.green('✅ Datos extraídos'));
    console.log('');
    
    // ========================================
    // CONTADORES POR MODO
    // ========================================
    // Abiertas
    const liveOpen = openPositions.filter(p => getOrderMode(p) === 'LIVE').length;
    const paperOpen = openPositions.filter(p => getOrderMode(p) === 'PAPER').length;
    const shadowOpen = openPositions.filter(p => getOrderMode(p) === 'SHADOW').length;
    
    // Cerradas
    const liveClosed = closedOrders.filter(o => getOrderMode(o) === 'LIVE').length;
    const paperClosed = closedOrders.filter(o => getOrderMode(o) === 'PAPER').length;
    const shadowClosed = closedOrders.filter(o => getOrderMode(o) === 'SHADOW').length;
    
    // PnL Realizado desde receipts
    let realizedPnL_live = 0;
    let realizedPnL_paper = 0;
    let realizedPnL_shadow = 0;
    
    for (const order of closedOrders) {
      const pnl = parseFloat(order.pnlAbsolute) || 0;
      const mode = getOrderMode(order);
      if (mode === 'LIVE') realizedPnL_live += pnl;
      else if (mode === 'PAPER') realizedPnL_paper += pnl;
      else if (mode === 'SHADOW') realizedPnL_shadow += pnl;
    }
    
    // ========================================
    // TABLA 1: POSICIONES ABIERTAS
    // ========================================
    console.log(chalk.yellow.bold('📈 POSICIONES ABIERTAS'));
    console.log(chalk.gray('─'.repeat(78)));
    console.log(renderOpenTable(openPositions));
    console.log(`  ${chalk.cyan('LIVE:')} ${liveOpen} ${chalk.gray('|')} ${chalk.gray('PAPER:')} ${paperOpen} ${chalk.gray('|')} ${chalk.magenta('SHADOW:')} ${shadowOpen}`);
    console.log('');
    
    // ========================================
    // TABLA 2: OPERACIONES CERRADAS (v5.0 con FEES y SLIPP)
    // ========================================
    console.log(chalk.green.bold('✅ OPERACIONES CERRADAS'));
    console.log(chalk.gray('─'.repeat(78)));
    console.log(renderClosedTable(closedOrders));
    console.log(`  ${chalk.cyan('LIVE:')} ${liveClosed} ${chalk.gray('|')} ${chalk.gray('PAPER:')} ${paperClosed} ${chalk.gray('|')} ${chalk.magenta('SHADOW:')} ${shadowClosed}`);
    console.log('');
    
    // ========================================
    // TABLA 3: KILL LIST (Solo USDT)
    // ========================================
    console.log(chalk.white.bold('🎯 KILL LIST PREDICTIVA'));
    console.log(chalk.gray('  Targets filtrados - Solo USDT (Sin DJI/SPX/Forex)'));
    console.log(chalk.gray('─'.repeat(78)));
    console.log(renderKillListTable(killList));
    console.log('');
    
    // ========================================
    // MÉTRICAS AVANZADAS v5.0
    // ========================================
    console.log(chalk.cyan.bold('📊 MÉTRICAS AVANZADAS'));
    console.log(chalk.gray('─'.repeat(78)));
    
    // Calcular métricas desde posiciones ABIERTAS
    let totalUnrealizedPnL = 0;
    let winningPositions = 0;
    let losingPositions = 0;
    
    for (const pos of openPositions) {
      if (!pos.entryPrice || !pos.currentPrice || !pos.size) continue;
      const entry = parseFloat(pos.entryPrice);
      const current = parseFloat(pos.currentPrice);
      const size = parseFloat(pos.size);
      
      let pnl = 0;
      if (pos.side === 'buy' || pos.side === 'LONG') {
        pnl = (current - entry) * size;
      } else {
        pnl = (entry - current) * size;
      }
      
      if (pnl > 0) winningPositions++;
      else if (pnl < 0) losingPositions++;
      totalUnrealizedPnL += pnl;
    }
    
    const totalPositions = winningPositions + losingPositions;
    const winRate = totalPositions > 0 ? (winningPositions / totalPositions * 100) : 0;
    
    console.log('  ' + chalk.white('📈 POSICIONES ABIERTAS:') + ' ' + openPositions.length);
    console.log('    ' + chalk.cyan('LIVE:') + ' ' + liveOpen + ' ' + chalk.gray('|') + ' ' + chalk.gray('PAPER:') + ' ' + paperOpen + ' ' + chalk.gray('|') + ' ' + chalk.magenta('SHADOW:') + ' ' + shadowOpen);
    console.log('  ' + chalk.white('✅ OPERACIONES CERRADAS:') + ' ' + closedOrders.length);
    console.log('    ' + chalk.cyan('LIVE:') + ' ' + liveClosed + ' ' + chalk.gray('|') + ' ' + chalk.gray('PAPER:') + ' ' + paperClosed + ' ' + chalk.gray('|') + ' ' + chalk.magenta('SHADOW:') + ' ' + shadowClosed);
    console.log('');
    
    // PnL NO REALIZADO
    const pnlStr = totalUnrealizedPnL >= 0 ? '+$' + totalUnrealizedPnL.toFixed(2) : '-$' + Math.abs(totalUnrealizedPnL).toFixed(2);
    console.log('  ' + chalk.white('💰 PnL NO REALIZADO:') + ' ' + (totalUnrealizedPnL >= 0 ? chalk.green(pnlStr) : chalk.red(pnlStr)));
    
    // PnL REALIZADO Separado
    const livePnLStr = realizedPnL_live >= 0 ? '+$' + realizedPnL_live.toFixed(2) : '-$' + Math.abs(realizedPnL_live).toFixed(2);
    const paperPnLStr = realizedPnL_paper >= 0 ? '+$' + realizedPnL_paper.toFixed(2) : '-$' + Math.abs(realizedPnL_paper).toFixed(2);
    const shadowPnLStr = realizedPnL_shadow >= 0 ? '+$' + realizedPnL_shadow.toFixed(2) : '-$' + Math.abs(realizedPnL_shadow).toFixed(2);
    
    console.log('  ' + chalk.white('💵 PnL REALIZADO:'));
    console.log('    ' + chalk.cyan('LIVE:') + ' ' + (realizedPnL_live >= 0 ? chalk.green(livePnLStr) : chalk.red(livePnLStr)));
    console.log('    ' + chalk.gray('PAPER:') + ' ' + (realizedPnL_paper >= 0 ? chalk.green(paperPnLStr) : chalk.red(paperPnLStr)));
    console.log('    ' + chalk.magenta('SHADOW:') + ' ' + (realizedPnL_shadow >= 0 ? chalk.green(shadowPnLStr) : chalk.red(shadowPnLStr)));
    console.log('');
    
    // WIN RATE
    const wrStr = winRate.toFixed(1) + '%';
    console.log('  ' + chalk.white('📊 WIN RATE:') + ' ' + (winRate >= 50 ? chalk.green(wrStr) : chalk.red(wrStr)) + ' (' + winningPositions + '/' + totalPositions + ')');
    console.log('  ' + chalk.white('🎯 GANANDO:') + ' ' + chalk.green(winningPositions) + ' ' + chalk.gray('|') + ' PERDIENDO: ' + chalk.red(losingPositions));
    
    // Calcular drawdown (máxima pérdida flotante)
    let maxDrawdown = 0;
    let peak = 0;
    for (const pos of openPositions) {
      if (!pos.entryPrice || !pos.currentPrice || !pos.size) continue;
      const entry = parseFloat(pos.entryPrice);
      const current = parseFloat(pos.currentPrice);
      const size = parseFloat(pos.size);
      let pnl = pos.side === 'buy' ? (current - entry) * size : (entry - current) * size;
      if (pnl > peak) peak = pnl;
      const drawdown = peak - pnl;
      if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    }
    
    if (maxDrawdown > 0) {
      console.log('  ' + chalk.white('📉 DRAWDOWN MÁX:') + ' ' + chalk.red('-$' + maxDrawdown.toFixed(2)));
    }
    console.log('');
    
    // ========================================
    // RESUMEN
    // ========================================
    console.log(chalk.gray('═'.repeat(78)));
    const totalOps = openPositions.length + closedOrders.length;
    console.log('  ' + chalk.white('TOTAL:') + ' ' + totalOps + ' operaciones');
    console.log('');
    console.log(chalk.green('✅ Renderizado completado (v5.0)'));
    console.log('');
    
    await redis.quit();
    process.exit(0);
    
  } catch (error) {
    console.error(chalk.red('❌ Error:'), error.message);
    if (redis) {
      try { await redis.quit(); } catch { /* Ignorar */ }
    }
    process.exit(1);
  }
}

main();