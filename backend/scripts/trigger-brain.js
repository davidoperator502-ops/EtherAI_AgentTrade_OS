#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI TRIGGER-BRAIN — GATILLO COGNITIVO
 * Dispara el aprendizaje autónomo del EtherAI-Brain a las 04:00 AM UTC
 * 
 * Uso: node trigger-brain.js
 * o configurarlo en PM2 con cron_restart: '0 4 * * *'
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// ═══════════════════════════════════════════════════════════════════
// CONFIGuración
// ═══════════════════════════════════════════════════════════════════

const CONFIG = {
  // EtherAI-Brain endpoint
  BRAIN_HOST: process.env.BRAIN_HOST || 'http://127.0.0.1',
  BRAIN_PORT: process.env.BRAIN_PORT || 8002,
  
  // Redis configuration
  REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
  REDIS_PORT: process.env.REDIS_PORT || 6379,
  
  // Timing
  OPTIMIZE_TRIALS: parseInt(process.env.OPTIMIZE_TRIALS) || 50,
  SIMULATIONS: parseInt(process.env.SIMULATIONS) || 10000,
  
  // Modes: 'paper' or 'live'
  MODE: process.env.MODE || 'paper',
  
  // Cognitive keys prefix
  COGNITIVE_PREFIX: 'cognitive:',
};

// ═══════════════════════════════════════════════════════════════════
// Utilidades de Logging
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
};

function log(message, color = 'white') {
  const timestamp = new Date().toISOString();
  console.log(`${colors[color]}[${timestamp}] ${message}${colors.reset}`);
}

function banner(title) {
  const line = '═'.repeat(60);
  console.log(`${colors.cyan}${line}${colors.reset}`);
  console.log(`${colors.cyan}  ${title}${colors.reset}`);
  console.log(`${colors.cyan}${line}${colors.reset}`);
}

// ═══════════════════════════════════════════════════════════════════
// Funciones Principales
// ═══════════════════════════════════════════════════════════════════

/**
 * hace una petición POST al EtherAI-Brain
 */
async function postToBrain(endpoint, data) {
  const url = `${CONFIG.BRAIN_HOST}:${CONFIG.BRAIN_PORT}${endpoint}`;
  
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(data);
    const request = require('http').request({
      hostname: '127.0.0.1',
      port: CONFIG.BRAIN_PORT,
      path: endpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve({ raw: body });
        }
      });
    });
    request.on('error', reject);
    request.write(payload);
    request.end();
  });
}

/**
 * Ejecuta comando Redis
 */
function redisCommand(command) {
  return new Promise((resolve, reject) => {
    const args = ['-h', CONFIG.REDIS_HOST, '-p', CONFIG.REDIS_PORT, ...command.split(' ')];
    const proc = spawn('redis-cli', args);
    
    let output = '';
    proc.stdout.on('data', data => output += data.toString());
    proc.stderr.on('data', data => output += data.toString());
    proc.on('close', code => {
      if (code === 0) resolve(output.trim());
      else reject(new Error(`Redis error: ${output}`));
    });
  });
}

/**
 * Obtiene el historial de trades de Redis
 */
async function getTradeHistory(mode) {
  const key = `audit:trade_history:${mode}`;
  try {
    const result = await redisCommand(`LRANGE ${key} 0 -1`);
    if (!result || result === '(empty array)') return [];
    return result.split('\n').filter(line => line.length > 0);
  } catch {
    return [];
  }
}

/**
 * Gatillo principal: Optimización Bayesiana
 */
async function triggerOptimization() {
  banner('🧠 GATILLO COGNITIVO - APRENDIZAJE AUTÓNOMO');
  
  log('Iniciando ciclo de optimización Bayesiana...', 'cyan');
  
  // 1. Obtener historial de trades
  log(`Obteniendo historial de trades (${CONFIG.MODE})...`, 'yellow');
  let trades = await getTradeHistory(CONFIG.MODE);
  
  // 2. Si no hay trades, generar sintéticos
  if (trades.length === 0) {
    log('⚠️ No hay history de trades. Generando datos sintéticos...', 'yellow');
    const syntheticTrades = generateSyntheticTrades(CONFIG.SIMULATIONS);
    await saveSyntheticTrades(syntheticTrades, CONFIG.MODE);
    trades = await getTradeHistory(CONFIG.MODE); // ← RE-LEER después de guardar
  }
  
  log(`📊 ${trades.length} trades disponibles para optimización`, 'green');
  
  // 3. Llamar al endpoint de optimización
  log(`Llamando a /optimize/params (${CONFIG.OPTIMIZE_TRIALS} trials)...`, 'yellow');
  
  try {
    const result = await postToBrain('/optimize/params', {
      mode: CONFIG.MODE,
      n_trials: CONFIG.OPTIMIZE_TRIALS,
      n_sims: CONFIG.SIMULATIONS,
    });
    
    if (result.error) {
      log(`⚠️ Error en optimización: ${result.error}`, 'red');
      return { success: false, error: result.error };
    }
    
    log(`✅ Optimización completada!`, 'green');
    log(`   Best Sharpe: ${result.expected_sharpe?.toFixed(4)}`, 'cyan');
    log(`   Trials: ${result.n_trials}`, 'cyan');
    
    // 3. Generar timestamp para comparison
    const now = new Date().toISOString();
    await redisCommand(`SET ${CONFIG.COGNITIVE_PREFIX}last_optimization "${now}"`);
    
    // 4. Guardar snapshot de parámetros antes (para comparación)
    const currentParams = await getCurrentParams();
    await redisCommand(
      `SET ${CONFIG.COGNITIVE_PREFIX}params_backup "${JSON.stringify(currentParams)}"`
    );
    
    log('✅ Parámetros guardados para comparación.', 'green');
    
    return { success: true, sharpe: result.expected_sharpe, trials: result.n_trials };
    
  } catch (error) {
    log(`❌ Error conectando al Brain: ${error.message}`, 'red');
    return { success: false, error: error.message };
  }
}

/**
 * Genera trades sintéticos para demo
 */
function generateSyntheticTrades(n) {
  const trades = [];
  for (let i = 0; i < n; i++) {
    const pnl = (Math.random() - 0.45) * 100; // 55% win rate sesgado
    trades.push(JSON.stringify({
      symbol: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'][Math.floor(Math.random() * 3)],
      pnl: pnl,
      timestamp: Date.now() - (i * 60000),
    }));
  }
  return trades;
}

/**
 * Guarda trades sintéticos en Redis
 */
async function saveSyntheticTrades(trades, mode) {
  const key = `audit:trade_history:${mode}`;
  for (const trade of trades) {
    await redisCommand(`RPUSH ${key} "${trade.replace(/"/g, '\\"')}"`);
  }
  log(`💾 Guardados ${trades.length} trades sintéticos.`, 'green');
}

/**
 * Obtiene parámetros actuales de Redis
 */
async function getCurrentParams() {
  try {
    const result = await redisCommand(`GET ${CONFIG.COGNITIVE_PREFIX}optimal_params`);
    if (result && result !== '(nil)') {
      return JSON.parse(result);
    }
  } catch {}
  return { rsiTrigger: 35, atrMultiplier: 2.0, maxPositionSize: 100 };
}

/**
 * Verifica que los servicios estén vivos
 */
async function healthCheck() {
  banner('🏥 HEALTH CHECK');
  
  const checks = [];
  
  // 1. Redis
  try {
    const redis = await redisCommand('PING');
    checks.push({ service: 'Redis', status: redis === 'PONG' ? 'OK' : 'FAIL' });
  } catch {
    checks.push({ service: 'Redis', status: 'FAIL' });
  }
  
  // 2. EtherAI-Brain
  try {
    const brain = await postToBrain('/health', {});
    checks.push({ service: 'EtherAI-Brain', status: brain.status === 'ok' ? 'OK' : 'FAIL' });
  } catch {
    checks.push({ service: 'EtherAI-Brain', status: 'FAIL' });
  }
  
  // 3. DeadMansSwitch via PM2
  try {
    const deadman = spawn('pm2', ['list']);
    const output = await new Promise(resolve => {
      let data = '';
      deadman.stdout.on('data', d => data += d.toString());
      deadman.on('close', () => resolve(data));
    });
    checks.push({ 
      service: 'DeadMansSwitch', 
      status: output.includes('EtherAI-DeadMansSwitch') ? 'OK' : 'NOT FOUND' 
    });
  } catch {
    checks.push({ service: 'DeadMansSwitch', status: 'FAIL' });
  }
  
  // Mostrar resultados
  console.log('\n📋 Estado de Servicios:\n');
  checks.forEach(check => {
    const icon = check.status === 'OK' ? '✅' : '❌';
    const color = check.status === 'OK' ? 'green' : 'red';
    log(`${icon} ${check.service}: ${check.status}`, color);
  });
  
  return checks.every(c => c.status === 'OK');
}

// ═══════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════

async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
🧠 EtherAI Trigger-Brain — Gatillo Cognitivo

Uso:
  node trigger-brain.js              # Ejecutar optimización
  node trigger-brain.js --check  # Solo health check
  
Cron (agregar a PM2):
  {
    name: 'EtherAI-TriggerBrain',
    script: './scripts/trigger-brain.js',
    cron_restart: '0 4 * * *',
    env: { MODE: 'paper' }
  }
`);
    return;
  }
  
  if (args.includes('--check')) {
    await healthCheck();
    return;
  }
  
  // Ver servicios primero
  const healthy = await healthCheck();
  if (!healthy) {
    log('⚠️ Algunos servicios no están disponibles. Continuando...', 'yellow');
  }
  
  // Ejecutar optimización
  const result = await triggerOptimization();
  
  // Resumen final
  banner('📊 RESUMEN DE APRENDIZAJE');
  
  if (result.success) {
    log(`✅ Ciclo de aprendizaje completado!`, 'green');
    log(`   Sharpe esperado: ${result.sharpe?.toFixed(4)}`, 'cyan');
    log(`   Parámetros actualizados en Redis`, 'cyan');
  } else {
    log(`❌ Aprendizaje falló: ${result.error}`, 'red');
  }
  
  log('\n🕐 Listo para el siguiente ciclo.', 'cyan');
  process.exit(result.success ? 0 : 1);
}

main().catch(error => {
  log(`❌ Error fatal: ${error.message}`, 'red');
  process.exit(1);
});