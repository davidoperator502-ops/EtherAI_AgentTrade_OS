#!/usr/bin/env node
/**
 * EtherAI AgentTrade OS v7.1 - AUTOMATION CRON
 * Exportación automática de CSV y notificación Telegram
 * 
 * Ejecución: cada domingo a las 00:00
 */

import Redis from 'ioredis';
import fs from 'fs';
import path from 'path';

// ============================================
// CONFIGURACIÓN
// ============================================
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const OUTPUT_DIR = '/home/davicho/EtherAI_AgentTrade_OS/backend';

// ============================================
// UTILIDADES
// ============================================

function formatTimestamp(ts) {
  if (!ts) return '';
  const date = new Date(ts);
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

function truncateId(id) {
  return id ? id.slice(-6) : '';
}

// ============================================
// EXTRACTOR
// ============================================

async function extractAllOrders(redis) {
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
        orders.push(order);
      } catch {
        // Ignorar
      }
    }
  } while (cursor !== '0');
  
  orders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return orders;
}

// ============================================
// GENERADOR CSV
// ============================================

async function generateCSV(orders) {
  const headers = [
    'ID', 'Modo', 'Symbol', 'Direction', 'EntryPrice', 'StopLoss', 
    'Size', 'Timestamp', 'Success'
  ].join(',');
  
  const rows = orders.map(order => {
    const direction = order.side === 'buy' ? 'LONG' : order.side === 'sell' ? 'SHORT' : '';
    return [
      truncateId(order.tradeId),
      order.executionMode || '',
      order.symbol || '',
      direction,
      order.entryPrice || '',
      order.stopLoss || '',
      order.size || '',
      formatTimestamp(order.timestamp),
      order.success || ''
    ].join(',');
  });
  
  const content = [headers, ...rows].join('\n');
  const filename = `etherai_audit_${new Date().toISOString().slice(0, 10)}.csv`;
  
  fs.writeFileSync(path.join(OUTPUT_DIR, filename), content, 'utf8');
  return { filename, count: orders.length };
}

// ============================================
// TELEGRAM NOTIFIER
// ============================================

async function sendTelegramMessage(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  
  if (!token || !chatId) {
    console.log('⚠️ Telegram no configurado');
    return;
  }
  
  try {
    const axios = (await import('axios')).default;
    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML'
    });
    console.log('✅ Notificación enviada');
  } catch (e) {
    console.log('⚠️ Error Telegram:', e.message);
  }
}

// ============================================
// MAIN
// ============================================

async function main() {
  console.log('🔄 Iniciando exportación automática...');
  
  let redis = null;
  
  try {
    redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      lazyConnect: true
    });
    
    await redis.connect();
    
    const orders = await extractAllOrders(redis);
    const { filename, count } = await generateCSV(orders);
    
    const liveCount = orders.filter(o => o.executionMode === 'LIVE').length;
    const paperCount = orders.filter(o => o.executionMode === 'PAPER').length;
    
    console.log(`✅ Exportación completada: ${filename} (${count} trades)`);
    
    // Mensaje Telegram
    const telegramMsg = `
🦅 <b>EtherAI - Reporte Semanal</b>

📊 <b>Total Trades:</b> ${count}
   • LIVE: ${liveCount}
   • PAPER: ${paperCount}

📁 <b>Archivo:</b> ${filename}
    `.trim();
    
    await sendTelegramMessage(telegramMsg);
    
    await redis.quit();
    process.exit(0);
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (redis) await redis.quit();
    process.exit(1);
  }
}

main();