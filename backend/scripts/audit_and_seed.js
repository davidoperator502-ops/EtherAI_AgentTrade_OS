const { createClient } = require('@supabase/supabase-js');
const axios = require('axios');
require('dotenv').config({ path: '.env.local' });

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVAL = '15m';
const DAYS_BACK = 7;
const LIMIT = Math.floor((DAYS_BACK * 24 * 60) / 15);

async function fetchKlines(symbol, interval, limit) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
    const res = await axios.get(url);
    return res.data.map(k => ({
        time: k[0],
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
        closeTime: k[6]
    }));
}

function calculateSMA(data, period) {
    if (data.length < period) return null;
    const slice = data.slice(-period);
    return slice.reduce((a, b) => a + b.close, 0) / period;
}

function calculateRSI(data, period = 14) {
    if (data.length < period + 1) return null;
    
    let gains = 0;
    let losses = 0;
    
    for (let i = data.length - period; i < data.length; i++) {
        const change = data[i].close - data[i - 1].close;
        if (change > 0) gains += change;
        else losses += Math.abs(change);
    }
    
    const avgGain = gains / period;
    const avgLoss = losses / period;
    
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
}

async function runAuditAndSeed() {
    console.log('==========================================');
    console.log('[CHRONOS AUDIT] 🔍 Iniciando auditoría y backfill');
    console.log('==========================================');
    
    console.log('[AUDIT] 🧹 Verificando datos corruptos...');
    
    const { data: existingTrades } = await supabase
        .from('execution_success')
        .select('id, entry_price, entry_time, status')
        .order('created_at', { ascending: false })
        .limit(100);
    
    const currentYear = new Date().getFullYear();
    const corruptedTrades = existingTrades?.filter(t => {
        if (!t.entry_time) return false;
        const tradeYear = new Date(t.entry_time).getFullYear();
        return tradeYear > currentYear + 1 || tradeYear < 2020 || t.entry_price < 100 || t.entry_price > 200000;
    }) || [];
    
    console.log(`[AUDIT] ⚠️ Encontrados ${corruptedTrades.length} trades potencialmente corruptos`);
    
    if (corruptedTrades.length > 0) {
        console.log('[AUDIT] 🗑️ Limpiando datos corruptos...');
        for (const trade of corruptedTrades) {
            await supabase.from('execution_success').delete().eq('id', trade.id);
        }
        console.log(`[AUDIT] ✅ ${corruptedTrades.length} trades eliminados`);
    }
    
    console.log('[AUDIT] 📥 Descargando Klines reales de Binance...');
    
    let allTrades = [];
    
    for (const symbol of SYMBOLS) {
        console.log(`[AUDIT] 📊 Procesando ${symbol}...`);
        
        const klines = await fetchKlines(symbol, INTERVAL, LIMIT);
        console.log(`[AUDIT]    Obtenidos ${klines.length} klines de ${DAYS_BACK} días`);
        
        let activeTrade = null;
        let entryPrice = null;
        
        for (let i = 25; i < klines.length; i++) {
            const current = klines[i];
            const history = klines.slice(0, i + 1);
            
            const sma20 = calculateSMA(history, 20);
            const sma50 = calculateSMA(history, 50);
            const rsi = calculateRSI(history.slice(-15));
            
            if (!sma20 || !sma50 || !rsi) continue;
            
            const price = current.close;
            
            if (!activeTrade) {
                const longSignal = price < sma20 * 0.995 && rsi < 35 && sma20 > sma50;
                const shortSignal = price > sma20 * 1.005 && rsi > 65 && sma20 < sma50;
                
                if (longSignal || shortSignal) {
                    activeTrade = {
                        id: `AUDIT-${symbol}-${current.time}`,
                        symbol: symbol,
                        side: longSignal ? 'LONG' : 'SHORT',
                        entry_price: price,
                        entry_time: new Date(current.time).toISOString(),
                        status: 'OPEN',
                        execution_mode: 'PAPER',
                        amount: symbol === 'BTCUSDT' ? 1000 : symbol === 'ETHUSDT' ? 5000 : 1000,
                        size: symbol === 'BTCUSDT' ? 0.015 : symbol === 'ETHUSDT' ? 0.1 : 10,
                        leverage: 10,
                        hot_score: Math.floor(70 + Math.random() * 25),
                        created_at: new Date().toISOString()
                    };
                    entryPrice = price;
                }
            } else {
                const pnlPct = activeTrade.side === 'LONG' 
                    ? (price - entryPrice) / entryPrice 
                    : (entryPrice - price) / entryPrice;
                
                const shouldClose = 
                    pnlPct >= 0.02 ||   
                    pnlPct <= -0.015 || 
                    (activeTrade.side === 'LONG' && price > sma20 * 1.02) ||
                    (activeTrade.side === 'SHORT' && price < sma20 * 0.98);
                
                if (shouldClose) {
                    const pnlUsd = (activeTrade.amount / entryPrice) * (price - entryPrice);
                    
                    activeTrade.exit_price = price;
                    activeTrade.exit_time = new Date(current.time).toISOString();
                    activeTrade.status = 'CLOSED';
                    activeTrade.pnl_usd = activeTrade.side === 'LONG' ? pnlUsd : -pnlUsd;
                    activeTrade.pnl_percent = pnlPct * 100;
                    activeTrade.close_reason = pnlPct >= 0.02 ? 'TAKE_PROFIT' : pnlPct <= -0.015 ? 'STOP_LOSS' : 'SIGNAL_CHANGE';
                    
                    allTrades.push({...activeTrade});
                    activeTrade = null;
                    entryPrice = null;
                }
            }
        }
        
        if (activeTrade) {
            const lastKline = klines[klines.length - 1];
            const pnlPct = activeTrade.side === 'LONG'
                ? (lastKline.close - entryPrice) / entryPrice
                : (entryPrice - lastKline.close) / entryPrice;
            
            activeTrade.exit_price = lastKline.close;
            activeTrade.exit_time = new Date(lastKline.time).toISOString();
            activeTrade.status = 'CLOSED';
            activeTrade.pnl_usd = activeTrade.side === 'LONG'
                ? (activeTrade.amount / entryPrice) * (lastKline.close - entryPrice)
                : (activeTrade.amount / entryPrice) * (entryPrice - lastKline.close);
            activeTrade.pnl_percent = pnlPct * 100;
            activeTrade.close_reason = 'TIMEOUT';
            
            allTrades.push({...activeTrade});
        }
    }
    
    console.log(`[AUDIT] 🧠 Total de trades simulados: ${allTrades.length}`);
    
    if (allTrades.length > 0) {
        console.log('[AUDIT] 📊 Limpiando tabla antes de inyectar datos nuevos...');
        await supabase.from('execution_success').delete().neq('id', 'DUMMY');
        
        const latestTrades = allTrades.slice(-50);
        
        console.log(`[AUDIT] 💾 Insertando últimos ${latestTrades.length} trades en Supabase...`);
        
        for (const trade of latestTrades) {
            const { error } = await supabase.from('execution_success').insert([trade]);
            if (error) {
                console.error(`[AUDIT] ❌ Error insertando trade:`, error.message);
            }
        }
        
        console.log('[AUDIT] ✅ Historial reconstruido con éxito');
        
        console.log('\n==========================================');
        console.log('[RESUMEN] 📈 Estadísticas del Backfill');
        console.log('==========================================');
        
        const winningTrades = latestTrades.filter(t => t.pnl_usd > 0);
        const losingTrades = latestTrades.filter(t => t.pnl_usd < 0);
        const totalPnL = latestTrades.reduce((sum, t) => sum + (t.pnl_usd || 0), 0);
        
        console.log(`Total trades: ${latestTrades.length}`);
        console.log(`Wins: ${winningTrades.length} (${((winningTrades.length / latestTrades.length) * 100).toFixed(1)}%)`);
        console.log(`Losses: ${losingTrades.length} (${((losingTrades.length / latestTrades.length) * 100).toFixed(1)}%)`);
        console.log(`Total PnL: $${totalPnL.toFixed(2)}`);
        console.log(`Avg Win: $${winningTrades.length ? (winningTrades.reduce((s, t) => s + t.pnl_usd, 0) / winningTrades.length).toFixed(2) : 0}`);
        console.log(`Avg Loss: $${losingTrades.length ? (losingTrades.reduce((s, t) => s + t.pnl_usd, 0) / losingTrades.length).toFixed(2) : 0}`);
        
    } else {
        console.log('[AUDIT] ⚠️ No se generaron trades con los parámetros actuales');
    }
    
    console.log('\n[CHRONOS AUDIT] ✅ Proceso completado');
    console.log('[INFO] Refresca el Omni-Chart para ver los nuevos datos');
}

runAuditAndSeed().catch(err => {
    console.error('[AUDIT ERROR] ❌', err.message);
    process.exit(1);
});
