/**
 * ETHERAI FORESIGHT - QUANTUM BRIDGE
 * ====================================
 * Machine Learning Data Exporter
 * 
 * FASE 2: Extrae predicciones resueltas, calcula features,
 * y genera datasets para K-Means y PyTorch.
 * 
 * EJECUCIÓN: node scripts/wf-ml-export.cjs
 * 
 * OUTPUT:
 * - data/ml/foresight_training_data.csv
 * - data/ml/foresight_tensors.json
 * 
 * Features calculadas:
 * - hour_of_day, atr_pct, risk_reward, direction_encoded
 * - target_success, target_rmse
 */

const Redis = require('ioredis');
const fs = require('fs');
const path = require('path');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const OUTPUT_DIR = path.join(__dirname, '../data/ml');
const OUTPUT_CSV = path.join(OUTPUT_DIR, 'foresight_training_data.csv');
const OUTPUT_JSON = path.join(OUTPUT_DIR, 'foresight_tensors.json');

const CATEGORIES = {
    win: 'TP_HIT',
    loss: 'SL_HIT',
    holding: 'HOLDING'
};

// ========================
// REDIS CONNECTION
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log('[ML-EXPORT] ✅ Redis conectado'));
redis.on('error', (err) => console.error('[ML-EXPORT] ❌ Redis error:', err.message));

// ========================
// FEATURE ENGINEERING
// ========================
function extractHourOfDay(timestamp) {
    return new Date(timestamp).getUTCHours();
}

function calculateATRPercent(atr, entryPrice) {
    const atrVal = parseFloat(atr);
    const priceVal = parseFloat(entryPrice);
    if (priceVal <= 0) return 0;
    return (atrVal / priceVal) * 100;
}

function calculateRiskReward(tpMult, slMult) {
    const tp = parseFloat(tpMult);
    const sl = parseFloat(slMult);
    if (sl <= 0) return 0;
    return tp / sl;
}

function encodeDirection(direction) {
    return direction === 'LONG' ? 1 : -1;
}

function encodeSignalType(reason) {
    if (!reason) return 0;
    const r = reason.toLowerCase();
    if (r.includes('sweep') || r.includes('sniper')) return 3;  // Highest signal
    if (r.includes('order block') || r.includes('ob')) return 2;
    if (r.includes('fvg') || r.includes('fair value')) return 1;
    return 0;  // Phase 1 / unknown
}

function calculateTargetSuccess(outcome, pnlPercent) {
    // 1 if TP_HIT or positive PnL, else 0
    if (outcome === 'TP_HIT') return 1;
    const pnl = parseFloat(pnlPercent);
    return pnl > 0 ? 1 : 0;
}

function calculateTargetRMSE(error) {
    return parseFloat(Math.abs(error));
}

// ========================
// DATA PROCESSING
// ========================
async function processResolvedPredictions() {
    console.log('[ML-EXPORT] ═══════════════════════════════════════════');
    console.log('[ML-EXPORT] 🔬 QUANTUM BRIDGE - ML DATA EXPORTER');
    console.log('[ML-EXPORT] ═══════════════════════════════════════════\n');
    
    // Get all resolved predictions
    const resolvedKey = 'foresight:predictions:resolved';
    const rawData = await redis.hgetall(resolvedKey);
    
    if (!rawData || Object.keys(rawData).length === 0) {
        console.log('[ML-EXPORT] ⚠️ No hay predicciones resueltas en Redis');
        return null;
    }
    
    console.log(`[ML-EXPORT] 📊 Leyendo ${Object.keys(rawData).length} predicciones resueltas...`);
    
    // Parse all records
    const records = [];
    const tensorData = [];
    
    for (const [key, value] of Object.entries(rawData)) {
        try {
            const record = JSON.parse(value);
            
            // Parse numeric fields
            const entryPrice = parseFloat(record.entryPrice);
            const atr = parseFloat(record.atr);
            const slPrice = parseFloat(record.slPrice);
            const tpPrice = parseFloat(record.tpPrice);
            const expectedPrice = parseFloat(record.expectedPrice);
            const actualClose = parseFloat(record.actualClose);
            const pnlPercent = parseFloat(record.pnlPercent);
            const error = parseFloat(record.error);
            const timestamp = parseInt(record.timestamp);
            const targetTimestamp = parseInt(record.targetTimestamp);
            const judgedAt = parseInt(record.judgedAt);
            
            // Calculate features
            const feature = {
                // ID
                id: key,
                symbol: record.symbol,
                
                // Time features
                hour_of_day: extractHourOfDay(timestamp),
                target_hour_of_day: extractHourOfDay(targetTimestamp),
                judged_hour_of_day: extractHourOfDay(judgedAt),
                
                // Price features
                entry_price: entryPrice,
                actual_close: actualClose,
                expected_price: expectedPrice,
                
                // Volatility features
                atr_absolute: atr,
                atr_pct: calculateATRPercent(atr, entryPrice),
                
                // Risk/Reward features
                sl_price: slPrice,
                tp_price: tpPrice,
                stoploss_pct: ((entryPrice - slPrice) / entryPrice) * 100,
                takeprofit_pct: ((tpPrice - entryPrice) / entryPrice) * 100,
                risk_reward: calculateRiskReward(record.takeProfitMult, record.stopLossMult),
                
                // Direction
                direction: record.direction,
                direction_encoded: encodeDirection(record.direction),
                
                // SMC Signal (Phase 2)
                reason: record.reason || record.smcReason || record.signalType || 'Phase1',
                signal_type: encodeSignalType(record.reason || record.smcReason || record.signalType),
                
                // Prediction features
                expected_move: parseFloat(record.expectedMove),
                price_moved: parseFloat(record.priceMoved),
                
                // Target labels
                outcome: record.outcome,
                target_success: calculateTargetSuccess(record.outcome, pnlPercent),
                target_pnl: pnlPercent,
                target_rmse: calculateTargetRMSE(error),
                
                // Metadata
                timestamp: timestamp,
                target_timestamp: targetTimestamp,
                judged_at: judgedAt,
                snapshot_id: record.snapshotId
            };
            
            records.push(feature);
            
            // Tensor format (for PyTorch)
            const tensor = [
                feature.hour_of_day / 24,                    // Normalized hour
                feature.atr_pct / 10,                     // Normalized ATR %
                feature.risk_reward / 5,                   // Normalized RR
                feature.direction_encoded,                 // -1 or 1
                feature.sl_price / entryPrice,          // Normalized SL
                feature.tp_price / entryPrice,          // Normalized TP
                feature.entry_price / 100000,           // Normalized price (BTC scale)
                feature.signal_type / 3,                // Normalized signal type (0-1)
            ];
            
            tensorData.push({
                input: tensor,
                target_success: feature.target_success,
                target_rmse: feature.target_rmse,
                target_pnl: feature.target_pnl / 10,   // Normalized
                symbol: record.symbol
            });
            
        } catch (e) {
            console.warn(`[ML-EXPORT] ⚠️ Error procesando ${key}: ${e.message}`);
        }
    }
    
    console.log(`[ML-EXPORT] ✅ ${records.length} registros procesados`);
    
    return { records, tensorData };
}

// ========================
// EXPORTERS
// ========================
async function exportToCSV(records) {
    console.log('[ML-EXPORT] ═══════════════════════════════════════════');
    console.log('[ML-EXPORT] 📁 Exportando a CSV...');
    
    // Ensure directory exists
    if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        console.log(`[ML-EXPORT] 📂 Directorio creado: ${OUTPUT_DIR}`);
    }
    
    // CSV Headers
    const headers = [
        'id', 'symbol', 
        'hour_of_day', 'target_hour_of_day', 'judged_hour_of_day',
        'entry_price', 'actual_close', 'expected_price',
        'atr_absolute', 'atr_pct',
        'sl_price', 'tp_price', 'stoploss_pct', 'takeprofit_pct', 'risk_reward',
        'direction', 'direction_encoded',
        'reason', 'signal_type',
        'expected_move', 'price_moved',
        'outcome', 'target_success', 'target_pnl', 'target_rmse',
        'timestamp', 'target_timestamp', 'judged_at', 'snapshot_id'
    ].join(',');
    
    // CSV Rows
    const rows = records.map(r => [
        r.id,
        r.symbol,
        r.hour_of_day,
        r.target_hour_of_day,
        r.judged_hour_of_day,
        r.entry_price.toFixed(6),
        r.actual_close.toFixed(6),
        r.expected_price.toFixed(6),
        r.atr_absolute.toFixed(6),
        r.atr_pct.toFixed(6),
        r.sl_price.toFixed(6),
        r.tp_price.toFixed(6),
        r.stoploss_pct.toFixed(6),
        r.takeprofit_pct.toFixed(6),
        r.risk_reward.toFixed(4),
        r.direction,
        r.direction_encoded,
        `"${r.reason}"`,
        r.signal_type,
        r.expected_move.toFixed(6),
        r.price_moved.toFixed(6),
        r.outcome,
        r.target_success,
        r.target_pnl.toFixed(4),
        r.target_rmse.toFixed(6),
        r.timestamp,
        r.target_timestamp,
        r.judged_at,
        r.snapshot_id
    ].join(','));
    
    const csvContent = [headers, ...rows].join('\n');
    
    fs.writeFileSync(OUTPUT_CSV, csvContent);
    console.log(`[ML-EXPORT] ✅ CSV guardado: ${OUTPUT_CSV}`);
    console.log(`[ML-EXPORT] 📊 ${records.length} filas exportadas`);
}

async function exportToJSON(tensorData) {
    console.log('[ML-EXPORT] 📁 Exportando a JSON (tensors)...');
    
    // Ensure directory exists
    if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }
    
    // JSON structure optimized for PyTorch
    const torchData = {
        metadata: {
            version: '1.0.0',
            created_at: new Date().toISOString(),
            total_samples: tensorData.length,
            description: 'EtherAI Foresight ML Training Dataset'
        },
        tensor_config: {
            input_dim: 8,
            input_normalization: {
                hour_of_day: { min: 0, max: 24 },
                atr_pct: { min: 0, max: 10 },
                risk_reward: { min: 0, max: 5 },
                direction_encoded: { min: -1, max: 1 },
                sl_price: { min: 0.95, max: 1.05 },
                tp_price: { min: 0.95, max: 1.05 },
                entry_price: { min: 0, max: 100000 }
            },
            target_success: { dim: 1, type: 'binary' },
            target_rmse: { dim: 1, type: 'regression' },
            target_pnl: { dim: 1, type: 'regression' }
        },
        data: tensorData
    };
    
    fs.writeFileSync(OUTPUT_JSON, JSON.stringify(torchData, null, 2));
    console.log(`[ML-EXPORT] ✅ JSON guardado: ${OUTPUT_JSON}`);
    console.log(`[ML-EXPORT] 📊 ${tensorData.length} tensores exportados`);
}

// ========================
// STATISTICS
// ========================
function printStatistics(records) {
    console.log('\n[ML-EXPORT] ═══════════════════════════════════════════');
    console.log('[ML-EXPORT] 📈 ESTADÍSTICAS DEL DATASET');
    console.log('[ML-EXPORT] ═════════���═���═══════════════════════════════');
    
    // Symbol distribution
    const symbols = {};
    records.forEach(r => {
        symbols[r.symbol] = (symbols[r.symbol] || 0) + 1;
    });
    
    console.log('\n[ML-EXPORT] 📊 Distribución por símbolo:');
    Object.entries(symbols)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .forEach(([sym, count]) => {
            console.log(`[ML-EXPORT]   ${sym.padEnd(10)}: ${count}`);
        });
    
    // Outcome distribution
    const outcomes = { TP_HIT: 0, SL_HIT: 0, HOLDING: 0 };
    records.forEach(r => {
        if (outcomes[r.outcome] !== undefined) outcomes[r.outcome]++;
    });
    
    console.log('\n[ML-EXPORT] 🎯 Distribución de resultados:');
    console.log(`[ML-EXPORT]   Take Profit: ${outcomes.TP_HIT} (${(outcomes.TP_HIT/records.length*100).toFixed(1)}%)`);
    console.log(`[ML-EXPORT]   Stop Loss:  ${outcomes.SL_HIT} (${(outcomes.SL_HIT/records.length*100).toFixed(1)}%)`);
    console.log(`[ML-EXPORT]   Holding:  ${outcomes.HOLDING} (${(outcomes.HOLDING/records.length*100).toFixed(1)}%)`);
    
    // Success rate
    const success = records.filter(r => r.target_success === 1).length;
    console.log(`\n[ML-EXPORT] ✅ Tasa de éxito: ${success}/${records.length} (${(success/records.length*100).toFixed(1)}%)`);
    
    // Average RMSE
    const avgRmse = records.reduce((s, r) => s + r.target_rmse, 0) / records.length;
    console.log(`[ML-EXPORT] 📉 RMSE promedio: ${avgRmse.toFixed(4)}`);
    
    // Hour distribution
    const hours = {};
    records.forEach(r => {
        hours[r.hour_of_day] = (hours[r.hour_of_day] || 0) + 1;
    });
    
    console.log('\n[ML-EXPORT] 🕐 Distribución por hora UTC:');
    Object.entries(hours)
        .sort((a, b) => a[0] - b[0])
        .forEach(([hour, count]) => {
            const bar = '█'.repeat(Math.floor(count / 3));
            console.log(`[ML-EXPORT]   ${hour.padStart(2, '0')}:00 - ${count.toString().padStart(2)} ${bar}`);
        });
}

// ========================
// MAIN
// ========================
async function main() {
    console.log('[ML-EXPORT] 🚀 Iniciando Quantum Bridge...');
    console.log('[ML-EXPORT] 🎯 Extrayendo datos para Machine Learning\n');
    
    try {
        // Process data
        const { records, tensorData } = await processResolvedPredictions();
        
        if (!records || records.length === 0) {
            console.log('[ML-EXPORT] ❌ No hay datos para exportar');
            await redis.quit();
            process.exit(1);
        }
        
        // Export to CSV
        await exportToCSV(records);
        
        // Export to JSON
        await exportToJSON(tensorData);
        
        // Print statistics
        printStatistics(records);
        
        // Summary
        console.log('\n[ML-EXPORT] ═══════════════════════════════════════════');
        console.log('[ML-EXPORT] ✅ EXPORTACIÓN COMPLETADA');
        console.log('[ML-EXPORT] ═══════════════════════════════════════════');
        console.log(`[ML-EXPORT] 📁 CSV:  ${OUTPUT_CSV}`);
        console.log(`[ML-EXPORT] 📁 JSON: ${OUTPUT_JSON}`);
        console.log('[ML-EXPORT] 📊 Listo para K-Means y PyTorch!');
        
    } catch (e) {
        console.error(`[ML-EXPORT] ❌ Error: ${e.message}`);
        await redis.quit();
        process.exit(1);
    }
    
    await redis.quit();
    process.exit(0);
}

// Run if called directly
if (require.main === module) {
    main();
}

module.exports = { processResolvedPredictions, exportToCSV, exportToJSON };