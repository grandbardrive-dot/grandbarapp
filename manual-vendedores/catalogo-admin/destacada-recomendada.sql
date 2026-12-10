-- Franja "Destacadas y recomendadas del mes" del catálogo público (10/12/2026).
-- YA APLICADO el 10/12/2026 en Supabase, proyecto del CATÁLOGO (zlwnoqdxendsgbfvfyue).
-- Queda acá como registro; se puede volver a correr sin problema.
-- Luciana las marca por acción desde su panel (Catálogo clientes → columnas "destacada" y
-- "recomendada", o al crear la acción). Salen en la franja de arriba de catalogoon.com,
-- catalogooff.com y catalogo-mayorista-gb.com. Si no hay ninguna marcada, la franja no aparece.
-- No toca permisos: las columnas quedan bajo las mismas políticas que el resto de la tabla.

alter table public.catalogo_acciones
  add column if not exists destacada boolean not null default false,
  add column if not exists recomendada boolean not null default false;

notify pgrst, 'reload schema';

-- Control: tiene que dar dos filas.
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'catalogo_acciones'
  and column_name in ('destacada', 'recomendada');
