#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI MORNING BRIEFING — REPORTE DE GUARDIA NOCTURNA
 * 
 * Muestra el resumen de la noche al despertar:
 * - PnL total simulado (SHADOW/PAPER)
 * - Regímenes detectados por el Oráculo
 * - Mutación genética (parámetros actualizados)
 * - Estado de supervivencia (DeadMansSwitch)
 * 
 * Uso: node v8-morning-briefing.js
 * ═══════════════════════════════════════════════════════════════════
 */

const { spawn } = require('child_process');
const Table = require('cli-table3');

// ═══════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ═══════════════════════════════════════════════════════════════════

const CONFIG = {
  REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
  REDIS_PORT: process.env.REDIS_PORT || 6379,
  BRAIN_PORT: 8002,
  ORACLE_PORT: 8000,
  COGNITIVE_PREFIX: 'cognitive:',
};

// ═══════════════════════════════════════════════════════════════════
// COLORES (chalk-style para terminal)
// ═══════════════════════════════════════════════════════════════════

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  
  // Background colors
  bgBlack: '\x1b[40m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
  bgBlue: '\x1b[44m',
};

// ══════════════════════════════════════════════════════════════════
// UTILIDADES
// ═══════════════════════════════════════════════════════════════════

function log(msg, color = 'white') {
  const t = new Date().toISOString();
  console.log(`${colors[color]}[${t}] ${msg}${colors.reset}`);
}

function banner(title) {
  const w = 70;
  const t = title.length;
  const pad = Math.floor((w - t) / 2) - 2;
  console.log('');
  console.log(`${colors.cyan}${'═'.repeat(pad)} ${title} ${'═'.repeat(pad)}${colors.reset}`);
}

function separator() {
  console.log(`${colors.dim}${'─'.repeat(70)}${colors.reset}`);
}

// ═══════════════════════════════════════════════════════════════════
// FUNCIONES DE EXTRACCIÓN DE DATOS
// ═════════════════════════════════════════════════════════���═════════

/**
 * Ejecuta comando Redis
 */
function redisCommand(...args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('redis-cli', ['-h', CONFIG.REDIS_HOST, '-p', CONFIG.REDIS_PORT, ...args]);
    let output = '';
    proc.stdout.on('data', d => output += d.toString());
    proc.stderr.on('data', d => output += d.toString());
    proc.on('close', code => resolve(output.trim()));
    proc.on('error', reject);
  });
}

/**
 * Fetch HTTP simple
 */
function httpGet(port, path) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    http.get(`http://127.0.0.1:${port}${path}`, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { resolve({ raw: body }); }
      });
    }).on('error', reject);
  });
}

// ═══════════════════════════════════════════════════════════════════
// EXTRACTORES DE DATOS
// ═══════════════════════════════════════════════════════════════════

/**
 * Extracción 1: Resumen de Batalla (PnL)
 */
async function extractBattleSummary() {
  log('📊 Extrayendo Resumen de Batalla...', 'cyan');
  
  const result = {
    paperPnL: 0,
    paperWins: 0,
    paperTotal: 0,
    livePnL: 0,
    liveWins: 0,
    liveTotal: 0,
    maxDrawdown: 0,
  };
  
  try {
    // Extraer trades PAPER
    const paperTrades = await redisCommand('LRANGE', 'audit:trade_history:paper', '0', '-1');
    if (paperTrades && paperTrades !== '(empty array)') {
      const trades = paperTrades.split('\n').filter(t => t.trim());
      result.paperTotal = trades.length;
      
      for (const trade of trades) {
        try {
          const t = JSON.parse(trade);
          if (t.pnl !== undefined) {
            result.paperPnL += t.pnl;
            if (t.pnl > 0) result.paperWins++;
          }
        } catch {}
      }
    }
    
    // Extraer trades LIVE
    const liveTrades = await redisCommand('LRANGE', 'audit:trade_history:live', '0', '-1');
    if (liveTrades && liveTrades !== '(empty array)') {
      const trades = liveTrades.split('\n').filter(t => t.trim());
      result.liveTotal = trades.length;
      
      for (const trade of trades) {
        try {
          const t = JSON.parse(trade);
          if (t.pnl !== undefined) {
            result.livePnL += t.pnl;
            if (t.pnl > 0) result.liveWins++;
          }
        } catch {}
      }
    }
    
    // Calcular max drawdown (simplificado)
    if (result.paperPnL < 0) {
      result.maxDrawdown = Math.abs(result.paperPnL);
    }
    
  } catch (e) {
    log(`⚠️ Error extrayendo trades: ${e.message}`, 'yellow');
  }
  
  return result;
}

/**
 * Extracción 2: Reporte del Oráculo (Regímenes)
 */
async function extractOracleReport() {
  log('🔮 Extrayendo Reporte del Oráculo...', 'cyan');
  
  const regimes = {
    HIGH_VOL_TREND: 0,
    LOW_VOL_RANGE: 0,
    CHOPPY: 0,
    SIDELINES: 0,
    FLASH_CRASH: 0,
    UNKNOWN: 0,
  };
  
  try {
    // Buscar todas las claves de régimen
    const keys = await redisCommand('KEYS', 'regime:*');
    if (keys && keys !== '(empty array)') {
      const regimeKeys = keys.split('\n').filter(k => k.trim());
      
      for (const key of regimeKeys) {
        const regime = await redisCommand('GET', key);
        if (regime && regimes[regime] !== undefined) {
          regimes[regime]++;
        } else if (regime) {
          regimes.UNKNOWN++;
        }
      }
    }
    
  } catch (e) {
    log(`⚠️ Error extrayendo regímenes: ${e.message}`, 'yellow');
  }
  
  return regimes;
}

/**
 * Extracción 3: Mutación Genética (Parámetros)
 */
async function extractGeneticMutation() {
  log('🧬 Extrayendo Mutación Genética...', 'cyan');
  
  const result = {
    current: {},
    previous: {},
    backup: {},
    lastOptimization: null,
  };
  
  try {
    // Obtener parámetros actuales
    const current = await redisCommand('GET', 'cognitive:optimal_params');
    if (current && current !== '(nil)') {
      result.current = JSON.parse(current);
    }
    
    // Obtener backup (antes de última optimización)
    const backup = await redisCommand('GET', 'cognitive:params_backup');
    if (backup && backup !== '(nil)') {
      result.previous = JSON.parse(backup);
    }
    
    // Obtener último timestamp de optimización
    const lastOpt = await redisCommand('GET', 'cognitive:last_optimization');
    if (lastOpt && lastOpt !== '(nil)') {
      result.lastOptimization = lastOpt;
    }
    
  } catch (e) {
    log(`⚠️ Error extrayendo parámetros: ${e.message}`, 'yellow');
  }
  
  return result;
}

/**
 * Extracción 4: Estado de Supervivencia (DeadMansSwitch)
 */
async function extractSurvivalStatus() {
  log('🛡️ Extrayendo Estado de Supervivencia...', 'cyan');
  
  const result = {
    alive: false,
    status: 'UNKNOWN',
    failures: 0,
    uptime: 0,
    winRate: 0,
    sortino: 0,
    drawdown: 0,
  };
  
  try {
    // Obtener logs recientes del DeadMansSwitch
    const proc = spawn('pm2', ['logs', 'EtherAI-DeadMansSwitch', '--lines', '20', '--nostream']);
    
    const output = await new Promise(resolve => {
      let data = '';
      proc.stdout.on('data', d => data += d.toString());
      proc.stderr.on('data', d => data += d.toString());
      proc.on('close', () => resolve(data));
    });
    
    // Parsear logs
    if (output.includes('HEALTHY') || output.includes('Pulse')) {
      result.alive = true;
      result.status = 'HEALTHY';
    }
    
    // Extraer métricas
    const wrMatch = output.match(/WR=([\d.]+)%/);
    const sortinoMatch = output.match(/Sortino=([\d.]+)/);
    const ddMatch = output.match(/DD=([\d.]+)%/);
    
    if (wrMatch) result.winRate = parseFloat(wrMatch[1]);
    if (sortinoMatch) result.sortino = parseFloat(sortinoMatch[1]);
    if (ddMatch) result.drawdown = parseFloat(ddMatch[1]);
    
    // Contar failures
    const failMatch = output.match(/Failures: (\d+)/);
    if (failMatch) result.failures = parseInt(failMatch[1]);
    
  } catch (e) {
    log(`⚠️ Error extrayendo estado DeadMansSwitch: ${e.message}`, 'yellow');
  }
  
  return result;
}

// ═══════════════════════════════════════════════════════════════════
// PRESENTACIÓN DE DATOS
// ═══════════════════════════════════════════════════════════

function displayBattleSummary(data) {
  banner('⚔️ RESUMEN DE BATALLA');
  
  const winRate = data.paperTotal > 0 ? ((data.paperWins / data.paperTotal) * 100).toFixed(1) : '0.0';
  
  const table = new Table({
    head: ['Métrica', 'PAPER/SHADOW', 'LIVE/REAL'],
    colWidths: [25, 20, 20],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  table.push(
    ['Total Trades', `${data.paperTotal}`, `${data.liveTotal}`],
    ['Trades Ganados', `${data.paperWins}`, `${data.liveWins}`],
    ['Win Rate', `${winRate}%`, `${data.liveTotal > 0 ? ((data.liveWins/data.liveTotal)*100).toFixed(1) : 0}%`],
    ['PnL Total', `$${data.paperPnL.toFixed(2)}`, `$${data.livePnL.toFixed(2)}`],
    ['Max Drawdown', `$${data.maxDrawdown.toFixed(2)}`, '—']
  );
  
  console.log(table.toString());
  
  // Veredicto
  const verdict = data.paperPnL > 0 
    ? `${colors.green}🟢 BATALLA GANADA${colors.reset}`
    : `${colors.yellow}🟡 APRENDIENDO${colors.reset}`;
  
  console.log(`\n📌 Veredicto: ${verdict}`);
}

function displayOracleReport(regimes) {
  banner('🔮 REPORTE DEL ORÁCULO');
  
  const total = Object.values(regimes).reduce((a, b) => a + b, 0);
  
  // Calcular porcentajes
  const percentages = {};
  Object.keys(regimes).forEach(key => {
    percentages[key] = total > 0 ? ((regimes[key] / total) * 100).toFixed(1) : '0.0';
  });
  
  const table = new Table({
    head: ['Régimen', 'Conteo', 'Porcentaje'],
    colWidths: [20, 15, 15],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  Object.keys(regimes).forEach(regime => {
    if (regimes[regime] > 0) {
      const bar = '█'.repeat(Math.floor(regimes[regime] / 2));
      table.push([regime, `${regimes[regime]}`, `${percentages[regime]}% ${bar}`]);
    }
  });
  
  console.log(table.toString());
  
  // Régimen dominante
  const dominant = Object.keys(regimes).reduce((a, b) => regimes[a] > regimes[b] ? a : b);
  console.log(`\n📌 Régimen Dominante: ${colors.magenta}${dominant}${colors.reset}`);
}

function displayGeneticMutation(data) {
  banner('🧬 MUTACIÓN GENÉTICA');
  
  const hasCurrent = Object.keys(data.current).length > 0;
  const hasPrevious = Object.keys(data.previous).length > 0;
  
  if (!hasCurrent && !hasPrevious) {
    console.log(`${colors.yellow}⚠️ Sin datos de parámetros. Ejecutar trigger-brain.js primero.${colors.reset}`);
    return;
  }
  
  const table = new Table({
    head: ['Parámetro', 'Anterior', 'Actual', 'Cambio'],
    colWidths: [20, 15, 15, 15],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  // Parámetros conocidos
  const params = ['rsiTrigger', 'atrMultiplier', 'maxPositionSize', 'stopLossPct', 'takeProfitPct'];
  
  params.forEach(param => {
    const prev = data.previous[param] || '—';
    const curr = data.current[param] || '—';
    let change = '—';
    
    if (prev !== '—' && curr !== '—') {
      const diff = parseFloat(curr) - parseFloat(prev);
      change = diff !== 0 
        ? `${diff > 0 ? '+' : ''}${diff.toFixed(2)}`
        : '0';
    }
    
    table.push([param, `${prev}`, `${curr}`, change]);
  });
  
  console.log(table.toString());
  
  if (data.lastOptimization) {
    console.log(`\n📅 Última optimización: ${colors.cyan}${data.lastOptimization}${colors.reset}`);
  }
}

function displaySurvivalStatus(data) {
  banner('🛡️ ESTADO DE SUPERVIVENCIA');
  
  const statusColor = data.alive ? 'green' : 'red';
  const statusIcon = data.alive ? '✅' : '❌';
  
  const table = new Table({
    head: ['Métrica', 'Valor'],
    colWidths: [25, 20],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  table.push(
    ['DeadMansSwitch', `${statusIcon} ${data.status}`],
    ['Uptime', data.uptime > 0 ? `${data.uptime}s` : 'Reciente'],
    ['Win Rate', `${data.winRate}%`],
    ['Sortino', `${data.sortino}`],
    ['Drawdown', `${data.drawdown}%`],
    ['Failures', `${data.failures}`]
  );
  
  console.log(table.toString());
  
  // Veredicto
  const verdict = data.alive && data.failures === 0
    ? `${colors.green}🛡️ SISTEMA PROTEGIDO${colors.reset}`
    : `${colors.red}⚠️ ATENCIÓN REQUERIDA${colors.reset}`;
  
  console.log(`\n📌 Veredicto: ${verdict}`);
}

// ═══════════════════════════════════════════════════════════════════
// EXTRACCIÓN 5: SMC INTELLIGENCE
// ═══════════════════════════════════════════════════════════════════

const SMC_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
  'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
];

async function extractSMCIntelligence() {
  log('🧠 Extrayendo SMC Intelligence...', 'cyan');
  
  const result = {
    totalOBs: 0,
    totalFVGs: 0,
    totalSweeps: 0,
    symbols: [],
    freshCount: 0,
    staleCount: 0,
  };
  
  try {
    for (const symbol of SMC_SYMBOLS) {
      const metaRaw = await redisCommand('GET', `smc:meta:${symbol}`);
      if (!metaRaw || metaRaw === '(nil)') {
        result.staleCount++;
        continue;
      }
      
      const meta = JSON.parse(metaRaw);
      const age = Date.now() - parseInt(meta.updatedAt);
      const ageMins = Math.floor(age / 60000);
      
      const bullOBs = meta.bullObsCount || 0;
      const bearOBs = meta.bearObsCount || 0;
      const fvgs = meta.fvgsCount || 0;
      const sweeps = meta.sweepsCount || 0;
      
      result.totalOBs += bullOBs + bearOBs;
      result.totalFVGs += fvgs;
      result.totalSweeps += sweeps;
      
      if (ageMins <= 15) result.freshCount++;
      else result.staleCount++;
      
      result.symbols.push({
        symbol: symbol.replace('USDT', ''),
        bullOBs, bearOBs, fvgs, sweeps, ageMins
      });
    }
  } catch (e) {
    log(`⚠️ Error extrayendo SMC: ${e.message}`, 'yellow');
  }
  
  return result;
}

function displaySMCIntelligence(data) {
  banner('🧠 SMC INTELLIGENCE NOCTURNA');
  
  const table = new Table({
    head: ['Activo', 'OB Bull', 'OB Bear', 'FVGs', 'Sweeps', 'Edad'],
    colWidths: [10, 10, 10, 10, 10, 10],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  for (const sym of data.symbols) {
    table.push([
      sym.symbol,
      `${sym.bullOBs}`,
      `${sym.bearOBs}`,
      `${sym.fvgs}`,
      `${sym.sweeps}`,
      `${sym.ageMins}m`
    ]);
  }
  
  console.log(table.toString());
  console.log(`\n📌 Totales: ${colors.cyan}${data.totalOBs}${colors.reset} OBs | ${colors.cyan}${data.totalFVGs}${colors.reset} FVGs | ${colors.cyan}${data.totalSweeps}${colors.reset} Sweeps`);
  console.log(`📡 Frescura: ${colors.green}${data.freshCount}${colors.reset} frescos | ${colors.yellow}${data.staleCount}${colors.reset} stale`);
}

// ═══════════════════════════════════════════════════════════════════
// EXTRACCIÓN 6: SMC SIGNAL PERFORMANCE (Per-Reason)
// ═══════════════════════════════════════════════════════════════════

async function extractSignalPerformance() {
  log('📊 Extrayendo rendimiento por señal SMC...', 'cyan');
  
  const result = { reasons: [], total: 0, bestReason: '—', bestWinRate: 0 };
  
  try {
    const statsRaw = await redisCommand('GET', 'foresight:stats');
    if (!statsRaw || statsRaw === '(nil)') return result;
    
    const stats = JSON.parse(statsRaw);
    if (!stats.reasonStats) return result;
    
    for (const [reason, data] of Object.entries(stats.reasonStats)) {
      const wr = data.judged > 0 ? (data.correct / data.judged * 100) : 0;
      result.reasons.push({
        reason,
        judged: data.judged,
        correct: data.correct,
        pnl: data.pnl || 0,
        winRate: wr
      });
      result.total += data.judged;
      
      if (wr > result.bestWinRate && data.judged >= 3) {
        result.bestWinRate = wr;
        result.bestReason = reason;
      }
    }
    
    // Sort by judged count desc
    result.reasons.sort((a, b) => b.judged - a.judged);
    
  } catch (e) {
    log(`⚠️ Error extrayendo rendimiento: ${e.message}`, 'yellow');
  }
  
  return result;
}

function displaySignalPerformance(data) {
  banner('📊 RENDIMIENTO POR SEÑAL SMC');
  
  if (data.reasons.length === 0) {
    console.log(`${colors.yellow}⚠️ Sin datos de rendimiento por señal. Espera a que WF-Judge evalúe predicciones.${colors.reset}`);
    return;
  }
  
  const table = new Table({
    head: ['Señal SMC', 'Trades', 'Aciertos', 'Win Rate', 'PnL'],
    colWidths: [35, 10, 10, 12, 12],
    style: { head: ['cyan'], border: ['dim'] },
  });
  
  for (const r of data.reasons) {
    const wrColor = r.winRate >= 55 ? colors.green : (r.winRate >= 40 ? colors.yellow : colors.red);
    const pnlColor = r.pnl >= 0 ? colors.green : colors.red;
    
    table.push([
      r.reason,
      `${r.judged}`,
      `${r.correct}`,
      `${wrColor}${r.winRate.toFixed(1)}%${colors.reset}`,
      `${pnlColor}$${r.pnl.toFixed(2)}${colors.reset}`
    ]);
  }
  
  console.log(table.toString());
  
  if (data.bestReason !== '—') {
    console.log(`\n🏆 Mejor señal: ${colors.green}${data.bestReason}${colors.reset} (${data.bestWinRate.toFixed(1)}% WR)`);
  }
}

// ═══════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════

async function main() {
  console.log('');
  banner('🌅 ETHERAI MORNING BRIEFING v8.2');
  console.log(`${colors.dim}Cargando datos de la noche...${colors.reset}`);
  console.log('');
  
  try {
    // 1. Resumen de Batalla
    const battle = await extractBattleSummary();
    displayBattleSummary(battle);
    separator();
    
    // 2. Reporte del Oráculo
    const oracle = await extractOracleReport();
    displayOracleReport(oracle);
    separator();
    
    // 3. Mutación Genética
    const mutation = await extractGeneticMutation();
    displayGeneticMutation(mutation);
    separator();
    
    // 4. Estado de Supervivencia
    const survival = await extractSurvivalStatus();
    displaySurvivalStatus(survival);
    separator();
    
    // 5. SMC Intelligence Nocturna
    const smcIntel = await extractSMCIntelligence();
    displaySMCIntelligence(smcIntel);
    separator();
    
    // 6. Rendimiento por Señal SMC
    const signalPerf = await extractSignalPerformance();
    displaySignalPerformance(signalPerf);
    separator();
    
    // Resumen ejecutivo
    banner('📋 RESUMEN EJECUTIVO');
    
    const totalTrades = battle.paperTotal + battle.liveTotal;
    const winRate = battle.paperTotal > 0 
      ? ((battle.paperWins / battle.paperTotal) * 100).toFixed(1)
      : '0.0';
    
    console.log(`
📊 Noche:
   - ${totalTrades} trades ejecutados
   - ${winRate}% win rate
   - PnL: $${(battle.paperPnL + battle.livePnL).toFixed(2)}

🧠 Machine Learning:
   - Parámetros actualizados: ${Object.keys(mutation.current).length > 0 ? 'Sí' : 'No'}
   - Última optimización: ${mutation.lastOptimization || ' Nunca'}

🏹 Smart Money:
   - ${smcIntel.totalOBs} Order Blocks | ${smcIntel.totalFVGs} FVGs | ${smcIntel.totalSweeps} Sweeps
   - Mejor señal: ${signalPerf.bestReason} (${signalPerf.bestWinRate.toFixed(1)}% WR)
   - ${smcIntel.freshCount}/${SMC_SYMBOLS.length} símbolos con datos frescos

🛡️ Sistema:
   - DeadMansSwitch: ${survival.alive ? 'ONLINE' : 'OFFLINE'}
   - Failures: ${survival.failures}

⏰ Listo para operar.
`);
    
  } catch (error) {
    log(`❌ Error generando briefing: ${error.message}`, 'red');
    process.exit(1);
  }
}

main();