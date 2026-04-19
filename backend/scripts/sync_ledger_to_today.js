import { createClient } from '@supabase/supabase-js';
import axios from 'axios';
import 'dotenv/config';

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const TRADE_CAPITAL_USD = 1000;

const calculateSMA = (data, period) => {
    if (data.length < period) return null;
    return data.slice(-period).reduce((a, b) => a + b.close, 0) / period;
};

async function insertTradeDirect(trade) {
    try {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/trades`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`,
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify(trade)
        });
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error(`[APEX-SYNC] ❌ Error insertando:`, errorText);
            return false;
        }
        return true;
    } catch (err) {
        console.error(`[APEX-SYNC] ❌ Error insertando:`, err.message);
        return false;
    }
}

async function syncLedgerApex() {
    console.log('[APEX-SYNC] 🧹 Iniciando Sincronización Definitiva a $1,000 USD por trade...');

    try {
        console.log('[APEX-SYNC] 🗑️ Purgando tabla trades completa...');
        await supabase.from('trades').delete().neq('id', '00000000-0000-0000-0000-000000000000');
        console.log('[APEX-SYNC] ✅ Tabla vaciada');

        console.log('[APEX-SYNC] 📥 Descargando últimos 10 días de Binance (1000 velas de 15m)...');
        const res = await axios.get('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=15m&limit=1000');
        const klines = res.data.map(k => ({
            time: k[0],
            open: parseFloat(k[1]),
            high: parseFloat(k[2]),
            low: parseFloat(k[3]),
            close: parseFloat(k[4])
        }));

        console.log(`[APEX-SYNC] 📊 Obtenidas ${klines.length} velas. Última vela: ${new Date(klines[klines.length - 1].time).toLocaleString()}`);

        const cleanTrades = [];
        let activeTrade = null;

        console.log('[APEX-SYNC] 🧠 Simulando operaciones tácticas con $1,000 USD por trade...');

        for (let i = 20; i < klines.length; i++) {
            const currentCandle = klines[i];
            const currentPrice = currentCandle.close;
            const sma20 = calculateSMA(klines.slice(0, i + 1), 20);
            
            if (!activeTrade) {
                if (currentPrice < sma20 * 0.985) {
                    activeTrade = {
                        id: `APEX-${currentCandle.time}-LONG`,
                        symbol: 'BTCUSDT',
                        direction: 'LONG',
                        entry_price: currentPrice,
                        entry_time: currentCandle.time,
                        size: TRADE_CAPITAL_USD / currentPrice,
                        regime: 'RANGING'
                    };
                } else if (currentPrice > sma20 * 1.015) {
                    activeTrade = {
                        id: `APEX-${currentCandle.time}-SHORT`,
                        symbol: 'BTCUSDT',
                        direction: 'SHORT',
                        entry_price: currentPrice,
                        entry_time: currentCandle.time,
                        size: TRADE_CAPITAL_USD / currentPrice,
                        regime: 'TRENDING'
                    };
                }
            } else {
                let pnlPct = activeTrade.direction === 'LONG' 
                    ? (currentPrice - activeTrade.entry_price) / activeTrade.entry_price
                    : (activeTrade.entry_price - currentPrice) / activeTrade.entry_price;

                const isLastCandle = i === klines.length - 1;

                if (pnlPct >= 0.015 || pnlPct <= -0.008 || isLastCandle) {
                    activeTrade.exit_price = currentPrice;
                    activeTrade.exit_time = currentCandle.time;
                    activeTrade.pnl = parseFloat((TRADE_CAPITAL_USD * pnlPct).toFixed(2));
                    
                    cleanTrades.push({...activeTrade});
                    activeTrade = null;
                }
            }
        }

        console.log(`[APEX-SYNC] 💾 Guardando ${cleanTrades.length} operaciones en el Ledger...`);

        for (const trade of cleanTrades) {
            await insertTradeDirect(trade);
        }

        const winningTrades = cleanTrades.filter(t => t.pnl > 0);
        const losingTrades = cleanTrades.filter(t => t.pnl < 0);
        const totalPnL = cleanTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);

        console.log('\n==========================================');
        console.log('[APEX-SYNC] 📈 Resumen del Ledger');
        console.log('==========================================');
        console.log(`Capital por trade: $${TRADE_CAPITAL_USD} USD`);
        console.log(`Total trades: ${cleanTrades.length}`);
        console.log(`Wins: ${winningTrades.length}`);
        console.log(`Losses: ${losingTrades.length}`);
        console.log(`Total PnL: $${totalPnL.toFixed(2)}`);
        console.log(`Última operación: ${cleanTrades.length > 0 ? new Date(cleanTrades[cleanTrades.length - 1].exit_time).toLocaleString() : 'N/A'}`);
        console.log('==========================================');

    } catch (error) {
        console.error('[APEX-SYNC ERROR]', error.message);
    }
}

syncLedgerApex();
