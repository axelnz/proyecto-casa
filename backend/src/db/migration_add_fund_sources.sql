-- Migración: Múltiples fuentes / préstamos para Caja de Obra
CREATE TABLE IF NOT EXISTS fund_sources (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    total_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Activar RLS para bloquear acceso público vía PostgREST de Supabase
ALTER TABLE IF EXISTS public.fund_sources ENABLE ROW LEVEL SECURITY;

-- Agregar columna source_id a fund_movements (NULL = sin asignar para que puedas elegir manualmente)
ALTER TABLE IF EXISTS public.fund_movements
    ADD COLUMN IF NOT EXISTS source_id INTEGER REFERENCES fund_sources(id) ON DELETE SET NULL;

-- Cargar los 2 préstamos iniciales si la tabla está vacía
INSERT INTO fund_sources (name, total_amount, description)
SELECT 'Préstamo Papá', 9000000.00, 'Préstamo inicial 1'
WHERE NOT EXISTS (SELECT 1 FROM fund_sources);

INSERT INTO fund_sources (name, total_amount, description)
SELECT 'Préstamo Mamá', 8000000.00, 'Préstamo inicial 2'
WHERE (SELECT COUNT(*) FROM fund_sources) = 1
  AND NOT EXISTS (SELECT 1 FROM fund_sources WHERE name = 'Préstamo Mamá');
