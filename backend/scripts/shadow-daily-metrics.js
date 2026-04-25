#!/usr/bin/env node
/**
 * EtherAI AgentTrade OS - SHADOW MODE DAILY METRICS
 * Script de métricas diarias automatizado para auditoría
 * 
 * Usage: node scripts/shadow-daily-metrics.js
 * Cron: 0 8 * * * (8 AM daily)
 */

import Redis from 'ioredis';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================
// CONFIGURACIÓN
// ============================================
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const LOG_FILE = process.env.SHADOW_METRICS_LOG || '/home/davicho/EtherAI_AgentTrade_OS/shadow-metrics.log';

// ============================================
// UTILIDADES
// ============================================

function getOrderMode(order) {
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

function formatPnL(num) {
  if (isNaN(num) || num === undefined) return '0.00';
  return num >= 0 ? `+$${num.toFixed(2)}` : `-$${Math.abs(num).toFixed(2)}`;
}

// ============================================
// MAIN
// ============================================

async function main() {
  const timestamp = new Date().toISOString();
  let redis = null;
  
  console.log(`📊 SHADOW DAILY METRICS - ${timestamp}`);
  console.log('='.repeat(60));
  
  try {
    redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      lazyConnect: true,
    });
    
    await redis.connect();
    console.log('✅ Redis conectado');
    
    // ========================================
    // EXTRAER CONTADORES
    // ========================================
    
    // Posiciones ABIERTAS
    const openPositions = [];
    const openKeys = ['executor:live:open_trades', 'executor:paper:open_trades'];
    
    for (const key of openKeys) {
      try {
        const members = await redis.smembers(key);
        for (const member of members) {
          try {
            const pos = JSON.parse(member);
            openPositions.push(pos);
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    }
    
    // Órdenes CERRADAS
    const closedOrders = [];
    let cursor = '0';
    
    do {
      const [newCursor, keys] = await redis.scan(
        cursor, 'MATCH', 'executor:*:order:*', 'COUNT', 500
      );
      cursor = newCursor;
      
      for (const key of keys) {
        try {
          const data = await redis.get(key);
          const order = JSON.parse(data);
          if (order.success === true) {
            closedOrders.push(order);
          }
        } catch { /* ignore */ }
      }
    } while (cursor !== '0');
    
    // ========================================
    // CONTADORES POR MODO
    // ========================================
    
    const liveOpen = openPositions.filter(p => getOrderMode(p) === 'LIVE').length;
    const paperOpen = openPositions.filter(p => getOrderMode(p) === 'PAPER').length;
    const shadowOpen = openPositions.filter(p => getOrderMode(p) === 'SHADOW').length;
    
    const liveClosed = closedOrders.filter(o => getOrderMode(o) === 'LIVE').length;
    const paperClosed = closedOrders.filter(o => getOrderMode(o) === 'PAPER').length;
    const shadowClosed = closedOrders.filter(o => getOrderMode(o) === 'SHADOW').length;
    
    // ========================================
    // PnL CALCULADO
    // ========================================
    
    let pnlLive = 0, pnlPaper = 0, pnlShadow = 0;
    let winsLive = 0, winsPaper = 0, winsShadow = 0;
    let totalLive = 0, totalPaper = 0, totalShadow = 0;
    
    for (const order of closedOrders) {
      const pnl = parseFloat(order.pnlAbsolute) || 0;
      const mode = getOrderMode(order);
      
      if (mode === 'LIVE') { pnlLive += pnl; totalLive++; if (pnl > 0) winsLive++; }
      else if (mode === 'PAPER') { pnlPaper += pnl; totalPaper++; if (pnl > 0) winsPaper++; }
      else if (mode === 'SHADOW') { pnlShadow += pnl; totalShadow++; if (pnl > 0) winsShadow++; }
    }
    
    // Win Rates
    const wrLive = totalLive > 0 ? (winsLive / totalLive * 100).toFixed(1) : '0.0';
    const wrPaper = totalPaper > 0 ? (winsPaper / totalPaper * 100).toFixed(1) : '0.0';
    const wrShadow = totalShadow > 0 ? (winsShadow / totalShadow * 100).toFixed(1) : '0.0';
    
    // ========================================
    // GENERAR REPORTE
    // ========================================
    
    const report = `
╔══════════════════════════════════════════════════════════════════════╗
║           SHADOW MODE DAILY METRICS REPORT                      ║
║                    ${timestamp.slice(0,10)}                       ║
╚══════════════════════════════════════════════════════════════════════╝

📈 POSICIONES ABIERTAS
────────────────────────────────────────────────────────────────
  LIVE:   ${String(liveOpen).padStart(3)}   |   PAPER: ${String(paperOpen).padStart(3)}   |   SHADOW: ${String(shadowOpen).padStart(3)}
  TOTAL:  ${String(liveOpen + paperOpen + shadowOpen).padStart(3)}

✅ OPERACIONES CERRADAS
────────────────────────────────────────────────────────────────
  LIVE:   ${String(liveClosed).padStart(3)}   |   PAPER: ${String(paperClosed).padStart(3)}   |   SHADOW: ${String(shadowClosed).padStart(3)}
  TOTAL:  ${String(liveClosed + paperClosed + shadowClosed).padStart(3)}

💰 PnL REALIZADO
────────────────────────────────────────────────────────────────
  LIVE:   ${formatPnL(pnlLive).padStart(8)}  (WR: ${wrLive}%)
  PAPER: ${formatPnL(pnlPaper).padStart(8)}  (WR: ${wrPaper}%)
  SHADOW:${formatPnL(pnlShadow).padStart(8)}  (WR: ${wrShadow}%)

📊 RESUMEN
────────────────────────────────────────────────────────────────
  Total Operaciones: ${liveClosed + paperClosed + shadowClosed}
  Win Rate Global:   ${((winsLive + winsPaper + winsShadow) / (totalLive + totalPaper + totalShadow) * 100 || 0).toFixed(1)}%

══════════════════════════════════════════════════════════════════════
`;
    
    console.log(report);
    
    // ========================================
    // GUARDAR A LOG FILE
    // ========================================
    
    try {
      const logEntry = `
--- ${timestamp} ---
LIVE: ${liveOpen}/${liveClosed} | PAPER: ${paperOpen}/${paperClosed} | SHADOW: ${shadowOpen}/${shadowClosed}
PnL: LIVE:${formatPnL(pnlLive)} PAPER:${formatPnL(pnlPaper)} SHADOW:${formatPnL(pnlShadow)}
`;
      
      fs.appendFileSync(LOG_FILE, logEntry);
      console.log(`✅ Log guardado: ${LOG_FILE}`);
    } catch (e) {
      console.log(`⚠️ No se pudo guardar log: ${e.message}`);
    }
    
    await redis.quit();
    process.exit(0);
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (redis) {
      try { await redis.quit(); } catch { /* ignore */ }
    }
    process.exit(1);
  }
}

main();