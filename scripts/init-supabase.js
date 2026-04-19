const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function createTradesTable() {
    console.log('[SUPABASE] Verificando conexión...');
    
    const { data, error } = await supabase.from('trades').select('id').limit(1);
    
    if (error && error.code === '42P01') {
        console.log('[SUPABASE] Tabla no existe, creando...');
        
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
            console.log('[SUPABASE] Error creando tabla:', insertError.message);
            return;
        }
        
        await supabase.from('trades').delete().eq('id', 'test-init-1');
        console.log('[SUPABASE] ✅ Tabla trades verificada y creada');
    } else if (error) {
        console.log('[SUPABASE] Error:', error.message);
    } else {
        console.log('[SUPABASE] ✅ Tabla trades ya existe');
    }
}

createTradesTable().catch(console.error);
