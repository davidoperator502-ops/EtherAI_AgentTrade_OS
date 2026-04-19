import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

async function migrate() {
    console.log('🔧 MIGRAR execution_success → añadiendo status a registros existentes');
    console.log('');

    try {
        console.log('1. Obteniendo registros sin status...');
        const { data: records, error } = await supabaseAdmin
            .from('execution_success')
            .select('id, exit_price, status')
            .or('status.is.null,status.eq.');

        if (error) {
            console.error('❌ Error:', error.message);
            
            if (error.message.includes('status')) {
                console.log('');
                console.log('📋 INSTRUCCIONES MANUALES:');
                console.log('=========================');
                console.log('1. Ve a https://supabase.com/dashboard/project/agagjyeedkacydgyctwf/sql');
                console.log('2. Ejecuta este SQL:');
                console.log('');
                console.log(`ALTER TABLE execution_success ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'OPEN';`);
                console.log('');
                console.log('3. Luego ejecuta:');
                console.log(`UPDATE execution_success SET status = 'OPEN' WHERE status IS NULL;`);
                console.log('');
                return;
            }
            return;
        }

        if (!records || records.length === 0) {
            console.log('✅ No hay registros que migrar');
            return;
        }

        console.log(`📝 Encontrados ${records.length} registros sin status`);

        for (const record of records) {
            const newStatus = record.exit_price ? 'CLOSED' : 'OPEN';
            console.log(`   Actualizando ${record.id} → status='${newStatus}'`);
            
            await supabaseAdmin
                .from('execution_success')
                .update({ status: newStatus })
                .eq('id', record.id);
        }

        console.log('');
        console.log('✅ Migración completada');

    } catch (err) {
        console.error('❌ Error:', err.message);
    }
}

migrate();
