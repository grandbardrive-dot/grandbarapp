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
-- excluir = regex sobre el nombre de la etiqueta: lo de esa bodega que NO es del proveedor
alter table public.wrapped_prov_grupos add column if not exists excluir text;

-- Los 7 del portal, copiados de PROVEEDORES en _sellout.js
insert into public.wrapped_prov_grupos (proveedor, prefijo, mes_desde, mes_hasta) values
 ('Chandon','0118',1,12),
 ('Pernod Ricard','0201',1,12),('Pernod Ricard','0108',1,12),('Pernod Ricard','0110',1,12),
 ('Grupo Peñaflor','0102',1,12),('Grupo Peñaflor','0106',1,12),('Grupo Peñaflor','0112',1,12),('Grupo Peñaflor','0117',1,12),
 ('Grupo Peñaflor','0127',1,12),('Grupo Peñaflor','0184',1,12),('Grupo Peñaflor','0194',1,12),('Grupo Peñaflor','0202',1,12),
 ('Grupo Peñaflor','0512',1,12),('Grupo Peñaflor','0212',7,12),('Grupo Peñaflor','0253',8,12),
 ('Campari Group','0204',1,12),
 ('Doña Paula','0198',1,12),
 ('Renacer','0189',1,12),
 ('Salentein','0104',1,12),('Salentein','0242',1,12)
on conflict do nothing;
-- ÚNICA diferencia con _sellout.js: Cinzano NO es de Campari (Josefina, 3/12/2026). El portal le suma
-- la bodega 0253 (Cinzano) enero-julio; acá no, y tampoco los Cinzano que vienen en la bodega 0204.
delete from public.wrapped_prov_grupos where proveedor = 'Campari Group' and prefijo = '0253';
update public.wrapped_prov_grupos set excluir = '\mcinzano' where proveedor = 'Campari Group' and prefijo = '0204';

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

-- Marcas de cada proveedor (placa "Tus marcas"). patron = regex, sin distinguir mayúsculas, sobre el
-- nombre de la etiqueta; gana la de menor orden. orden >= 99 = "otras", va al final.
-- Cinzano no es de Campari (ver wrapped_prov_grupos): no va en sus marcas.
create table if not exists public.wrapped_prov_marcas (
  proveedor text not null,
  marca     text not null,
  patron    text not null,
  orden     int  not null default 50,
  primary key (proveedor, marca)
);
alter table public.wrapped_prov_marcas enable row level security;
insert into public.wrapped_prov_marcas (proveedor, marca, patron, orden) values
 ('Campari Group','SKYY','\msky',1), ('Campari Group','Aperol','\maperol',2), ('Campari Group','Campari','\mcampari\M',3),
 ('Campari Group','Cynar','\mcynar',4), ('Campari Group','Bulldog','\mbull ?dog',6),
 ('Campari Group','Old Smuggler','\mold smuggler',7), ('Campari Group','Otras marcas','.',99)
on conflict do nothing;
delete from public.wrapped_prov_marcas where proveedor = 'Campari Group' and marca = 'Cinzano';

-- Total de clientes de GrandBar por año (placa "Estás en X de cada 10"). Si hay fila, gana sobre el
-- calculado. 2026: 1.560 lo pasó Josefina el 4/12 (el calculado daba 2.156 = todo el que compró bebida
-- alguna vez en el año, incluidos quitados, ocasionales y mayoristas).
create table if not exists public.wrapped_prov_config (
  anio              int primary key,
  clientes_grandbar int,
  nota              text
);
alter table public.wrapped_prov_config enable row level security;   -- sin políticas: solo service role
revoke all on public.wrapped_prov_config from anon, authenticated;
insert into public.wrapped_prov_config (anio, clientes_grandbar, nota) values
 (2026, 1560, 'Número que pasó Josefina el 4/12/2026 (el calculado daba 2.156)')
on conflict (anio) do nothing;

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
  -- materiales (no son etiquetas): fuera de top, revelación, la que más creció y marcas
  v_merch  text := '^exhibidor|\m(bolso|jigger|descorchador(es)?|abridor(es)?|tirabuzon(es)?|vasos?|copas?|copon|copones|frapera|cartel|sombrilla|table tent|estuche regalo)\M';
  v_total  int;
  n int;
begin
  -- clientes de GrandBar que compraron bebidas en el período (para "1 de cada X")
  select count(*) into v_total from (
    select ltrim(trim(cliente_codigo), '0') from ventas_cliente
    where fecha between v_desde and v_hasta and left(sku, 2) in ('01','13','02','05','07','08')
      and not (vendedor = any(v_excl))
    group by 1 having sum(unidades) > 0) t;
  -- si está cargado a mano para el año (wrapped_prov_config), gana ese
  select coalesce((select clientes_grandbar from wrapped_prov_config where anio = v_anio), v_total) into v_total;

  with
  cli as (
    select distinct on (ltrim(trim(c.codigo_cliente), '0'))
           ltrim(trim(c.codigo_cliente), '0') as cod, coalesce(nullif(trim(c.tipo), ''), 'otros') as tipo
    from clientes c
    order by ltrim(trim(c.codigo_cliente), '0'), c.created_at desc nulls last),
  -- nombre de cada etiqueta: sin "Promo", sin "ON/OFF" y SIN TAMAÑO, así 700 ml y 750 ml son la
  -- misma etiqueta (SKYY pasó de 750 a 700 ml en 2026 con SKU nuevo: no es una etiqueta nueva).
  -- k = clave para juntar (minúsculas, sin letras repetidas: "Skyy" = "Sky").
  art as (
    select sku, nom, promo,
           lower(regexp_replace(regexp_replace(nom, '(.)\1+', '\1', 'g'), '\s+', ' ', 'g')) as k
    from (
      select sku,
             nullif(trim(regexp_replace(regexp_replace(regexp_replace(descripcion,
                 '^\s*promo\s+', '', 'i'),
                 '\s*x\s*[\d.,]+\s*(ml|cc|cl|lts?|l)\M.*$', '', 'i'),
                 '\s+(on|off)(\s+\d+)?\s*$', '', 'i')), '') as nom,
             descripcion ~* '^\s*(promo|combo)' as promo
      from (select distinct on (sku) sku, descripcion from ventas_articulos order by sku, fecha desc) a) b),
  v as (
    select g.proveedor, ltrim(trim(vc.cliente_codigo), '0') as cod, vc.fecha, vc.sku, vc.unidades,
           (vc.fecha >= v_desde) as act, coalesce(ve.zona, 'mendoza') as zona
    from ventas_cliente vc
    join wrapped_prov_grupos g
      on g.prefijo = left(vc.sku, 4)
     and extract(month from vc.fecha) between g.mes_desde and g.mes_hasta
    left join vendedores ve on ve.codigo = vc.vendedor
    left join art ax on g.excluir is not null and ax.sku = vc.sku
    where vc.fecha between v_pdesde and v_hasta
      and not (vc.vendedor = any(v_excl))
      and (g.excluir is null or coalesce(ax.nom, '') !~* g.excluir)),   -- lo de la bodega que no es del proveedor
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
  sk1 as (   -- botellas por proveedor y SKU: este año, mismo período del anterior y año anterior completo
    select proveedor, sku,
           sum(unidades) filter (where act) as b,
           sum(unidades) filter (where not act and fecha <= v_phasta) as bp,
           sum(unidades) filter (where not act) as banio
    from v group by 1, 2),
  sk as (    -- lo mismo, pero por ETIQUETA (todos los tamaños y promos juntos)
    select s.proveedor, coalesce(a.k, s.sku) as k,
           (array_agg(coalesce(a.nom, s.sku) order by coalesce(a.promo, false), s.b desc nulls last))[1] as nom,
           bool_and(coalesce(a.promo, false)) as promo,
           sum(s.b) as b, sum(s.bp) as bp, sum(s.banio) as banio
    from sk1 s left join art a on a.sku = s.sku
    group by 1, 2),
  etq as (
    select x.proveedor, jsonb_agg(jsonb_build_object('descripcion', x.nom, 'b', x.b) order by x.b desc) as arr
    from (select proveedor, nom, b, row_number() over (partition by proveedor order by b desc, nom) as rn
          from sk where b > 0 and nom !~* v_merch) x
    where x.rn <= 5 group by x.proveedor),
  rev as (   -- revelación: la etiqueta nueva (sin ventas en todo el año anterior, en ningún tamaño) que más vendió
    select distinct on (proveedor) proveedor, jsonb_build_object('descripcion', nom, 'b', b) as j
    from sk where not promo and b >= 30 and coalesce(banio, 0) <= 0 and nom !~* v_merch
    order by proveedor, b desc),
  cre as (   -- la que más creció contra el mismo período del año anterior
    select distinct on (proveedor) proveedor, jsonb_build_object('descripcion', nom, 'b', b, 'bp', bp) as j
    from sk where not promo and bp >= 30 and b - bp > 0 and nom !~* v_merch
    order by proveedor, b - bp desc),
  mar as (   -- por marca (solo proveedores con marcas cargadas en wrapped_prov_marcas); sin diluyentes ni materiales
    select x.proveedor,
           jsonb_agg(jsonb_build_object('marca', x.marca, 'b', x.b, 'bp', coalesce(x.bp, 0), 'top', x.top)
                     order by (x.orden >= 99), x.b desc) as arr
    from (select s.proveedor, m.marca, min(m.orden) as orden, sum(s.b) as b, sum(s.bp) as bp,
                 (array_agg(s.nom order by s.b desc nulls last) filter (where not s.promo and s.b > 0))[1] as top
          from sk s
          cross join lateral (select mm.marca, mm.orden from wrapped_prov_marcas mm
                              where mm.proveedor = s.proveedor and s.nom ~* mm.patron
                              order by mm.orden limit 1) m
          where s.nom !~* v_merch
            and s.nom !~* '^(sprite|cepita|schweppes|soda|san telmo|secco|seven up)'   -- diluyentes de los combos
          group by 1, 2 having sum(s.b) > 0) x
    group by x.proveedor),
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
        'revelacion', rv.j, 'crecio', cr.j, 'marcas', coalesce(mk.arr, '[]'::jsonb),
        'rubros', coalesce(r.obj, '{}'::jsonb), 'zonas', coalesce(z.obj, '{}'::jsonb)
      ) as j
    from tot t
    join cl using (proveedor)
    join meses m using (proveedor)
    left join etq e using (proveedor)
    left join mar mk using (proveedor)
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

-- ============================================================================
-- EJECUCIONES EN EL PUNTO DE VENTA (3/12/2026, pedido de Josefina: "dale mucho énfasis").
-- Una fila = una ejecución con evidencia (foto, pieza o video) del equipo de trade.
-- Las fotos viven en el repo: tu-anio/proveedor/ej/<proveedor>/ (rutas relativas a /tu-anio/proveedor/).
-- La página arma las placas solas: número total, collage ON, qué se armó, videos, piezas y collage OFF.
-- Un proveedor sin filas acá no ve esas placas.
-- ============================================================================
create table if not exists public.wrapped_prov_ejecuciones (
  id bigserial primary key,
  anio int not null,
  proveedor text not null,                 -- igual que wrapped_proveedores.proveedor
  canal text not null check (canal in ('on','off')),
  categoria text not null,                 -- on: carrito | spritzeria | pop | activacion | experiencia ; off: exhibicion | gondola | pop
  marca text,
  titulo text not null,                    -- lo que se ve en la foto: 'Carrito Aperol', 'Puntera Campari Orange'…
  lugar text,                              -- local (ON); null en OFF
  fotos text[] not null default '{}',      -- fotos en el lugar
  piezas text[] not null default '{}',     -- piezas de comunicación (flyers, posteos)
  video text,
  orden int not null default 0,
  creado_at timestamptz not null default now()
);
create index if not exists wrapped_prov_ejecuciones_prov on public.wrapped_prov_ejecuciones (anio, proveedor);
alter table public.wrapped_prov_ejecuciones enable row level security;   -- sin políticas: se lee solo por la RPC

-- Número de tapa a mano (decisión comercial): si está cargado, la placa muestra "+N" en vez del conteo.
alter table public.wrapped_proveedores add column if not exists ejecuciones_mas int;

create or replace function public.wrapped_prov_ver(p_token text, p_contar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare d jsonb; v_prov text; v_anio int; v_mas int;
begin
  if p_token is null or length(p_token) < 12 then return null; end if;
  if p_contar then
    update wrapped_proveedores
       set vistas = vistas + 1, primera_vista = coalesce(primera_vista, now()), ultima_vista = now()
     where token = p_token
     returning datos, proveedor, anio, ejecuciones_mas into d, v_prov, v_anio, v_mas;
  else
    select datos, proveedor, anio, ejecuciones_mas into d, v_prov, v_anio, v_mas from wrapped_proveedores where token = p_token;
  end if;
  if d is null then return null; end if;
  return d || jsonb_build_object('ejecuciones_mas', v_mas, 'ejecuciones', coalesce((
    select jsonb_agg(jsonb_build_object('canal', e.canal, 'categoria', e.categoria, 'marca', e.marca, 'titulo', e.titulo,
             'lugar', e.lugar, 'fotos', to_jsonb(e.fotos), 'piezas', to_jsonb(e.piezas), 'video', e.video) order by e.orden, e.id)
      from wrapped_prov_ejecuciones e where e.anio = v_anio and e.proveedor = v_prov), '[]'::jsonb));
end
$$;
revoke all on function public.wrapped_prov_ver(text, boolean) from public;
grant execute on function public.wrapped_prov_ver(text, boolean) to anon, authenticated;

-- Campari Group 2026: evidencias ON del Drive del equipo de trade (oct–nov) + 7 fotos OFF que pasó Josefina.
-- Conteo: una ejecución por tipo + lugar (varias fotos del mismo carrito = 1). Archivos repetidos con otro
-- nombre se contaron una vez (videos Puerto Chapas = Ramal; Focus = "Fiesta Jungle").
-- Fotos de barra sacadas de los videos (on-*.jpg); Ocaso = flyer recortado sin la fila de logos de otras marcas.
-- Focus: el video muestra la barra de Aperol (el archivo "Carrito Campari - Muestra de Arte" del Drive está vacío).
delete from public.wrapped_prov_ejecuciones where anio = 2026 and proveedor = 'Campari Group';
insert into public.wrapped_prov_ejecuciones (anio, proveedor, canal, categoria, marca, titulo, lugar, fotos, piezas, video, orden) values
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Pan','{ej/campari/on-pan.jpg,ej/campari/on-pan-2.jpg}','{}',null,1),
 (2026,'Campari Group','on','carrito','Campari','Carrito Campari','Vita','{ej/campari/on-vita.jpg}','{}',null,2),
 (2026,'Campari Group','on','spritzeria','Aperol','Spritzería Aperol','Conga','{ej/campari/on-conga-neon.jpg,ej/campari/on-conga-mesa.jpg,ej/campari/on-conga-vereda.jpg}','{ej/campari/pz-conga-jueves.jpg,ej/campari/pz-conga-veredita.jpg}',null,3),
 (2026,'Campari Group','on','pop','Campari','Exhibición Campari','Gomez','{ej/campari/on-gomez.jpg}','{}',null,4),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Arenca Stacy','{ej/campari/on-arenca.jpg}','{}',null,5),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','El Conteiner','{ej/campari/on-conteiner.jpg}','{}',null,6),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','El Asadito','{ej/campari/on-asadito.jpg,ej/campari/on-asadito-2.jpg,ej/campari/on-asadito-3.jpg}','{ej/campari/pz-asadito.jpg}',null,7),
 (2026,'Campari Group','on','pop','Aperol','Aperol en la barra','Conga','{ej/campari/on-conga-barra.jpg}','{}',null,8),
 (2026,'Campari Group','on','pop','Campari','Promo Campari','Vicolo','{ej/campari/on-vicolo.jpg}','{}',null,9),
 (2026,'Campari Group','on','pop','Campari','Trago Campari','La Feliz','{ej/campari/on-lafeliz.jpg}','{}',null,10),
 (2026,'Campari Group','on','experiencia','Campari','Listening Club Campari','Fiaca','{ej/campari/on-fiaca.jpg}','{ej/campari/pz-vinilo.jpg}',null,11),
 (2026,'Campari Group','on','carrito','Campari','Carrito Campari','Pizaiolo','{ej/campari/on-pizaiolo.jpg}','{}','ej/campari/on-pizaiolo.mp4',12),
 (2026,'Campari Group','on','carrito','Campari','Carrito Campari','Vicolo','{ej/campari/on-vicolo-carrito.jpg}','{}','ej/campari/on-vicolo.mp4',13),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Patio Parque','{ej/campari/on-patio-parque.jpg}','{}','ej/campari/on-patio-parque.mp4',14),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Chirolas Sunset','{}','{ej/campari/pz-chirolas-sunset.jpg}',null,15),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Ocaso','{}','{ej/campari/pz-ocaso.jpg}',null,16),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Indoor After Sport','{ej/campari/on-indoor.jpg}','{}',null,17),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Zitto Shopping','{ej/campari/on-zitto-shopping.jpg}','{}',null,18),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Puerto Chapas','{ej/campari/on-puerto-chapas.jpg}','{}',null,19),
 (2026,'Campari Group','on','carrito','Campari','Carrito Campari','El Taller del Turco','{}','{ej/campari/pz-taller-carrito.jpg}',null,20),
 (2026,'Campari Group','on','carrito','Campari','Carrito Campari','La Feliz','{}','{ej/campari/pz-lafeliz.jpg}',null,21),
 (2026,'Campari Group','on','carrito','Aperol','Carrito Aperol','Focus · Muestra de Arte','{ej/campari/on-focus.jpg}','{}',null,22),
 (2026,'Campari Group','on','spritzeria','Aperol','Spritzería Aperol','Zitto','{}','{ej/campari/pz-zitto-pizza.jpg,ej/campari/pz-zitto-miercoles.jpg}',null,23),
 (2026,'Campari Group','on','spritzeria','Aperol','Spritzería Aperol','Santa Margarita','{}','{ej/campari/pz-santa-margarita.jpg}',null,24),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Mariscal','{}','{ej/campari/pz-mariscal.jpg}',null,25),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Chirolas','{}','{ej/campari/pz-chirolas.jpg}',null,26),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Baanhouse','{}','{ej/campari/pz-baan.jpg}',null,27),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','El Taller del Turco','{}','{ej/campari/pz-taller-aperol.jpg}',null,28),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Zitto','{}','{ej/campari/pz-zitto-happy.jpg}',null,29),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Santa Margarita','{}','{ej/campari/pz-santa-2x1.jpg}',null,30),
 (2026,'Campari Group','on','pop','Aperol','Promo Aperol','Rame','{}','{ej/campari/pz-rame-aperol.jpg}',null,31),
 (2026,'Campari Group','on','pop','Campari','Promo Campari','El Taller del Turco','{}','{ej/campari/pz-taller-campari.jpg}',null,32),
 (2026,'Campari Group','on','pop','Campari','Promo Campari','Chito','{}','{ej/campari/pz-chito.jpg}',null,33),
 (2026,'Campari Group','on','pop','Campari','Promo Campari','Rame','{}','{ej/campari/pz-rame-campari.jpg}',null,34),
 (2026,'Campari Group','on','activacion','SKYY','Activación SKYY','Wabi','{}','{ej/campari/pz-wabi.jpg,ej/campari/pz-wabi-2.jpg}',null,35),
 (2026,'Campari Group','on','activacion','SKYY','Activación SKYY','Guaracheoo','{}','{ej/campari/pz-guaracheo.jpg}',null,36),
 (2026,'Campari Group','on','activacion','SKYY','Activación SKYY','Plan B','{}','{}',null,37),
 (2026,'Campari Group','on','activacion','SKYY','Fiesta sponsoreada SKYY','Plan B','{}','{ej/campari/pz-planb-fiesta.jpg}',null,38),
 (2026,'Campari Group','on','activacion','SKYY','Bandas en vivo SKYY','La Isla','{}','{}',null,39),
 (2026,'Campari Group','on','experiencia','Campari','Rock & Roof Campari','Gomez Rooftop','{}','{ej/campari/pz-rockroof.jpg}',null,40),
 (2026,'Campari Group','on','experiencia',null,'After Sport','Club de Golf','{}','{}',null,41),
 (2026,'Campari Group','off','exhibicion','Campari','Puntera Campari Orange',null,'{ej/campari/off-puntera-campari.jpg}','{}',null,101),
 (2026,'Campari Group','off','exhibicion','SKYY','Exhibidor SKYY',null,'{ej/campari/off-exhibidor-skyy.jpg}','{}',null,102),
 (2026,'Campari Group','off','exhibicion',null,'Isla de combos',null,'{ej/campari/off-isla-combos.jpg}','{}',null,103),
 (2026,'Campari Group','off','gondola',null,'Góndola de aperitivos',null,'{ej/campari/off-gondola-aperitivos.jpg}','{}',null,104),
 (2026,'Campari Group','off','gondola','SKYY','Góndola de vodkas',null,'{ej/campari/off-gondola-vodkas.jpg}','{}',null,105),
 (2026,'Campari Group','off','exhibicion','SKYY','Exhibición SKYY',null,'{ej/campari/off-exhibicion-skyy.jpg}','{}',null,106),
 (2026,'Campari Group','off','pop','SKYY','Material SKYY Jungle',null,'{ej/campari/off-skyy-jungle.jpg}','{}',null,107);

-- Campari: en la tapa de ejecuciones va "+50" (pedido de Josefina, 3/12; documentadas con evidencia: 48).
update public.wrapped_proveedores set ejecuciones_mas = 50 where anio = 2026 and proveedor = 'Campari Group';
