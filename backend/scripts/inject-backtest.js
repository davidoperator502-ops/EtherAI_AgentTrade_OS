#!/usr/bin/env node

import axios from 'axios';

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';

const HEADERS = {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=minimal'
};

console.log('\n🧬 [CORTEX] 💉 THE GENESIS INJECTION');
console.log('═══════════════════════════════════════\n');

async function fetchBinanceKlines(symbol) {
    console.log(`📡 [BINANCE] ${symbol}...`);
    try {
        const res = await axios.get(
            `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1h&limit=168`
        );
        console.log(`   ✓ ${res.data.length} velas`);
        return res.data;
    } catch (e) {
        console.error(`   ✗ ${e.message}`);
        return [];
    }
}

async function insert(table, records) {
    if (!records.length) return 0;
    console.log(`📊 [${table}] Insertando ${records.length}...`);
    try {
        await axios.post(`${SUPABASE_URL}/rest/v1/${table}`, records, { headers: HEADERS });
        console.log(`   ✓ OK`);
        return records.length;
    } catch (e) {
        console.log(`   ✗ ${e.response?.status}: ${e.response?.data?.message || e.message}`);
        return 0;
    }
}

function generate(klines, symbol) {
    console.log(`🧮 [SIMULATOR] ${symbol}...`);
    const closes = klines.map(k => parseFloat(k[4]));
    const times = klines.map(k => k[0]);
    
    const trades = [], hindsight = [], predictions = [];
    
    for (let i = 5; i < closes.length; i++) {
        const ma5 = closes.slice(i - 5, i).reduce((a, b) => a + b, 0) / 5;
        const price = closes[i];
        const change = ((price - ma5) / ma5) * 100;
        const t = times[i];
        
        if (change <= -2) {
            const win = Math.random() > 0.3;
            const pnlPct = win ? (Math.random() * 3 + 1.5) : -(Math.random() * 1.5 + 0.5);
            trades.push({
                symbol, direction: 'LONG',
                entry_price: price * 0.99,
                exit_price: win ? price * 1.02 : price * 0.98,
                pnl: (price * pnlPct) / 100,
                pnl_percent: pnlPct,
                entry_time: t, exit_time: t + 3600000,
                regime: 'LOW_VOLATILITY',
                exit_type: win ? 'TAKE_PROFIT' : 'STOP_LOSS'
            });
            if (trades.length >= 10) break;
        }
        
        if (change <= -3 && Math.random() > 0.6) {
            hindsight.push({
                symbol, predicted_direction: 'LONG',
                predicted_entry: price, predicted_exit: price * 1.05,
                pnl_realized: price * 0.05, pnl_percent: 5,
                created_at: new Date(t).toISOString(),
                miss_reason: `Cupo lleno. RSI ${change.toFixed(1)}%.`
            });
            if (hindsight.length >= 5) break;
        }
    }
    
    const last = klines[klines.length - 1];
    predictions.push({
        symbol, target_price: parseFloat(last[4]) * 1.035,
        confidence: 85, timeframe: '24h',
        volatility_spread: 0.035, regime: 'BULL_TREND',
        timestamp: last[0] + 3600000
    });
    
    console.log(`   ✓ ${trades.length} trades, ${hindsight.length} hindsight, ${predictions.length} predictions`);
    return { trades, hindsight, predictions };
}

async function main() {
    const symbols = ['BTCUSDT', 'SOLUSDT', 'ETHUSDT'];
    const stats = { trades: 0, hindsight: 0, predictions: 0 };
    
    for (const sym of symbols) {
        console.log(`\n🔄 ${sym}`);
        const klines = await fetchBinanceKlines(sym);
        if (!klines.length) continue;
        
        const { trades, hindsight, predictions } = generate(klines, sym);
        stats.trades += await insert('trades', trades);
        stats.hindsight += await insert('hindsight_records', hindsight);
        stats.predictions += await insert('predictions', predictions);
    }
    
    console.log('\n═══════════════════════════════════════');
    console.log('🎯 INYECCIÓN COMPLETA');
    console.log('═══════════════════════════════════════');
    console.log(`📈 Trades: ${stats.trades}`);
    console.log(`👻 Hindsight: ${stats.hindsight}`);
    console.log(`🔮 Predictions: ${stats.predictions}`);
    console.log('═══════════════════════════════════════\n');
    
    if (stats.trades === 0) {
        console.log('⚠️  ERROR: Las tablas tienen RLS activo.');
        console.log('💡 Ve a Supabase Dashboard → SQL Editor y ejecuta:\n');
        console.log('   ALTER TABLE trades DISABLE ROW LEVEL SECURITY;');
        console.log('   ALTER TABLE hindsight_records DISABLE ROW LEVEL SECURITY;');
        console.log('   ALTER TABLE predictions DISABLE ROW LEVEL SECURITY;\n');
    } else {
        console.log('✅ Recarga /chronos!\n');
    }
}

main().catch(e => { console.error('💥', e.message); process.exit(1); });