#!/usr/bin/env node
/**
 * EtherAI v7.1 - Monitor de Win Rate
 * Alerta cuando Win Rate cae bajo umbral
 */

import Redis from 'ioredis';
import chalk from 'chalk';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const WIN_RATE_THRESHOLD = 65; // Alertar siWin Rate < 65%

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

async function getMetrics() {
  const data = await redis.get('metrics:trailing');
  return data ? JSON.parse(data) : null;
}

async function main() {
  await redis.connect();
  
  const metrics = await getMetrics();
  
  if (!metrics) {
    console.log(chalk.yellow('⚠️ No hay métricas disponibles'));
    await redis.quit();
    process.exit(0);
  }
  
  const winRate = metrics.totalTrades > 0 
    ? (metrics.winningTrades / metrics.totalTrades * 100).toFixed(1)
    : '0';
  
  console.log(chalk.cyan.bold('╔══════════════════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan.bold('║            MONITOR DE WIN RATE - ETHERAI v7.1                  ║'));
  console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════════════════════╝'));
  console.log('');
  
  console.log(chalk.white(`  Trades totales: ${metrics.totalTrades}`));
  console.log(chalk.green(`  Ganando: ${metrics.winningTrades}`));
  console.log(chalk.red(`  Perdiendo: ${metrics.losingTrades}`));
  console.log(chalk.white(`  Win Rate: ${winRate}%`));
  console.log('');
  
  // Verificar umbral
  if (parseFloat(winRate) < WIN_RATE_THRESHOLD) {
    console.log(chalk.red.bold('  ⚠️  ALERTA: Win Rate bajo umbral'));
    console.log(chalk.yellow(`  El Win Rate actual (${winRate}%) está por debajo del ${WIN_RATE_THRESHOLD}%`));
    console.log(chalk.yellow('  Considera revisar parámetros de riesgo'));
    console.log('');
  } else {
    console.log(chalk.green('  ✅ Win Rate saludable'));
  }
  
  console.log(chalk.gray('─'.repeat(62)));
  
  await redis.quit();
  process.exit(0);
}

main();