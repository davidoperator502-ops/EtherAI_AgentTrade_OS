#!/usr/bin/env node
/**
 * EtherAI v7.1 - CHECKLIST PRE-LIVE
 * Verifica que el sistema esté listo para operar con dinero reales
 */

import Redis from 'ioredis';
import chalk from 'chalk';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

const checks = [];

function check(name, passed, details = '') {
  checks.push({ name, passed, details });
  const icon = passed ? '✅' : '❌';
  const color = passed ? chalk.green : chalk.red;
  console.log(color(`  ${icon} ${name}`) + (details ? chalk.gray(' — ' + details) : ''));
}

async function main() {
  console.clear();
  console.log(chalk.cyan.bold('╔══════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan.bold('║          CHECKLIST PRE-LIVE - ETHERAI v7.1                       ║'));
  console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════════════════════╝'));
  console.log('');
  
  await redis.connect();
  
  // 1. Verificar configuración
  check('Redis conectado', true);
  
  // 2. Verificar agentes
  const aliveAgents = await redis.keys('executor:*:order:*');
  check('Órdenes en Redis', aliveAgents.length > 0, `${aliveAgents.length} órdenes`);
  
  // 3. Verificar precios
  const prices = await redis.keys('current_price:*');
  check('Precios de mercado', prices.length > 0, `${prices.length} símbolos`);
  
  // 4. Verificar límites
  const paperOpen = await redis.scard('executor:paper:open_trades');
  const liveOpen = await redis.scard('executor:live:open_trades');
  check('Límite PAPER (50)', paperOpen <= 50, `${paperOpen}/50`);
  check('Límite LIVE (15)', liveOpen <= 15, `${liveOpen}/15`);
  
  // 5. Verificar métricas
  const metrics = await redis.get('metrics:trailing');
  if (metrics) {
    const m = JSON.parse(metrics);
    const winRate = m.totalTrades > 0 ? (m.winningTrades / m.totalTrades * 100).toFixed(1) : '0';
    check('Win Rate histórico', parseFloat(winRate) > 50, `${winRate}%`);
  } else {
    check('Win Rate histórico', false, 'Sin datos');
  }
  
  // 6. Verificar fricción
  const recentOrder = await redis.keys('executor:paper:order:*');
  let tieneFriccion = false;
  if (recentOrder.length > 0) {
    const order = JSON.parse(await redis.get(recentOrder[0]));
    tieneFriccion = order.entryFee !== undefined && order.rawEntryPrice !== undefined;
  }
  check('Fricción implementada', tieneFriccion, tieneFriccion ? 'Comisiones + Slippage' : 'Verificar código');
  
  // 7. Verificar API keys (simulado)
  const hasBinanceLive = await redis.get('binance:live:apiKey');
  check('API Binance LIVE', !!hasBinanceLive || process.env.BINANCE_LIVE_KEY, 'Configurar en variables');
  
  // Resumen
  console.log('');
  console.log(chalk.gray('─'.repeat(62)));
  console.log(chalk.white.bold('  RESUMEN:'));
  
  const passed = checks.filter(c => c.passed).length;
  const total = checks.length;
  const pct = ((passed / total) * 100).toFixed(0);
  
  console.log(chalk.white(`  ${passed}/${total} verificaciones OK (${pct}%)`));
  console.log('');
  
  if (passed === total) {
    console.log(chalk.green.bold('  ✅ SISTEMA LISTO PARA LIVE'));
    console.log(chalk.cyan('  Para activar LIVE:'));
    console.log(chalk.gray('    export EXECUTOR_MODE=LIVE && pm2 restart all'));
  } else {
    console.log(chalk.yellow.bold('  ⚠️  REVISAR CONFIGURACIÓN ANTES DE LIVE'));
    const failed = checks.filter(c => !c.passed).map(c => c.name).join(', ');
    console.log(chalk.gray('    Fallas: ' + failed));
  }
  
  console.log('');
  
  await redis.quit();
  process.exit(passed === total ? 0 : 1);
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});