import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function createTradesTable() {
    console.log('[SUPABASE] Verificando conexión...');
    
    const { data, error } = await supabase.from('trades').select('id').limit(1);
    
    if (error && error.code === '42P01') {
        console.log('[SUPABASE] Tabla no existe, creando...');
        
        const createSQL = `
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
                created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            );
            
            CREATE INDEX IF NOT EXISTS idx_trades_exit_time ON trades(exit_time DESC);
            CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);
            CREATE INDEX IF NOT EXISTS idx_trades_regime ON trades(regime);
        `;
        
        const { error: createError } = await supabase.rpc('exec_sql', { sql: createSQL });
        
        if (createError) {
            console.log('[SUPABASE] Error creando tabla:', createError.message);
            console.log('[SUPABASE] Intentando método alternativo...');
            
            const testTrade = {
                id: 'test-init-1',
                symbol: 'BTCUSDT',
                direction: 'LONG',
                entry_price: 42000,
                exit_price: 43000,
                pnl: 100,
                pnl_percent: 2.38,
                entry_time: Date.now(),
                exit_time: Date.now(),
                regime: 'TREND',
                created_at: new Date().toISOString()
            };
            
            const { error: insertError } = await supabase.from('trades').insert(testTrade);
            
            if (insertError && insertError.code !== '23505') {
                console.log('[SUPABASE] Error en insert de prueba:', insertError.message);
                return;
            }
            
            if (!insertError || insertError.code === '23505') {
                await supabase.from('trades').delete().eq('id', 'test-init-1');
                console.log('[SUPABASE] ✅ Tabla verificada y creada');
            }
        } else {
            console.log('[SUPABASE] ✅ Tabla creada exitosamente');
        }
    } else if (error) {
        console.log('[SUPABASE] Error:', error.message);
    } else {
        console.log('[SUPABASE] ✅ Tabla ya existe');
    }
}

createTradesTable();
