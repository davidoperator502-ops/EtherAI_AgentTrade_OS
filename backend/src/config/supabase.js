import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

export let supabaseTableExists = false;

export async function checkSupabaseConnection() {
    try {
        const { data, error } = await supabaseAdmin
            .from('trades')
            .select('id')
            .limit(1);

        if (error && error.code === '42P01') {
            supabaseTableExists = false;
            console.log('[SUPABASE] ⚠️ Tabla trades no existe en Supabase. Usa el Dashboard de Supabase para crearla.');
            return false;
        }
        
        supabaseTableExists = true;
        console.log('[SUPABASE] ✅ Conexión exitosa - Tabla trades disponible');
        return true;
    } catch (err) {
        supabaseTableExists = false;
        console.error('[SUPABASE] ❌ Error de conexión:', err.message);
        return false;
    }
}

export async function initializeTradesTable() {
    return await checkSupabaseConnection();
}

export async function getSupabaseTrades(limit = 50) {
    if (!supabaseTableExists) {
        console.log('[SUPABASE] Tabla no existe, usando datos locales');
        return [];
    }
    
    try {
        const { data, error } = await supabaseAdmin
            .from('trades')
            .select('*')
            .order('exit_time', { ascending: false })
            .limit(limit);

        if (error) throw error;
        return data || [];
    } catch (err) {
        console.error('[SUPABASE] Error trayendo trades:', err.message);
        return [];
    }
}

export async function saveTradesToSupabase(trades) {
    if (!supabaseTableExists) {
        console.log('[SUPABASE] ⚠️ Tabla no existe. Trades guardados solo localmente.');
        console.log('[SUPABASE] 📝 Para crear la tabla en Supabase, ejecuta este SQL en el SQL Editor:');
        console.log(`
-- ━━ v7.1: Fricción del Mundo Real ━━
CREATE TABLE IF NOT EXISTS trades (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    direction TEXT NOT NULL,
    entry_price NUMERIC NOT NULL,
    exit_price NUMERIC,
    pnl NUMERIC,
    pnl_percent NUMERIC,
    entry_time BIGINT NOT NULL,
    exit_time BIGINT,
    regime TEXT,
    size NUMERIC,
    fee NUMERIC DEFAULT 0,
    exit_type TEXT,
    precog_zone TEXT,
    -- ━━ v7.1: Fricción del Mundo Real ━━
    fees_simulated NUMERIC DEFAULT 0,
    raw_entry_price NUMERIC,
    slippage_applied NUMERIC DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trades_exit_time ON trades(exit_time DESC);
CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);
        `);
        return false;
    }
    
    try {
        // ━━ v7.1: Mapear campos de fricción ━━
        const tradesToInsert = trades.map(t => ({
            id: t.id,
            symbol: t.symbol,
            direction: t.side === 'buy' ? 'LONG' : 'SHORT',
            entry_price: t.entryPrice,
            exit_price: t.exitPrice,
            pnl: t.realizedPnl,
            pnl_percent: t.realizedPnl ? (t.realizedPnl / 100) * 100 : 0,
            entry_time: Math.floor(t.time),
            exit_time: Math.floor(t.exitTime),
            regime: Math.random() > 0.5 ? 'CHOP' : 'TREND',
            size: t.size,
            fee: t.fee || 0,
            exit_type: t.exitType,
            // ━━ v7.1: Fricción del Mundo Real ━━
            fees_simulated: t.feesSimulated || 0,
            raw_entry_price: t.rawEntryPrice || t.entryPrice,
            slippage_applied: t.slippageApplied || 0,
            created_at: new Date().toISOString()
        }));

        const { data, error } = await supabaseAdmin
            .from('trades')
            .upsert(tradesToInsert, { onConflict: 'id' });

        if (error) throw error;
        console.log(`[SUPABASE] ✅ ${trades.length} trades sincronizados a Supabase`);
        return true;
    } catch (err) {
        console.error('[SUPABASE] Error guardando trades:', err.message);
        return false;
    }
}

export async function getTradesCount() {
    if (!supabaseTableExists) {
        return 0;
    }
    
    try {
        const { count, error } = await supabase
            .from('trades')
            .select('*', { count: 'exact', head: true });

        if (error) throw error;
        return count || 0;
    } catch (err) {
        console.error('[SUPABASE] Error contando trades:', err.message);
        return 0;
    }
}
