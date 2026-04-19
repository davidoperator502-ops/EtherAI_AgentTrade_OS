-- =============================================
-- OPERATION ETERNAL ECHO - CORTEX MEMORY SCHEMA
-- Ejecutar en Supabase SQL Editor
-- =============================================

-- Habilitar extensión UUID si no está habilitada
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =============================================
-- TABLA: Parámetros de Riesgo Persistentes
-- =============================================
CREATE TABLE IF NOT EXISTS cortex_risk_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dynamic_slippage_tolerance FLOAT NOT NULL DEFAULT 0.8,
    max_position_size FLOAT DEFAULT 10000,
    max_drawdown FLOAT DEFAULT 0.15,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insertar valor por defecto si la tabla está vacía
INSERT INTO cortex_risk_profiles (dynamic_slippage_tolerance, max_position_size, max_drawdown)
SELECT 0.8, 10000, 0.15
WHERE NOT EXISTS (SELECT 1 FROM cortex_risk_profiles);

-- =============================================
-- TABLA: Registro de Desviaciones (Post-Mortem)
-- =============================================
CREATE TABLE IF NOT EXISTS cortex_deviations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    asset VARCHAR(50) NOT NULL,
    market_class VARCHAR(50) NOT NULL,
    planned_pnl FLOAT NOT NULL DEFAULT 0,
    actual_pnl FLOAT NOT NULL DEFAULT 0,
    delta FLOAT NOT NULL DEFAULT 0,
    root_cause VARCHAR(100),
    recurrence_risk VARCHAR(20),
    historical_recurrence INTEGER DEFAULT 0,
    time_to_execution INTEGER DEFAULT 0,
    xai_data JSONB,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índice para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_cortex_deviations_timestamp ON cortex_deviations(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_cortex_deviations_market ON cortex_deviations(market_class);
CREATE INDEX IF NOT EXISTS idx_cortex_deviations_asset ON cortex_deviations(asset);

-- =============================================
-- TABLA: Historial de Ajustes del Risk Engine
-- =============================================
CREATE TABLE IF NOT EXISTS cortex_risk_adjustments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    parameter_name VARCHAR(100) NOT NULL,
    old_value FLOAT NOT NULL,
    new_value FLOAT NOT NULL,
    reason TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- TABLA: Configuración de Audio (ElevenLabs)
-- =============================================
CREATE TABLE IF NOT EXISTS cortex_audio_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    voice_id VARCHAR(100) NOT NULL DEFAULT 'EXAVITQu4vr4xnSDxMaL',
    voice_name VARCHAR(100) DEFAULT 'Rachel (Español)',
    model_id VARCHAR(100) DEFAULT 'eleven_multilingual_v2',
    stability FLOAT DEFAULT 0.5,
    similarity_boost FLOAT DEFAULT 0.75,
    is_active BOOLEAN DEFAULT true,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insertar configuración por defecto
INSERT INTO cortex_audio_config (voice_id, voice_name, model_id)
SELECT 'EXAVITQu4vr4xnSDxMaL', 'Rachel (Español)', 'eleven_multilingual_v2'
WHERE NOT EXISTS (SELECT 1 FROM cortex_audio_config);

-- =============================================
-- FUNCIÓN: Agregar desviación automáticamente
-- =============================================
CREATE OR REPLACE FUNCTION add_deviation(
    p_asset VARCHAR,
    p_market_class VARCHAR,
    p_planned_pnl FLOAT,
    p_actual_pnl FLOAT,
    p_delta FLOAT,
    p_root_cause VARCHAR,
    p_confidence FLOAT,
    p_reasoning_chain JSONB,
    p_attributions JSONB,
    p_counterfactual TEXT
) RETURNS UUID AS $$
DECLARE
    v_id UUID;
BEGIN
    INSERT INTO cortex_deviations (
        asset, market_class, planned_pnl, actual_pnl, delta,
        root_cause, recurrence_risk, time_to_execution,
        xai_data
    ) VALUES (
        p_asset, p_market_class, p_planned_pnl, p_actual_pnl, p_delta,
        p_root_cause, 
        CASE WHEN ABS(p_delta) > 20000 THEN 'High' ELSE 'Medium' END,
        FLOOR(RANDOM() * 200 + 20)::INTEGER,
        jsonb_build_object(
            'confidence', p_confidence,
            'reasoning_chain', p_reasoning_chain,
            'attributions', p_attributions,
            'counterfactual', p_counterfactual
        )
    ) RETURNING id INTO v_id;
    
    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- VERIFICAR RESULTADO
-- =============================================
SELECT 
    'cortex_risk_profiles' AS table_name,
    COUNT(*) AS row_count
FROM cortex_risk_profiles
UNION ALL
SELECT 
    'cortex_deviations' AS table_name,
    COUNT(*) AS row_count
FROM cortex_deviations
UNION ALL
SELECT 
    'cortex_risk_adjustments' AS table_name,
    COUNT(*) AS row_count
FROM cortex_risk_adjustments
UNION ALL
SELECT 
    'cortex_audio_config' AS table_name,
    COUNT(*) AS row_count
FROM cortex_audio_config;
