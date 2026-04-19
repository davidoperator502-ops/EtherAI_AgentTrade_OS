import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

async function diagnose() {
    console.log('🔍 DIAGNÓSTICO DE TABLA execution_success');
    console.log('');

    console.log('1. Verificando tabla con query simple...');
    const { data, error } = await supabaseAdmin.from('execution_success').select('*').limit(1);
    console.log(`   Data: ${JSON.stringify(data)}`);
    console.log(`   Error: ${JSON.stringify(error)}`);
    console.log('');

    console.log('2. Intentando INSERT mínimo para detectar esquema...');
    const testInsert = await supabaseAdmin.from('execution_success').insert({}).select();
    console.log(`   Error: ${testInsert.error?.message}`);
    console.log(`   Details: ${testInsert.error?.details}`);
    console.log('');

    console.log('📋 ESQUEMA ESPERADO (REAPER):');
    console.log('   - id (UUID)');
    console.log('   - symbol (TEXT)');
    console.log('   - side (TEXT)');
    console.log('   - entry_price (NUMERIC)');
    console.log('   - exit_price (NUMERIC)');
    console.log('   - status (VARCHAR) ← CRÍTICO');
    console.log('   - amount (NUMERIC)');
    console.log('');
    console.log('⚠️  ACCIÓN REQUERIDA:');
    console.log('   Ejecuta en Supabase SQL Editor:');
    console.log('');
    console.log(`ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'OPEN';
ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS side TEXT;
ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS entry_price NUMERIC;
ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS exit_price NUMERIC;
ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS amount NUMERIC DEFAULT 100;
ALTER TABLE execution_success ALTER COLUMN id SET DEFAULT gen_random_uuid();`);
    console.log('');
}

diagnose();
