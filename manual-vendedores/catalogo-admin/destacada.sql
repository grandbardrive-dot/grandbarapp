-- Franja "Destacadas del mes" del catálogo público (10/12/2026).
-- YA APLICADO el 10/12/2026 en Supabase, proyecto del CATÁLOGO (zlwnoqdxendsgbfvfyue).
-- Queda acá como registro; se puede volver a correr sin problema.
-- Luciana la marca por acción desde su panel (Catálogo clientes → columna "destacada",
-- o al crear la acción). Sale en la franja de arriba de catalogoon.com, catalogooff.com y
-- catalogo-mayorista-gb.com. Si no hay ninguna marcada, la franja no aparece.
-- No toca permisos: la columna queda bajo las mismas políticas que el resto de la tabla.
-- (Ese mismo día se había creado también "recomendada"; se sacó: quedan solo destacadas.)

alter table public.catalogo_acciones
  add column if not exists destacada boolean not null default false;

alter table public.catalogo_acciones
  drop column if exists recomendada;

notify pgrst, 'reload schema';

-- Control: tiene que dar una sola fila, "destacada".
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'catalogo_acciones'
  and column_name in ('destacada', 'recomendada');
