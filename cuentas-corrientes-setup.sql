-- ============================================================
--  Cuentas Corrientes en el Portal (07/12/2026) · base del Portal (xqhyemccbwmzxqzkrtwa)
--  El tablero de Luciana deja claude.ai (era público) y pasa al Portal, con login:
--    · El archivo que arma Luciana (cuentas-corrientes-mendoza.html, con los datos del ERP
--      adentro) se guarda tal cual en el bucket PRIVADO "cuentas-corrientes" (tablero.html).
--      Lo sube ella desde su panel (cuentas-corrientes-subir.html) cada vez que actualiza.
--    · Las gestiones (estado, compromisos, autorizaciones, gestiones, seguimiento, plan,
--      config) siguen en cc_mendoza_gestion, una fila por (coleccion, id).
--  Quién lo usa: Cobranzas (Agostina y Administración), los vendedores que piden
--  autorizaciones (en claude.ai las cargaban ellos) y Luciana, que lo arma.
-- ============================================================

-- Leen el tablero y las gestiones.
create or replace function public.es_cobranzas_mza()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(public.mi_rol() in
    ('reclamos', 'administracion', 'tesoreria', 'admin', 'desarrollo', 'diseno', 'direccion',
     'compras', 'ventas', 'mayorista'), false)
$$;

-- Cargan gestiones (Dirección y admin solo miran).
create or replace function public.opera_cobranzas_mza()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(public.mi_rol() in
    ('reclamos', 'administracion', 'tesoreria', 'desarrollo', 'diseno',
     'compras', 'ventas', 'mayorista'), false)
$$;

-- Suben el archivo del tablero: Luciana (compras) y quienes mantienen el sistema.
create or replace function public.sube_tablero_cc()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(public.mi_rol() in ('compras', 'desarrollo', 'diseno'), false)
$$;
revoke all on function public.sube_tablero_cc() from public;
grant execute on function public.sube_tablero_cc() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cuentas-corrientes', 'cuentas-corrientes', false, 52428800, array['text/html'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = array['text/html'];

drop policy if exists "cc tablero lee"    on storage.objects;
drop policy if exists "cc tablero sube"   on storage.objects;
drop policy if exists "cc tablero cambia" on storage.objects;
drop policy if exists "cc tablero borra"  on storage.objects;
create policy "cc tablero lee" on storage.objects
  for select to authenticated using ( bucket_id = 'cuentas-corrientes' and public.es_cobranzas_mza() );
create policy "cc tablero sube" on storage.objects
  for insert to authenticated with check ( bucket_id = 'cuentas-corrientes' and public.sube_tablero_cc() );
create policy "cc tablero cambia" on storage.objects
  for update to authenticated
  using ( bucket_id = 'cuentas-corrientes' and public.sube_tablero_cc() )
  with check ( bucket_id = 'cuentas-corrientes' and public.sube_tablero_cc() );
create policy "cc tablero borra" on storage.objects
  for delete to authenticated using ( bucket_id = 'cuentas-corrientes' and public.sube_tablero_cc() );

-- Cada fila anota cuándo cambió: el tablero trae cada 15 s solo lo nuevo (no las 1.500 filas).
alter table public.cc_mendoza_gestion add column if not exists actualizado timestamptz not null default now();
create or replace function public.cc_mendoza_gestion_tocar()
returns trigger language plpgsql set search_path = public
as $$ begin new.actualizado := now(); return new; end $$;
drop trigger if exists cc_mendoza_gestion_tocar on public.cc_mendoza_gestion;
create trigger cc_mendoza_gestion_tocar before insert or update on public.cc_mendoza_gestion
  for each row execute function public.cc_mendoza_gestion_tocar();
create index if not exists cc_mendoza_gestion_col_act on public.cc_mendoza_gestion (coleccion, actualizado);
