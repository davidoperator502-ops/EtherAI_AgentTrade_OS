#!/usr/bin/env node
/**
 * EtherAI AgentTrade OS v7.1 - OPERACIÓN CRISTAL
 * Extracción Forense a CSV para Certificación de Operaciones
 * 
 * Conecta a Redis, escanea order:trade-* y genera CSV para auditoría.
 */

import Redis from 'ioredis';
import fs from 'fs';
import path from 'path';

// ============================================
// CONFIGURACIÓN
// ============================================
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const OUTPUT_FILE = 'EtherAI_Certificado_Operaciones.csv';

// ============================================
// UTILIDADES DE FORMATEO
// ============================================

/**
 * Convierte timestamp en milisegundos a formato ISO legible
 * @param {number} timestamp - Timestamp en milisegundos
 * @returns {string} - Fecha formateada YYYY-MM-DD HH:mm:ss UTC
 */
function formatTimestamp(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

/**
 * Parsea un string JSON seguro
 * @param {string} jsonString - String JSON a parsear
 * @returns {object|null} - Objeto parseado o null si falla
 */
function safeJsonParse(jsonString) {
  try {
    return JSON.parse(jsonString);
  } catch (e) {
    console.error('⚠️ Error parseando JSON:', e.message);
    return null;
  }
}

// ============================================
// EXTRACTOR FORENSE
// ============================================

/**
 * Extrae todas las operaciones escaneando claves order:trade-*
 * @param {Redis} redis - Instancia de Redis
 * @returns {Array} - Array de operaciones parseadas
 */
async function extractAllOrders(redis) {
  const orders = [];
  
  // Escanear todas las claves order:trade-*
  let cursor = '0';
  do {
    const [newCursor, keys] = await redis.scan(cursor, 'MATCH', 'order:trade-*', 'COUNT', 100);
    cursor = newCursor;
    
    for (const key of keys) {
      const data = await redis.get(key);
      const order = safeJsonParse(data);
      if (order) {
        orders.push(order);
      }
    }
  } while (cursor !== '0');
  
  return orders;
}

/**
 * Genera una fila CSV formateada
 * @param {object} trade - Objeto de trade
 * @returns {string} - Fila CSV
 */
function formatCsvRow(trade) {
  // Mapear datos del formato real de Redis
  const {
    tradeId,
    symbol,
    side,
    size,
    entryPrice,
    stopLoss,
    executionMode,
    success,
    timestamp,
    exitPrice,
    pnl,
    pnlPercent,
    closeReason
  } = trade;

  // Escapar comas y comillas para CSV
  const escapeCsv = (val) => {
    if (val === undefined || val === null) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // Mapear side (buy/sell) a dirección (LONG/SHORT)
  const direction = side === 'buy' ? 'LONG' : side === 'sell' ? 'SHORT' : side || '';
  
  // Determinar modo
  const modo = executionMode === 'LIVE' ? 'LIVE' : executionMode === 'PAPER' ? 'PAPER' : executionMode || 'UNKNOWN';
  
  // Calcular duración si hay exit timestamp
  const durationMinutes = trade.exitTimestamp 
    ? Math.round((trade.exitTimestamp - timestamp) / 60000) 
    : '';

  const columns = [
    escapeCsv(tradeId || ''),
    escapeCsv(modo),
    escapeCsv('CRYPTO'), // Sector hardcodeado
    escapeCsv(symbol || ''),
    escapeCsv(direction),
    escapeCsv(entryPrice || ''),
    escapeCsv(exitPrice || ''),
    escapeCsv(size || ''),
    escapeCsv(trade.leverage || '1'), // Default 1x leverage
    escapeCsv(pnl || ''),
    escapeCsv(pnlPercent || ''),
    escapeCsv(durationMinutes),
    escapeCsv(closeReason || stopLoss || ''), // Gatillo de cierre
    escapeCsv(formatTimestamp(timestamp)),
    escapeCsv(formatTimestamp(trade.exitTimestamp))
  ];

  return columns.join(',');
}

// ============================================
// MAIN
// ============================================

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║      ETHERAI AGENTTRADE OS v7.1 - OPERACIÓN CRISTAL              ║');
  console.log('║           Extracción Forense a CSV - CERTIFICACIÓN              ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log('');

  let redis = null;

  try {
    // Conectar a Redis
    console.log(`🔌 Conectando a Redis en ${REDIS_HOST}:${REDIS_PORT}...`);
    redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      lazyConnect: true,
      retryStrategy: (times) => {
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      }
    });

    await redis.connect();
    console.log('✅ Conexión a Redis establecida');
    console.log('');

    // Extraer historial de operaciones
    console.log('📜 Escaneando order:trade-* en Redis...');
    const allOrders = await extractAllOrders(redis);
    console.log(`   ✅ ${allOrders.length} órdenes trovadas`);
    console.log('');

    // Separar por modo
    const liveOrders = allOrders.filter(o => o.executionMode === 'LIVE');
    const paperOrders = allOrders.filter(o => o.executionMode === 'PAPER');

    if (allOrders.length === 0) {
      console.log('⚠️ No se encontraron operaciones en el historial');
      // Generar archivo vacío con cabecera
      const headers = [
        'ID_Operacion',
        'Modo',
        'Sector',
        'Simbolo',
        'Direccion',
        'Precio_Entrada',
        'Precio_Salida',
        'Tamano_Posicion',
        'Apalancamiento',
        'PnL_USD',
        'PnL_Porcentaje',
        'Duracion_Minutos',
        'Gatillo_Cierre',
        'Hora_Apertura_UTC',
        'Hora_Cierre_UTC'
      ].join(',');

      fs.writeFileSync(OUTPUT_FILE, headers + '\n', 'utf8');
      console.log(`✅ Archivo ${OUTPUT_FILE} generado (vacío)`);
      await redis.quit();
      process.exit(0);
    }

    // Ordenar por timestamp (más reciente primero)
    allOrders.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    // Generar CSV
    console.log('📊 Generando archivo CSV...');

    const headers = [
      'ID_Operacion',
      'Modo',
      'Sector',
      'Simbolo',
      'Direccion',
      'Precio_Entrada',
      'Precio_Salida',
      'Tamano_Posicion',
      'Apalancamiento',
      'PnL_USD',
      'PnL_Porcentaje',
      'Duracion_Minutos',
      'Gatillo_Cierre',
      'Hora_Apertura_UTC',
      'Hora_Cierre_UTC'
    ].join(',');

    const csvRows = allOrders.map(trade => formatCsvRow(trade));
    const csvContent = [headers, ...csvRows].join('\n');

    fs.writeFileSync(OUTPUT_FILE, csvContent, 'utf8');

    // ============================================
    // RESUMEN ESTADÍSTICO
    // ============================================
    console.log('');
    console.log('═══════════════════════════════════════════���═════════════════════════');
    console.log('                         RESUMEN FORENSE');
    console.log('═════════════════════════════════════════════════════════════════════');

    const liveCount = liveOrders.length;
    const paperCount = paperOrders.length;
    
    // Calcular PnLTotal si está disponible
    const totalPnLLive = liveOrders.reduce((sum, t) => sum + (parseFloat(t.pnl) || 0), 0);
    const totalPnLPaper = paperOrders.reduce((sum, t) => sum + (parseFloat(t.pnl) || 0), 0);
    
    // Contar exitosas
    const liveSuccess = liveOrders.filter(o => o.success === true).length;
    const paperSuccess = paperOrders.filter(o => o.success === true).length;

    console.log(`📈 Total operaciones: ${allOrders.length}`);
    console.log(`   - LIVE:  ${liveCount} (${liveSuccess} exitosas)`);
    console.log(`   - PAPER: ${paperCount} (${paperSuccess} exitosas)`);
    console.log('');
    console.log(`💰 PnL acumulado:`);
    console.log(`   - LIVE:  $${totalPnLLive.toFixed(2)}`);
    console.log(`   - PAPER: $${totalPnLPaper.toFixed(2)}`);
    console.log('');
    console.log(`✅ Certificado generado exitosamente: ${OUTPUT_FILE}`);
    console.log(`📂 Ubicación: ${path.resolve(OUTPUT_FILE)}`);
    console.log('');

    // Cerrar conexión
    await redis.quit();
    console.log('🔌 Conexión a Redis cerrada');

  } catch (error) {
    console.error('❌ Error durante la extracción:', error.message);
    if (redis) {
      try {
        await redis.quit();
      } catch (e) {
        // Ignorar errores al cerrar
      }
    }
    process.exit(1);
  }
}

// Ejecutar
main();