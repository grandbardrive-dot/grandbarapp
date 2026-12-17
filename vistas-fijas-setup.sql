-- Links de SOLO VISTA con datos congelados (09/12/2026). Base del Hub.
-- La página es notas-credito-vista.html#t=TOKEN y la función manual-vendedores/netlify/functions/vista-fija.js.
-- Cerrada: RLS activo y sin políticas; solo la función la lee con HUB_SERVICE_ROLE.
-- La primera vez que se abre el link, la función arma la lista y la guarda en `datos`; desde ahí no cambia.
create table if not exists public.vistas_fijas (
  token text primary key default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  tipo text not null check (tipo in ('notas_credito', 'mermas_vivo')),
  titulo text,
  filtros jsonb not null default '{}'::jsonb,   -- {"desde":"AAAA-MM-DD","hasta":"AAAA-MM-DD"} opcionales
  datos jsonb,                                  -- la foto (null hasta que se abre por primera vez)
  congelado timestamptz,
  vence timestamptz not null,
  creado timestamptz not null default now(),
  para text,                                    -- a quién se le dio (solo referencia)
  check (token ~ '^[a-f0-9]{48,64}$')
);
alter table public.vistas_fijas enable row level security;
revoke all on table public.vistas_fijas from anon, authenticated;

-- Crear un link (sale el token; el link es https://portalgrandbar.com/notas-credito-vista.html#t=TOKEN):
--   insert into vistas_fijas (tipo, titulo, vence, para)
--   values ('notas_credito', 'Notas de crédito', '2026-12-16 23:59:59-03', 'quién lo recibe')
--   returning token;
-- Darlo de baja antes de tiempo:  update vistas_fijas set vence = now() where token = '...';

-- 17/12/2026: tipo mermas_vivo = link de SOLO VISTA de Mermas que SE ACTUALIZA (no guarda datos).
-- El link es https://portalgrandbar.com/mermas.html?link=TOKEN (perfil lectura, sin Excel, sin acciones).
-- Ya aplicado en la base:
--   alter table vistas_fijas drop constraint vistas_fijas_tipo_check;
--   alter table vistas_fijas add constraint vistas_fijas_tipo_check check (tipo in ('notas_credito','mermas_vivo'));
--   insert into vistas_fijas (tipo, titulo, vence, para) values ('mermas_vivo', 'Mermas y roturas (se actualiza)', '2027-12-31 23:59:59-03', 'Francisco') returning token;
