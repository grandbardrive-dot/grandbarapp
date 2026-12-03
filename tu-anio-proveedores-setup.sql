-- ============================================================
--  "Tu año con GrandBar" para PROVEEDORES (3/12/2026, pedido de Fernando)
--  Base: MANUAL (fzaxwuuodseyyinveknn). Página: tu-anio/proveedor/?t=TOKEN
--
--  Mismo criterio que el sellout del portal (_sellout.js), así los números
--  coinciden con "Mis reportes" botella por botella (validado: los 7 del portal):
--   · bodegas por proveedor = 4 primeros dígitos del SKU (wrapped_prov_grupos)
--   · sin los vendedores excluidos (vendedores.excluido)
--   · botellas = unidades, con las notas de crédito restando
--
--  · wrapped_prov_grupos   → qué bodegas son de cada proveedor (editable)
--  · wrapped_proveedores   → una fila por proveedor y año + token privado
--  · wrapped_prov_generar(anio, hasta) → recalcula todos (mantiene los tokens)
--  · wrapped_prov_ver(token, contar)   → lo que lee la página (anon)
-- ============================================================

-- mes_desde/mes_hasta: meses del año en que la bodega cuenta para ese proveedor
-- (se aplica igual a los dos años que se comparan).
create table if not exists public.wrapped_prov_grupos (
  proveedor text not null,
  prefijo   text not null,
  mes_desde int  not null default 1,
  mes_hasta int  not null default 12,
  primary key (proveedor, prefijo, mes_desde)
);
alter table public.wrapped_prov_grupos enable row level security;   -- sin políticas: solo service role

-- Los 7 del portal, copiados de PROVEEDORES en _sellout.js
insert into public.wrapped_prov_grupos (proveedor, prefijo, mes_desde, mes_hasta) values
 ('Chandon','0118',1,12),
 ('Pernod Ricard','0201',1,12),('Pernod Ricard','0108',1,12),('Pernod Ricard','0110',1,12),
 ('Grupo Peñaflor','0102',1,12),('Grupo Peñaflor','0106',1,12),('Grupo Peñaflor','0112',1,12),('Grupo Peñaflor','0117',1,12),
 ('Grupo Peñaflor','0127',1,12),('Grupo Peñaflor','0184',1,12),('Grupo Peñaflor','0194',1,12),('Grupo Peñaflor','0202',1,12),
 ('Grupo Peñaflor','0512',1,12),('Grupo Peñaflor','0212',7,12),('Grupo Peñaflor','0253',8,12),
 ('Campari Group','0204',1,12),('Campari Group','0253',1,7),
 ('Doña Paula','0198',1,12),
 ('Renacer','0189',1,12),
 ('Salentein','0104',1,12),('Salentein','0242',1,12)
on conflict do nothing;

-- El resto: cada bodega de familia2_nombres (las que se muestran), agrupadas por nombre.
insert into public.wrapped_prov_grupos (proveedor, prefijo)
select case when f.prov = '0252' then 'Moët Hennessy'
            when f.nombre = upper(f.nombre) then initcap(f.nombre)
            else f.nombre end, f.prov
from public.familia2_nombres f
where f.mostrar
  and left(f.prov, 2) in ('01','13','02','05','07','08')
  and not exists (select 1 from public.wrapped_prov_grupos g where g.prefijo = f.prov)
on conflict do nothing;
update public.wrapped_prov_grupos set proveedor = regexp_replace(proveedor, '\mS\.a\.', 'S.A.') where proveedor ~ '\mS\.a\.';   -- initcap deja "S.a."

create table if not exists public.wrapped_proveedores (
  anio          int  not null,
  proveedor     text not null,
  token         text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  datos         jsonb not null,
  generado_at   timestamptz not null default now(),
  vistas        int not null default 0,
  primera_vista timestamptz,
  ultima_vista  timestamptz,
  primary key (anio, proveedor)
);
alter table public.wrapped_proveedores enable row level security;   -- sin políticas a propósito

create or replace function public.wrapped_prov_generar(p_anio int default null, p_hasta date default null)
returns int
language plpgsql
security definer
set search_path = public
set work_mem = '64MB'
as $$
declare
  v_anio   int  := coalesce(p_anio, extract(year from current_date)::int);
  v_desde  date := make_date(v_anio, 1, 1);
  v_hasta  date := coalesce(p_hasta, least((date_trunc('month', current_date) - interval '1 day')::date, make_date(v_anio, 12, 31)));
  v_pdesde date := make_date(v_anio - 1, 1, 1);
  v_phasta date := (v_hasta - interval '1 year')::date;
  v_excl   text[] := coalesce((select array_agg(codigo) from vendedores where excluido), '{}');
  v_total  int;
  n int;
begin
  -- clientes de GrandBar que compraron bebidas en el período (para "1 de cada X")
  select count(*) into v_total from (
    select ltrim(trim(cliente_codigo), '0') from ventas_cliente
    where fecha between v_desde and v_hasta and left(sku, 2) in ('01','13','02','05','07','08')
      and not (vendedor = any(v_excl))
    group by 1 having sum(unidades) > 0) t;

  with
  cli as (
    select distinct on (ltrim(trim(c.codigo_cliente), '0'))
           ltrim(trim(c.codigo_cliente), '0') as cod, coalesce(nullif(trim(c.tipo), ''), 'otros') as tipo
    from clientes c
    order by ltrim(trim(c.codigo_cliente), '0'), c.created_at desc nulls last),
  -- nombre de cada artículo; las promos ("Promo X ... ON") se cuentan junto con la etiqueta
  art as (
    select sku, descripcion,
           trim(regexp_replace(regexp_replace(descripcion, '^\s*promo\s+', '', 'i'), '\s+(on|off)\s*$', '', 'i')) as nom,
           descripcion ~* '^\s*(promo|combo)' as promo
    from (select distinct on (sku) sku, descripcion from ventas_articulos order by sku, fecha desc) a),
  v as (
    select g.proveedor, ltrim(trim(vc.cliente_codigo), '0') as cod, vc.fecha, vc.sku, vc.unidades,
           (vc.fecha >= v_desde) as act, coalesce(ve.zona, 'mendoza') as zona
    from ventas_cliente vc
    join wrapped_prov_grupos g
      on g.prefijo = left(vc.sku, 4)
     and extract(month from vc.fecha) between g.mes_desde and g.mes_hasta
    left join vendedores ve on ve.codigo = vc.vendedor
    where vc.fecha between v_pdesde and v_hasta
      and not (vc.vendedor = any(v_excl))),
  tot as (
    select proveedor,
           sum(unidades) filter (where act) as b,
           sum(unidades) filter (where not act and fecha <= v_phasta) as bp,
           count(distinct sku) filter (where act and unidades > 0) as etq
    from v group by proveedor having sum(unidades) filter (where act) > 0),
  pc as (   -- botellas por proveedor y cliente
    select proveedor, cod,
           sum(unidades) filter (where act) as b,
           sum(unidades) filter (where not act and fecha <= v_phasta) as bp,
           sum(unidades) filter (where not act) as banio
    from v group by 1, 2),
  cl as (
    select proveedor,
           count(*) filter (where b > 0) as n,
           count(*) filter (where bp > 0) as np,
           count(*) filter (where b > 0 and coalesce(banio, 0) <= 0) as nuevos   -- no le compraron en todo el año anterior
    from pc group by proveedor),
  meses as (
    select t.proveedor, jsonb_agg(coalesce(m.b, 0) order by g.m) as arr
    from tot t cross join generate_series(1, 12) g(m)
    left join (select proveedor, extract(month from fecha)::int as mm, sum(unidades) as b
               from v where act group by 1, 2) m on m.proveedor = t.proveedor and m.mm = g.m
    group by t.proveedor),
  sk as (   -- botellas por proveedor y artículo: este año, mismo período del anterior y año anterior completo
    select proveedor, sku,
           sum(unidades) filter (where act) as b,
           sum(unidades) filter (where not act and fecha <= v_phasta) as bp,
           sum(unidades) filter (where not act) as banio
    from v group by 1, 2),
  etq as (
    select x.proveedor, jsonb_agg(jsonb_build_object('descripcion', x.nom, 'b', x.b) order by x.b desc) as arr
    from (select s.proveedor, coalesce(a.nom, s.sku) as nom, sum(s.b) as b,
                 row_number() over (partition by s.proveedor order by sum(s.b) desc, coalesce(a.nom, s.sku)) as rn
          from sk s left join art a on a.sku = s.sku
          group by 1, 2 having sum(s.b) > 0) x
    where x.rn <= 5 group by x.proveedor),
  rev as (   -- revelación: la etiqueta nueva (sin ventas el año anterior) que más vendió
    select distinct on (s.proveedor) s.proveedor, jsonb_build_object('descripcion', a.nom, 'b', s.b) as j
    from sk s join art a on a.sku = s.sku and not a.promo
    where s.b >= 30 and coalesce(s.banio, 0) <= 0
    order by s.proveedor, s.b desc),
  cre as (   -- la que más creció contra el mismo período del año anterior
    select distinct on (s.proveedor) s.proveedor, jsonb_build_object('descripcion', a.nom, 'b', s.b, 'bp', s.bp) as j
    from sk s join art a on a.sku = s.sku and not a.promo
    where s.bp >= 30 and s.b - s.bp > 0
    order by s.proveedor, s.b - s.bp desc),
  rub as (
    select proveedor, jsonb_object_agg(tipo, b) as obj
    from (select v.proveedor, coalesce(c.tipo, 'otros') as tipo, sum(v.unidades) as b
          from v left join cli c using (cod) where v.act group by 1, 2 having sum(v.unidades) > 0) x
    group by proveedor),
  zon as (
    select proveedor, jsonb_object_agg(zona, b) as obj
    from (select proveedor, zona, sum(unidades) as b from v where act group by 1, 2 having sum(unidades) > 0) x
    group by proveedor),
  pref as (select proveedor, jsonb_agg(distinct prefijo) as arr from wrapped_prov_grupos group by proveedor),
  datos as (
    select t.proveedor,
      jsonb_build_object(
        'proveedor', jsonb_build_object('nombre', t.proveedor, 'prefijos', pr.arr),
        'anio', v_anio, 'desde', v_desde, 'hasta', v_hasta,
        'botellas', t.b, 'botellas_prev', coalesce(t.bp, 0), 'etiquetas', t.etq,
        'clientes', cl.n, 'clientes_prev', cl.np, 'clientes_nuevos', cl.nuevos, 'clientes_grandbar', v_total,
        'meses', m.arr, 'top_etiquetas', coalesce(e.arr, '[]'::jsonb),
        'revelacion', rv.j, 'crecio', cr.j,
        'rubros', coalesce(r.obj, '{}'::jsonb), 'zonas', coalesce(z.obj, '{}'::jsonb)
      ) as j
    from tot t
    join cl using (proveedor)
    join meses m using (proveedor)
    left join etq e using (proveedor)
    left join rev rv using (proveedor)
    left join cre cr using (proveedor)
    left join rub r using (proveedor)
    left join zon z using (proveedor)
    left join pref pr using (proveedor))
  insert into wrapped_proveedores (anio, proveedor, datos, generado_at)
  select v_anio, proveedor, j, now() from datos
  on conflict (anio, proveedor) do update set datos = excluded.datos, generado_at = excluded.generado_at;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function public.wrapped_prov_generar(int, date) from public, anon, authenticated;

create or replace function public.wrapped_prov_ver(p_token text, p_contar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare d jsonb;
begin
  if p_token is null or length(p_token) < 12 then return null; end if;
  if p_contar then
    update wrapped_proveedores
       set vistas = vistas + 1, primera_vista = coalesce(primera_vista, now()), ultima_vista = now()
     where token = p_token
     returning datos into d;
  else
    select datos into d from wrapped_proveedores where token = p_token;
  end if;
  return d;
end
$$;
revoke all on function public.wrapped_prov_ver(text, boolean) from public;
grant execute on function public.wrapped_prov_ver(text, boolean) to anon, authenticated;

-- Carga (año en curso hasta el último mes cerrado). En enero: select public.wrapped_prov_generar(2026, '2026-12-31');
-- select public.wrapped_prov_generar(2026);
