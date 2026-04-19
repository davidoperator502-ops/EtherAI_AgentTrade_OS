-- ============================================
-- REAPER PROTOCOL - UPGRADE DB SCHEMA
-- ============================================
-- Ejecuta este script en Supabase SQL Editor
-- Para agregar columnas necesarias para cierre de trades
-- ============================================

-- ============================================
-- 1. CREAR TABLA: execution_success (si no existe)
-- ============================================
CREATE TABLE IF NOT EXISTS execution_success (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('LONG', 'SHORT', 'buy', 'sell')),
    entry_price NUMERIC NOT NULL,
    exit_price NUMERIC,
    size NUMERIC DEFAULT 1,
    entry_time TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    exit_time TIMESTAMP WITH TIME ZONE,
    pnl_usd NUMERIC,
    pnl_percent NUMERIC,
    close_reason TEXT CHECK (close_reason IN ('TAKE_PROFIT', 'STOP_LOSS', 'MANUAL', 'TIMEOUT', 'SIGNAL_CHANGE')),
    status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    execution_mode TEXT DEFAULT 'PAPER' CHECK (execution_mode IN ('PAPER', 'LIVE')),
    hot_score NUMERIC DEFAULT 0,
    amount NUMERIC DEFAULT 100,
    leverage NUMERIC DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- 2. SI execution_success YA EXISTE, AGREGAR COLUMNAS FALTANTES
-- ============================================
ALTER TABLE execution_success 
ADD COLUMN IF NOT EXISTS exit_price NUMERIC,
ADD COLUMN IF NOT EXISTS exit_time TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS pnl_usd NUMERIC,
ADD COLUMN IF NOT EXISTS pnl_percent NUMERIC,
ADD COLUMN IF NOT EXISTS close_reason TEXT,
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'OPEN',
ADD COLUMN IF NOT EXISTS execution_mode TEXT DEFAULT 'PAPER',
ADD COLUMN IF NOT EXISTS hot_score NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS amount NUMERIC DEFAULT 100,
ADD COLUMN IF NOT EXISTS leverage NUMERIC DEFAULT 1,
ADD COLUMN IF NOT EXISTS size NUMERIC DEFAULT 1;

-- ============================================
-- 3. CREAR ÍNDICES PARA OPTIMIZAR CONSULTAS DEL REAPER
-- ============================================
CREATE INDEX IF NOT EXISTS idx_execution_success_status ON execution_success(status);
CREATE INDEX IF NOT EXISTS idx_execution_success_symbol ON execution_success(symbol);
CREATE INDEX IF NOT EXISTS idx_execution_success_entry_time ON execution_success(entry_time);
CREATE INDEX IF NOT EXISTS idx_execution_success_side ON execution_success(side);

-- ============================================
-- 4. CONFIGURAR RLS (DESACTIVADO PARA API)
-- ============================================
ALTER TABLE execution_success DISABLE ROW LEVEL SECURITY;

-- ============================================
-- 5. PERMISOS
-- ============================================
GRANT ALL ON execution_success TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ============================================
-- 6. VERIFICAR ESTRUCTURA
-- ============================================
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns 
WHERE table_name = 'execution_success'
ORDER BY ordinal_position;

-- ============================================
-- LISTO! El Reaper puede теперь operar.
-- ============================================
