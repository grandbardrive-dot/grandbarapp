-- ============================================================
--  ventas_mes_* (22/12/2026) · base del Manual
--  Ventas ya sumadas por mes, para que el Comparativo no tenga que sumar día por día.
--
--  Pedido del usuario: "revisá el comparativo para que no salga ese aviso" ("Son muchos meses para
--  calcular de una vez"). Un año son ~200.000 renglones de ventas_cliente: la consulta tardaba entre
--  1 y 4 s según el momento y la base corta a los 3 s con la clave pública.
--
--  Cómo se mantienen al día (sin pasos a mano):
--   · Cada vez que cambia un día en ventas_cliente o ventas_articulos, los disparadores anotan en
--     ventas_mes_estado que ese mes cambió (sube "version").
--   · ventas_mes_refrescar() vuelve a armar los meses CERRADOS que cambiaron. La llama
--     sync-ventas-background al terminar cada corrida.
--   · El Comparativo usa el resumen de un mes solo si está al día (listo = version). El mes en curso,
--     los meses cortados y los que cambiaron y todavía no se rearmaron se leen día por día, como antes:
--     el número es siempre el mismo, solo cambia de dónde sale.
--
--  Las tablas quedan cerradas (RLS sin políticas y sin permisos): solo las leen estas funciones.
-- ============================================================

create table if not exists public.ventas_mes_estado (
  mes date primary key,                    -- primer día del mes
  version bigint not null default 1,       -- sube con cada cambio en las ventas del mes
  listo bigint,                            -- versión con la que se armó el resumen
  actualizado timestamptz
);
-- Montos y botellas por artículo y vendedor (vistas sin clientes).
create table if not exists public.ventas_mes_venta (
  mes date not null, sku text not null, vendedor text not null,
  u numeric, imp numeric, perc numeric
);
-- Lo mismo con el cliente (vista Clientes y filtro por tipo de cliente).
create table if not exists public.ventas_mes_detalle (
  mes date not null, cliente_codigo text not null, sku text not null, vendedor text not null,
  u numeric, imp numeric, perc numeric, pos boolean
);
-- Clientes con compra: qué familias (2, 4 y 6 dígitos) le compró cada cliente a cada vendedor.
create table if not exists public.ventas_mes_cliente (
  mes date not null, cliente_codigo text not null, vendedor text not null,
  f1 text[] not null, f2 text[] not null, f3 text[] not null
);
-- Impuestos y último nombre de cada artículo.
create table if not exists public.ventas_mes_articulo (
  mes date not null, sku text not null, iva numeric, imp numeric,
  descripcion text, ult date, familia text, familia_nombre text, fam_ult date
);
create index if not exists ventas_mes_venta_mes on public.ventas_mes_venta (mes);
create index if not exists ventas_mes_detalle_mes on public.ventas_mes_detalle (mes);
create index if not exists ventas_mes_cliente_mes on public.ventas_mes_cliente (mes);
create index if not exists ventas_mes_articulo_mes on public.ventas_mes_articulo (mes);

alter table public.ventas_mes_estado enable row level security;
alter table public.ventas_mes_venta enable row level security;
alter table public.ventas_mes_detalle enable row level security;
alter table public.ventas_mes_cliente enable row level security;
alter table public.ventas_mes_articulo enable row level security;
revoke all on public.ventas_mes_estado, public.ventas_mes_venta, public.ventas_mes_detalle,
              public.ventas_mes_cliente, public.ventas_mes_articulo from public, anon, authenticated;

-- ── Avisar que un mes cambió ──
create or replace function public.ventas_mes_marcar() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into ventas_mes_estado (mes, version)
  select distinct date_trunc('month', fecha)::date, 1 from cambios order by 1
  on conflict (mes) do update set version = ventas_mes_estado.version + 1;
  return null;
end $function$;

create or replace function public.ventas_mes_marcar_cambio() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into ventas_mes_estado (mes, version)
  select distinct date_trunc('month', x.fecha)::date, 1 from (select fecha from viejas union all select fecha from nuevas) x order by 1
  on conflict (mes) do update set version = ventas_mes_estado.version + 1;
  return null;
end $function$;

create or replace function public.ventas_mes_marcar_todo() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  update ventas_mes_estado set version = version + 1 where mes is not null;
  return null;
end $function$;

revoke all on function public.ventas_mes_marcar(), public.ventas_mes_marcar_cambio(), public.ventas_mes_marcar_todo() from public, anon, authenticated;

create or replace trigger ventas_mes_alta after insert on public.ventas_cliente referencing new table as cambios for each statement execute function public.ventas_mes_marcar();
create or replace trigger ventas_mes_baja after delete on public.ventas_cliente referencing old table as cambios for each statement execute function public.ventas_mes_marcar();
create or replace trigger ventas_mes_cambio after update on public.ventas_cliente referencing old table as viejas new table as nuevas for each statement execute function public.ventas_mes_marcar_cambio();
create or replace trigger ventas_mes_vaciar after truncate on public.ventas_cliente for each statement execute function public.ventas_mes_marcar_todo();
create or replace trigger ventas_mes_alta after insert on public.ventas_articulos referencing new table as cambios for each statement execute function public.ventas_mes_marcar();
create or replace trigger ventas_mes_baja after delete on public.ventas_articulos referencing old table as cambios for each statement execute function public.ventas_mes_marcar();
create or replace trigger ventas_mes_cambio after update on public.ventas_articulos referencing old table as viejas new table as nuevas for each statement execute function public.ventas_mes_marcar_cambio();
create or replace trigger ventas_mes_vaciar after truncate on public.ventas_articulos for each statement execute function public.ventas_mes_marcar_todo();

insert into public.ventas_mes_estado (mes)
select m::date from generate_series('2025-01-01'::timestamp, date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires'), interval '1 month') m
on conflict (mes) do nothing;

-- ── Volver a armar los meses cerrados que cambiaron ──
-- Toma primero la fila del mes en ventas_mes_estado: si en ese momento se está grabando un día de ese
-- mes, espera a que termine; y si se graba después, el disparador lo vuelve a marcar.
create or replace function public.ventas_mes_refrescar(p_max integer default 2) returns jsonb
language plpgsql security definer
set search_path to 'public'
set statement_timeout to '60s'
set work_mem to '16MB'
as $function$
declare
  v_mes date; v_fin date; v_version bigint; v_listo bigint; v_hechos text[] := '{}';
begin
  for v_mes in
    select mes from ventas_mes_estado
     where listo is distinct from version
       and mes < date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date
     order by mes desc limit least(greatest(coalesce(p_max, 2), 1), 3)
  loop
    select version, listo into v_version, v_listo from ventas_mes_estado where mes = v_mes for update;
    continue when v_listo is not distinct from v_version;
    v_fin := (v_mes + interval '1 month' - interval '1 day')::date;

    delete from ventas_mes_detalle where mes = v_mes;
    insert into ventas_mes_detalle (mes, cliente_codigo, sku, vendedor, u, imp, perc, pos)
    select v_mes, cliente_codigo, sku, vendedor, sum(unidades), sum(importe),
           sum(case when importe is not null then coalesce(percep, 0) end), bool_or(unidades > 0)
      from ventas_cliente where fecha between v_mes and v_fin group by cliente_codigo, sku, vendedor;

    delete from ventas_mes_venta where mes = v_mes;
    insert into ventas_mes_venta (mes, sku, vendedor, u, imp, perc)
    select v_mes, sku, vendedor, sum(u), sum(imp), sum(perc)
      from ventas_mes_detalle where mes = v_mes group by sku, vendedor order by sku, vendedor;

    delete from ventas_mes_cliente where mes = v_mes;
    insert into ventas_mes_cliente (mes, cliente_codigo, vendedor, f1, f2, f3)
    select v_mes, cliente_codigo, vendedor, array_agg(distinct left(sku, 2)), array_agg(distinct left(sku, 4)), array_agg(distinct left(sku, 6))
      from ventas_mes_detalle where mes = v_mes and pos group by cliente_codigo, vendedor;

    delete from ventas_mes_articulo where mes = v_mes;
    insert into ventas_mes_articulo (mes, sku, iva, imp, descripcion, ult, familia, familia_nombre, fam_ult)
    select v_mes, sku, sum(importe_iva + imp_interno), sum(importe),
           (array_agg(descripcion order by fecha desc))[1], max(fecha),
           (array_agg(familia order by fecha desc) filter (where familia is not null))[1],
           (array_agg(familia_nombre order by fecha desc) filter (where familia is not null))[1],
           max(fecha) filter (where familia is not null)
      from ventas_articulos where fecha between v_mes and v_fin group by sku;

    update ventas_mes_estado set listo = v_version, actualizado = now() where mes = v_mes;
    v_hechos := v_hechos || to_char(v_mes, 'YYYY-MM');
  end loop;
  return jsonb_build_object('meses', to_jsonb(v_hechos));
end $function$;

revoke all on function public.ventas_mes_refrescar(integer) from public, authenticated;
grant execute on function public.ventas_mes_refrescar(integer) to anon, service_role;

-- ── Los números del Comparativo ──
-- Igual que comparativo_datos_rangos (mismos parámetros y misma respuesta), pero los meses completos y
-- al día salen del resumen. statement_timeout: PostgREST toma el de la función (8 s en vez de 3).
-- security definer: es la única puerta a las tablas del resumen; devuelve lo mismo que ya devolvía
-- comparativo_datos_rangos, nada nuevo.
create or replace function public.comparativo_datos_meses(p_a_desde date[], p_a_hasta date[], p_b_desde date[], p_b_hasta date[], p_modo text, p_f1 text[], p_f2 text[] default null, p_f3 text[] default null, p_vend_incl text[] default null, p_vend_excl text[] default null, p_clientes text[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set enable_mergejoin to 'off'
set work_mem to '16MB'
set statement_timeout to '8s'
as $function$
declare
  -- Con la vista Clientes o el filtro por tipo de cliente hace falta el detalle por cliente.
  v_det boolean := p_modo = 'clientes' or p_clientes is not null;
  -- Familias pedidas, ya cruzadas entre sí (2 → 4 → 6 dígitos), para los clientes con compra.
  v_f2 text[]; v_f3 text[];
begin
if p_f2 is not null then
  v_f2 := array(select x from unnest(p_f2) x where left(x, 2) = any(p_f1));
end if;
if p_f3 is not null then
  v_f3 := array(select x from unnest(p_f3) x where left(x, 2) = any(p_f1) and (p_f2 is null or left(x, 4) = any(p_f2)));
end if;
return (
with rng as materialized (
  select 'a'::text p, t.i, t.d, t.h from unnest(p_a_desde, p_a_hasta) with ordinality as t(d, h, i)
  union all
  select 'b'::text, t.i, t.d, t.h from unnest(p_b_desde, p_b_hasta) with ordinality as t(d, h, i)
),
-- Meses completos del pedido con el resumen al día.
mf as materialized (
  select r.p, r.i, e.mes from rng r join ventas_mes_estado e
    on e.mes >= r.d and (e.mes + interval '1 month' - interval '1 day')::date <= r.h
   where e.listo = e.version
),
-- El resto, día por día. Abajo, "lateral ... offset 0" obliga a buscar cada día por su índice: con un
-- join común la base leía las dos tablas enteras por los pocos días del mes en curso (3,3 s de 4,1).
dias as materialized (
  select r.p, g::date dia from rng r cross join lateral generate_series(r.d::timestamp, r.h::timestamp, interval '1 day') g
   where not exists (select 1 from mf where mf.p = r.p and mf.i = r.i and mf.mes = date_trunc('month', g)::date)
),
cli as materialized (select distinct unnest(p_clientes) c),
per as materialized (
  select mf.p, null::text cliente_codigo, v.sku, v.vendedor, sum(v.u) u, sum(v.imp) imp, sum(v.perc) perc, false pos
    from mf join ventas_mes_venta v on v.mes = mf.mes
   where not v_det and left(v.sku, 2) = any(p_f1)
   group by mf.p, v.sku, v.vendedor
  union all
  select mf.p, v.cliente_codigo, v.sku, v.vendedor, v.u, v.imp, v.perc, v.pos
    from mf join ventas_mes_detalle v on v.mes = mf.mes
   where v_det and left(v.sku, 2) = any(p_f1)
     and (p_clientes is null or ltrim(v.cliente_codigo, '0') in (select c from cli))
  union all
  select d.p, v.cliente_codigo, v.sku, v.vendedor, sum(v.unidades), sum(v.importe),
         sum(case when v.importe is not null then coalesce(v.percep, 0) end), bool_or(v.unidades > 0)
    from dias d cross join lateral (select x.* from ventas_cliente x where x.fecha = d.dia offset 0) v
   where left(v.sku, 2) = any(p_f1)
     and (p_clientes is null or ltrim(v.cliente_codigo, '0') in (select c from cli))
   group by 1, 2, 3, 4
),
fac as materialized (
  select x.p, x.sku, sum(x.iva) / nullif(sum(x.imp), 0) f
    from (select mf.p, a.sku, a.iva, a.imp from mf join ventas_mes_articulo a on a.mes = mf.mes
          union all
          select d.p, a.sku, a.iva, a.importe
            from dias d cross join lateral (select y.sku, y.importe_iva + y.imp_interno iva, y.importe from ventas_articulos y where y.fecha = d.dia offset 0) a) x
   group by 1, 2
),
m as materialized (
  select b.p, b.cliente_codigo, b.u, b.pos,
         b.imp * coalesce(fac.f, 1.21) + coalesce(b.perc, 0) monto,
         case p_modo when 'clientes' then ltrim(b.cliente_codigo, '0')
                     when 'familia3' then left(b.sku, 6)
                     when 'proveedor' then left(b.sku, 4)
                     when 'vendedor' then coalesce(b.vendedor, '')
                     else b.sku end k
    from per b left join fac on fac.p = b.p and fac.sku = b.sku
   where (p_f2 is null or left(b.sku, 4) = any(p_f2))
     and (p_f3 is null or left(b.sku, 6) = any(p_f3))
     and (p_vend_incl is null or b.vendedor = any(p_vend_incl))
     and (p_vend_excl is null or not (b.vendedor = any(p_vend_excl)))
),
tot as (select p, round(sum(monto)) monto, round(sum(u)) unidades from m group by p),
ccc as (
  select p, count(*) n from (
    select p, cliente_codigo from m where pos
    union
    select mf.p, c.cliente_codigo from mf join ventas_mes_cliente c on c.mes = mf.mes
     where not v_det
       and case when p_f3 is not null then c.f3 && v_f3 when p_f2 is not null then c.f2 && v_f2 else c.f1 && p_f1 end
       and (p_vend_incl is null or c.vendedor = any(p_vend_incl))
       and (p_vend_excl is null or not (c.vendedor = any(p_vend_excl)))
  ) x group by p
),
res as (select tot.p, tot.monto, tot.unidades, coalesce(ccc.n, 0) ccc from tot left join ccc on ccc.p = tot.p),
agg as (
  select k,
         round(sum(u) filter (where p = 'a')) ua, round(sum(monto) filter (where p = 'a')) ma,
         round(sum(u) filter (where p = 'b')) ub, round(sum(monto) filter (where p = 'b')) mb
    from m group by k
),
nom_cli as (
  select distinct on (ltrim(codigo_cliente, '0')) ltrim(codigo_cliente, '0') k, nombre n
    from clientes where p_modo = 'clientes' order by ltrim(codigo_cliente, '0'), created_at desc
),
nom_f3 as (
  select distinct on (va.familia) va.familia k, va.familia_nombre n
    from (select a.familia, a.familia_nombre, a.fam_ult fecha from mf join ventas_mes_articulo a on a.mes = mf.mes
           where p_modo = 'familia3' and a.familia is not null
          union all
          select a.familia, a.familia_nombre, a.fecha
            from dias d cross join lateral (select y.familia, y.familia_nombre, y.fecha from ventas_articulos y where y.fecha = d.dia offset 0) a
           where p_modo = 'familia3' and a.familia is not null) va
   order by va.familia, va.fecha desc
),
nom_art as (
  select distinct on (va.sku) va.sku k, va.descripcion n
    from (select a.sku, a.descripcion, a.ult fecha from mf join ventas_mes_articulo a on a.mes = mf.mes where p_modo = 'articulo'
          union all
          select a.sku, a.descripcion, a.fecha
            from dias d cross join lateral (select y.sku, y.descripcion, y.fecha from ventas_articulos y where y.fecha = d.dia offset 0) a
           where p_modo = 'articulo') va
   order by va.sku, va.fecha desc
),
provs as (select left(sku, 4) k from per
           where (p_vend_incl is null or vendedor = any(p_vend_incl))
             and (p_vend_excl is null or not (vendedor = any(p_vend_excl)))
           group by 1),
vends as (select vendedor k from per group by 1)
select jsonb_build_object(
  'resumen', jsonb_build_object(
     'a', (select jsonb_build_object('monto', coalesce(monto, 0), 'unidades', coalesce(unidades, 0), 'ccc', coalesce(ccc, 0)) from res where p = 'a'),
     'b', (select jsonb_build_object('monto', coalesce(monto, 0), 'unidades', coalesce(unidades, 0), 'ccc', coalesce(ccc, 0)) from res where p = 'b')),
  'filas', (select coalesce(jsonb_agg(jsonb_build_object('k', agg.k,
                'n', coalesce(nc.n, nf.n, na.n), 'ua', coalesce(agg.ua, 0), 'ma', coalesce(agg.ma, 0),
                'ub', coalesce(agg.ub, 0), 'mb', coalesce(agg.mb, 0)) order by coalesce(agg.mb, 0) desc, coalesce(agg.ma, 0) desc, agg.k), '[]'::jsonb)
              from agg left join nom_cli nc on p_modo = 'clientes' and nc.k = agg.k
                       left join nom_f3 nf on p_modo = 'familia3' and nf.k = agg.k
                       left join nom_art na on p_modo = 'articulo' and na.k = agg.k),
  'proveedores', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from provs),
  'vendedores', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from vends)
));
end
$function$;

revoke all on function public.comparativo_datos_meses(date[], date[], date[], date[], text, text[], text[], text[], text[], text[], text[]) from public, authenticated;
grant execute on function public.comparativo_datos_meses(date[], date[], date[], date[], text, text[], text[], text[], text[], text[], text[]) to anon, service_role;
