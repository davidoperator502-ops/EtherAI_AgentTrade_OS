-- ============================================
-- ETHERAI CHRONOS MATRIX - SCHEMA SQL
-- ============================================
-- Ejecuta este script en Supabase SQL Editor
-- Para crear las tablas y populate con datos iniciales
-- ============================================

-- ============================================
-- 1. CREAR TABLA: trades
-- ============================================
DROP TABLE IF EXISTS trades CASCADE;

CREATE TABLE trades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('LONG', 'SHORT')),
    entry_price NUMERIC NOT NULL,
    exit_price NUMERIC,
    pnl NUMERIC,
    pnl_percent NUMERIC,
    entry_time BIGINT NOT NULL,
    exit_time BIGINT,
    regime TEXT,
    exit_type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Desactivar RLS
ALTER TABLE trades DISABLE ROW LEVEL SECURITY;

-- ============================================
-- 2. CREAR TABLA: hindsight_records
-- ============================================
DROP TABLE IF EXISTS hindsight_records CASCADE;

CREATE TABLE hindsight_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL,
    predicted_direction TEXT NOT NULL,
    predicted_entry NUMERIC NOT NULL,
    predicted_exit NUMERIC NOT NULL,
    actual_entry NUMERIC,
    actual_exit NUMERIC,
    pnl_realized NUMERIC,
    pnl_percent NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    miss_reason TEXT
);

ALTER TABLE hindsight_records DISABLE ROW LEVEL SECURITY;

-- ============================================
-- 3. CREAR TABLA: predictions
-- ============================================
DROP TABLE IF EXISTS predictions CASCADE;

CREATE TABLE predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL,
    target_price NUMERIC NOT NULL,
    confidence NUMERIC,
    timeframe TEXT,
    volatility_spread NUMERIC,
    predictive_log TEXT,
    regime TEXT,
    timestamp BIGINT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE predictions DISABLE ROW LEVEL SECURITY;

-- ============================================
-- 4. HABILITAR ACCESO ANÓNIMO (para API REST)
-- ============================================
GRANT ALL ON trades TO anon, authenticated;
GRANT ALL ON hindsight_records TO anon, authenticated;
GRANT ALL ON predictions TO anon, authenticated;

GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ============================================
-- 5. VERIFICAR TABLAS CREADAS
-- ============================================
SELECT 
    'trades' as table_name,
    count(*) as current_rows
FROM trades
UNION ALL
SELECT 
    'hindsight_records',
    count(*) 
FROM hindsight_records
UNION ALL
SELECT 
    'predictions',
    count(*) 
FROM predictions;

-- ============================================
-- LISTO! Ahora ejecuta:
-- cd backend && node scripts/inject-backtest.js
-- ============================================