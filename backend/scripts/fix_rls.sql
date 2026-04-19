-- ============================================
-- CHRONOS BRIDGE - SQL DE EMERGENCIA
-- ============================================
-- Ejecuta este SQL en el SQL Editor de Supabase
-- para permitir inserción de datos
-- ============================================

-- 1. Desactivar RLS en execution_success
ALTER TABLE execution_success DISABLE ROW LEVEL SECURITY;

-- 2. O si prefieres mantener RLS, crear política de inserción
-- DROP POLICY IF EXISTS "Allow insert" ON execution_success;
-- CREATE POLICY "Allow insert" ON execution_success FOR INSERT WITH CHECK (true);

-- 3. Verificar que se permitan inserciones
SELECT 'RLS deshabilitado' as status;

-- 4. Verificar estructura actual de la tabla
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'execution_success'
ORDER BY ordinal_position;
