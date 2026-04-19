import pg from 'pg';
const { Client } = pg;

const MIGRATION_NAME = '001_add_status_column_to_execution_success';

async function runMigration() {
    const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
    
    if (!databaseUrl) {
        console.error(`[${MIGRATION_NAME}] ❌ DATABASE_URL no encontrada`);
        process.exit(1);
    }

    const client = new Client({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized: false }
    });

    try {
        await client.connect();
        console.log(`[${MIGRATION_NAME}] 🔗 Conectado a PostgreSQL`);

        const checkColumn = await client.query(`
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name = 'execution_success' AND column_name = 'status'
        `);

        if (checkColumn.rows.length === 0) {
            console.log(`[${MIGRATION_NAME}] ⚠️ Columna 'status' no existe. Agregándola...`);
            
            await client.query(`
                ALTER TABLE execution_success 
                ADD COLUMN status VARCHAR(20) DEFAULT 'OPEN' 
                CHECK (status IN ('OPEN', 'CLOSED'))
            `);
            
            console.log(`[${MIGRATION_NAME}] ✅ Columna 'status' agregada correctamente`);
        } else {
            console.log(`[${MIGRATION_NAME}] ℹ️ Columna 'status' ya existe`);
        }

        const checkCloseReason = await client.query(`
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name = 'execution_success' AND column_name = 'close_reason'
        `);

        if (checkCloseReason.rows.length === 0) {
            console.log(`[${MIGRATION_NAME}] ⚠️ Columna 'close_reason' no existe. Agregándola...`);
            
            await client.query(`
                ALTER TABLE execution_success 
                ADD COLUMN close_reason TEXT 
                CHECK (close_reason IN ('TAKE_PROFIT', 'STOP_LOSS', 'MANUAL', 'TIMEOUT', 'SIGNAL_CHANGE'))
            `);
            
            console.log(`[${MIGRATION_NAME}] ✅ Columna 'close_reason' agregada correctamente`);
        } else {
            console.log(`[${MIGRATION_NAME}] ℹ️ Columna 'close_reason' ya existe`);
        }

        console.log(`[${MIGRATION_NAME}] ✅ Migración completada`);

    } catch (error) {
        console.error(`[${MIGRATION_NAME}] ❌ Error:`, error.message);
        process.exit(1);
    } finally {
        await client.end();
    }
}

runMigration();
