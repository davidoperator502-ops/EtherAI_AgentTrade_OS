#!/usr/bin/env node
/**
 * EtherAI v7.1 - SISTEMA DE ALERTAS TELEGRAM
 * Monitorea el sistema y envía alertas automáticas
 */

import Redis from 'ioredis';
import axios from 'axios';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);

// Configuración de alertas
const ALERTA_CONFIG = {
  winRateMinimo: 60,           // Alertar si Win Rate < 60%
  drawdownMaximo: -5,        // Alertar si Drawdown > 5%
  perdidaDiariaMax: -50,    // Alertar si pérdida diaria > $50
  gananciaDiariaMin: 100,   // Alertar si ganancia diaria > $100
  checkIntervalMs: 60000,   // Revisar cada 60 segundos
};

// Variables de Telegram (configurar en .env.local)
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

// Estado anterior para detectar cambios
let ultimoWinRate = null;
let ultimaPerdidaTotal = 0;
let ultimoEstado = 'INICIAL';

function log(msg) {
  console.log(`[${new Date().toISOString()}] [ALERTAS] ${msg}`);
}

async function enviarTelegram(mensaje) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    log('⚠️ Telegram no configurado (Variables faltantes)');
    return false;
  }
  
  try {
    await axios.post(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      chat_id: TELEGRAM_CHAT_ID,
      text: mensaje,
      parse_mode: 'HTML',
      disable_notification: false
    });
    log('✅ Alerta enviada a Telegram');
    return true;
  } catch (e) {
    log(`❌ Error enviando alerta: ${e.message}`);
    return false;
  }
}

async function verificarAlertas() {
  try {
    // Obtener métricas
    const metricsData = await redis.get('metrics:trailing');
    if (!metricsData) return;
    
    const metrics = JSON.parse(metricsData);
    const winRate = metrics.totalTrades > 0 
      ? (metrics.winningTrades / metrics.totalTrades * 100) 
      : 0;
    
    // Obtener posiciones abiertas según el modo actual
    // [LEY 1] Mode detection — must match get-mode-prefix.js canonical pattern
// (ESM module — can't require() directly, but pattern is identical)
const EXECUTOR_MODE = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase();
const prefix = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';
    const openPositions = await redis.smembers(prefix + ':open_trades');
    const totalAbiertas = openPositions.length;
    
    // ━━ VERIFICAR WIN RATE ━━
    if (ultimoWinRate !== null && winRate < ALERTA_CONFIG.winRateMinimo && ultimoWinRate >= ALERTA_CONFIG.winRateMinimo) {
      await enviarTelegram(
        `⚠️ <b>ALERTA DE RENDIMIENTO</b>\n\n` +
        `El Win Rate ha caído al ${winRate.toFixed(1)}% (umbral: ${ALERTA_CONFIG.winRateMinimo}%)\n\n` +
        `Trades: ${metrics.totalTrades} | Ganados: ${metrics.winningTrades} | Perdidos: ${metrics.losingTrades}`
      );
    }
    ultimoWinRate = winRate;
    
    // ━━ VERIFICAR ESTADO DEL SISTEMA ━━
    if (totalAbiertas === 0 && ultimoEstado !== 'SIN_POSICIONES') {
      await enviarTelegram(
        `ℹ️ <b>SISTEMA LIMPIO</b>\n\n` +
        `Todas las posiciones han sido cerradas.\n` +
        `PnL Total: $${metrics.totalPnL?.toFixed(2) || '0.00'}`
      );
      ultimoEstado = 'SIN_POSICIONES';
    } else if (totalAbiertas > 0 && ultimoEstado === 'SIN_POSICIONES') {
      await enviarTelegram(
        `🚀 <b>NUEVAS OPORTUNIDADES</b>\n\n` +
        `${totalAbiertas} posiciones abiertas\n` +
        `Modo: ${EXECUTOR_MODE === 'LIVE' ? 'LIVE' : 'PAPER'}`
      );
      ultimoEstado = 'CON_POSICIONES';
    }
    
    // ━━ VERIFICAR GANANCIAS/PÉRDIDAS ━━
    const pnlActual = metrics.totalPnL || 0;
    if (ultimaPerdidaTotal > ALERTA_CONFIG.perdidaDiariaMax && pnlActual >= ALERTA_CONFIG.perdidaDiariaMax) {
      await enviarTelegram(
        `🟢 <b>RECUPERACIÓN</b>\n\n` +
        `El sistema se ha recuperado.\n` +
        `PnL: $${pnlActual.toFixed(2)}`
      );
    }
    if (pnlActual < ALERTA_CONFIG.perdidaDiariaMax && ultimaPerdidaTotal >= ALERTA_CONFIG.perdidaDiariaMax) {
      await enviarTelegram(
        `🔴 <b>RIESGO DE PÉRDIDA</b>\n\n` +
        `El PnL acumulativo es: $${pnlActual.toFixed(2)}\n` +
        `Considera revisar parámetros de riesgo`
      );
    }
    ultimaPerdidaTotal = pnlActual;
    
    // Resumen periódico (cada check)
    if (Math.random() < 0.05) { // 5% de las veces (aprox cada 20 minutos)
      await enviarTelegram(
        `📊 <b>REPORTE PERIÓDICO</b>\n\n` +
        `Posiciones: ${totalAbiertas}\n` +
        `Win Rate: ${winRate.toFixed(1)}%\n` +
        `PnL Total: $${pnlActual.toFixed(2)}`
      );
    }
    
  } catch (e) {
    log(`Error verificando alertas: ${e.message}`);
  }
}

async function main() {
  console.clear();
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║         SISTEMA DE ALERTAS TELEGRAM - ETHERAI v7.1                ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log('');
  
  await redis.connect();
  log('Conectado a Redis');
  log(`Configuración de alertas:`);
  log(`  Win Rate mínimo: ${ALERTA_CONFIG.winRateMinimo}%`);
  log(`  Pérdida máxima: $${ALERTA_CONFIG.perdidaDiariaMax}`);
  log(`  Intervalo: ${ALERTA_CONFIG.checkIntervalMs / 1000}s`);
  console.log('');
  
  // Verificar inmediatamente
  await verificarAlertas();
  
  // Loop de monitoreo
  setInterval(verificarAlertas, ALERTA_CONFIG.checkIntervalMs);
  
  log('Sistema de alertas iniciado');
  log('Presiona Ctrl+C para salir');
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});

// Handle优雅 cierre
process.on('SIGINT', async () => {
  log('Cerrando sistema de alertas...');
  await redis.quit();
  process.exit(0);
});