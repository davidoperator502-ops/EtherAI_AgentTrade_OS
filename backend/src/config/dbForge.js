import pg from 'pg';
const { Client } = pg;

const executeSQL = async (client, sql, tableName) => {
    try {
        await client.query(sql);
        console.log(`[OMNI-FORGE] ✅ Tabla ${tableName} verificada/creada`);
    } catch (error) {
        if (error.code === '42P07') {
            console.log(`[OMNI-FORGE] ℹ️ Tabla ${tableName} ya existe`);
        } else {
            throw error;
        }
    }
};

const autoProvisionDatabase = async () => {
    const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
    
    if (!databaseUrl) {
        console.warn("[OMNI-FORGE] ⚠️ DATABASE_URL no encontrada en variables de entorno.");
        console.warn("[OMNI-FORGE] ℹ️ Para auto-configurar, añade al archivo .env.local:");
        console.warn("[OMNI-FORGE]    DATABASE_URL=postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres");
        
        console.log("[OMNI-FORGE] ⏭️ Saltando auto-creación de tablas. Continuando con startup...");
        return false;
    }

    const client = new Client({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized: false }
    });

    try {
        console.log("[OMNI-FORGE] 🔨 Conectando al núcleo PostgreSQL de Supabase...");
        await client.connect();
        console.log("[OMNI-FORGE] ✅ Conexión establecida con PostgreSQL");

        await executeSQL(client, `
            CREATE TABLE IF NOT EXISTS execution_success (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                symbol TEXT NOT NULL,
                side TEXT NOT NULL CHECK (side IN ('LONG', 'SHORT', 'buy', 'sell')),
                entry_price NUMERIC NOT NULL,
                exit_price NUMERIC,
                size NUMERIC DEFAULT 1,
                entry_time TIMESTAMPTZ DEFAULT NOW(),
                exit_time TIMESTAMPTZ,
                pnl_usd NUMERIC,
                pnl_percent NUMERIC,
                close_reason TEXT CHECK (close_reason IN ('TAKE_PROFIT', 'STOP_LOSS', 'MANUAL', 'TIMEOUT', 'SIGNAL_CHANGE')),
                status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
                execution_mode TEXT DEFAULT 'PAPER' CHECK (execution_mode IN ('PAPER', 'LIVE')),
                hot_score NUMERIC DEFAULT 0,
                amount NUMERIC DEFAULT 100,
                leverage NUMERIC DEFAULT 1,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
        `, 'execution_success');

        await executeSQL(client, `
            CREATE TABLE IF NOT EXISTS cortex_deviations (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                asset VARCHAR(50) NOT NULL,
                market_class VARCHAR(50) NOT NULL,
                planned_pnl NUMERIC NOT NULL,
                actual_pnl NUMERIC NOT NULL,
                delta NUMERIC NOT NULL,
                root_cause VARCHAR(100) NOT NULL,
                confidence NUMERIC NOT NULL,
                reasoning_chain JSONB,
                attributions JSONB,
                counterfactual TEXT,
                timestamp TIMESTAMPTZ DEFAULT NOW()
            );
        `, 'cortex_deviations');

        await executeSQL(client, `
            CREATE TABLE IF NOT EXISTS cortex_risk_profiles (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                dynamic_slippage_tolerance NUMERIC NOT NULL DEFAULT 0.8,
                max_position_size NUMERIC DEFAULT 1000,
                max_daily_loss NUMERIC DEFAULT -100,
                take_profit_pct NUMERIC DEFAULT 0.05,
                stop_loss_pct NUMERIC DEFAULT 0.02,
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        `, 'cortex_risk_profiles');

        await client.query(`
            INSERT INTO cortex_risk_profiles (dynamic_slippage_tolerance) 
            SELECT 0.8 WHERE NOT EXISTS (SELECT 1 FROM cortex_risk_profiles);
        `);

        console.log("[OMNI-FORGE] ✅ Infraestructura de base de datos validada y auto-construida.");
        return true;
    } catch (error) {
        console.error("[OMNI-FORGE] ❌ Error al forjar la base de datos:", error.message);
        console.log("[OMNI-FORGE] ⏭️ Continuando con startup (tablas pueden existir)...");
        return false;
    } finally {
        await client.end();
    }
};

// Export for ESM compatibility
export const dbAutoProvision = autoProvisionDatabase;
export { autoProvisionDatabase };
export default { autoProvisionDatabase, dbAutoProvision };
