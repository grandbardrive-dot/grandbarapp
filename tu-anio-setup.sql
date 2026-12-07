-- ============================================================
--  "Tu año con GrandBar" (resumen anual por cliente, estilo Wrapped) · 2/12/2026
--  Base: MANUAL (fzaxwuuodseyyinveknn). Lee ventas_cliente + ventas_articulos.
--
--  · familia2_nombres  → nombre de cada proveedor (4 primeros dígitos del SKU),
--                        copia de manual-vendedores/netlify/functions/_familia2.js
--  · wrapped_clientes  → una fila por cliente y año: el resumen ya calculado (datos)
--                        + un token privado para el link que se manda por WhatsApp.
--                        Sin políticas RLS: solo se lee con service role o con
--                        wrapped_ver(token), que devuelve UN cliente.
--  · wrapped_generar(anio, hasta) → recalcula todos (mantiene los tokens).
--  · wrapped_ver(token, contar)   → lo que lee la página tu-anio/ (anon).
-- ============================================================

create table if not exists public.familia2_nombres (
  prov   text primary key,
  nombre text not null,
  nombre_cliente text,                    -- cómo se le muestra al cliente, si difiere
  mostrar boolean not null default true   -- false = no aparece en "tus marcas" (Varios, Otros, Combos…)
);
alter table public.familia2_nombres enable row level security;
drop policy if exists familia2_lectura on public.familia2_nombres;
create policy familia2_lectura on public.familia2_nombres for select using (true);

insert into public.familia2_nombres (prov, nombre) values
('1002','Pernod Ricard'),
('1004','Pernod Ricard'),
('0101','BODEGA LUIGI BOSCA'),
('0102','BODEGA TRAPICHE'),
('0103','BODEGA NIETO SENETINER'),
('0104','BODEGA SALENTEIN'),
('0105','BODEGA CALLIA'),
('0106','BODEGA NAVARRO CORREAS'),
('0107','BODEGA MARRASO'),
('0108','BODEGA ETCHART'),
('0109','BODEGA BARBERIS'),
('0110','BODEGA MUMM'),
('0111','BODEGA LA RURAL'),
('0112','BODEGA FINCA LAS MORAS'),
('0114','BODEGA FABRE MONTMAYOU'),
('0115','BODEGA HUENTALA WINES'),
('0116','BODEGA BIANCHI'),
('0117','BODEGA ANDEAN'),
('0118','BODEGA CHANDON'),
('0119','BODEGAS CASA PIRQUE'),
('0120','BODEGA NORTON'),
('0121','BODEGA FAMILIA ZUCCARDI'),
('0122','BODEGA FECOVITA'),
('0123','BODEGA PIATELLI'),
('0125','BODEGA CATENA ZAPATA'),
('0126','BODEGA ALTOS LAS HORMIGAS'),
('0127','BODEGA EL ESTECO'),
('0128','BODEGA PULENTA STATE'),
('0129','GRUPO AVINEA'),
('0130','BODEGA LOS VALIENTES'),
('0131','BODEGA ATAMISQUE'),
('0133','BODEGA CUVELIER DE LOS ANDES'),
('0134','BODEGA ALFA CRUX'),
('0135','BODEGA TINTO NEGRO'),
('0136','BODEGA FINCA FLICHMAN'),
('0138','BODEGA MONTEVIEJO'),
('0139','BODEGA TRES 14'),
('0140','BODEGA ERNESTO CATENA VINEYARD'),
('0141','BODEGA CLOS DE LOS SIETE'),
('0142','BODEGA DIAMANDES'),
('0143','BODEGA ROLLAND WINE'),
('0144','BODEGA VISTALBA'),
('0145','BODEGA FINCA AGOSTINO'),
('0146','BODEGA LOPEZ'),
('0147','BODEGA BRESSIA'),
('0149','BODEGA MAURICIO LORCA'),
('0151','BODEGA ESCALA HUMANA'),
('0153','BODEGA TRIVENTO'),
('0155','BODEGA CORBEAU WINES'),
('0156','BODEGA VINYES OCULTS'),
('0157','BODEGA ESCORIHUELA'),
('0160','BODEGA CRUZAT'),
('0161','BODEGA MOSQUITA MUERTA'),
('0162','BODEGA LAS PERDICES'),
('0163','BODEGA EL RELATOR'),
('0164','BODEGA TAPIZ'),
('0165','BODEGA CASARENA'),
('0166','BODEGA CASA LA PRIMAVERA'),
('0167','BODEGA CHAMAN'),
('0168','BODEGA MARQUES'),
('0169','BODEGA FLECHAS DE LOS ANDES'),
('0170','BODEGA DOMAINE BOUSQUET'),
('0171','BODEGA KAIKEN'),
('0172','BODEGA MARCHIORI'),
('0173','BODEGA CORRAL DE PALOS'),
('0174','BODEGA LA IGNACIA'),
('0175','BODEGA REVANCHA'),
('0176','BODEGA FUEGO BLANCO'),
('0178','BODEGA ZORZAL'),
('0179','BODEGA ACHAVAL FERRER'),
('0180','BODEGA SEPTIMA'),
('0181','BODEGA TELTECA'),
('0182','BODEGA SAN HUBERTO'),
('0183','BODEGA FINCA AMBROSIA'),
('0184','BODEGA SUTER'),
('0186','BODEGA LA AZUL'),
('0187','BODEGA CAVAS ROSELL BOHER'),
('0188','BODEGA AMALAYA'),
('0189','BODEGA RENACER'),
('0190','VARIOS'),
('0191','BODEGA ANTIGAL'),
('0192','BODEGA FINCA BANDINI'),
('0193','BODEGA RUCA MALEN'),
('0194','BODEGA SAN PATRICIO DEL CHAÑAR'),
('0195','BODEGA SUSANA BALBO WINES'),
('0196','BODEGA MENDEL'),
('0197','BODEGA VIÑA COBOS'),
('0198','BODEGA DOÑA PAULA'),
('0199','BODEGA LAMADRID'),
('0201','Pernod Ricard'),
('0202','Diageo'),
('0203','Tres Blasones'),
('0204','Campari'),
('0205','Fratelli Branca'),
('0206','Cepas'),
('0207','La Triestina'),
('0208','Imdeba'),
('0210','Peters'),
('0212','Dellepiane'),
('0215','Wine Supply'),
('0216','Otros'),
('0217','Phaedrus'),
('0218','Premier'),
('0219','Distribuidora Dilcor'),
('0221','Cosmopolita'),
('0223','La Fuerza'),
('0224','Fika Mixologia Botanica'),
('0227','Restinga'),
('0231','Casa Rosa'),
('0234','Wine Man'),
('0235','Calavera'),
('0236','Andina Compañia Destilera'),
('0237','Ready to Drink'),
('0238','Distribuidora DBA'),
('0239','Aconcagua Destilley'),
('0240','Mendoza Drinks'),
('0242','Salentein Jack Daniel´s'),
('0243','Paul et Pierre'),
('0244','Alquimista de Valinor'),
('0245','Algido'),
('0246','Distribuidora Wally'),
('0247','Federal'),
('0248','Hilbing Franke Destillery'),
('0249','Ribella Vermouth'),
('0250','Destileria Roldan'),
('0251','Combos'),
('0252','Chandon'),
('0253','Cinzano'),
('0254','Imdeba'),
('0303','Zuelo'),
('0307','PULPAS CALIPUL'),
('0315','Puntanos'),
('0318','Corazon de Lunlunta'),
('0401','SEGAFREDO'),
('0503','ELFE S.A.'),
('0510','PEÑON DEL AGUILA'),
('0511','HAWAII'),
('0512','ANTARES'),
('0701','Coca Cola'),
('0703','Aguas Danone'),
('0704','Citric'),
('0705','Talca'),
('0707','Hawaii'),
('0708','Energizantes'),
('0710','Britvic Argentina'),
('0720','Secco'),
('0721','Crocante'),
('0722','La Virtud'),
('0723','Pepsi')
on conflict (prov) do update set nombre = excluded.nombre;

update public.familia2_nombres set nombre_cliente = 'Jack Daniel''s' where prov = '0242';
update public.familia2_nombres set mostrar = false where prov in ('0190','0216','0251','0237');

create table if not exists public.wrapped_clientes (
  anio            int  not null,
  codigo          text not null,                 -- código del cliente sin ceros a la izquierda
  token           text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  nombre          text,
  tipo            text,
  vendedor_codigo text,
  vendedor_nombre text,
  datos           jsonb not null,
  generado_at     timestamptz not null default now(),
  vistas          int not null default 0,
  primera_vista   timestamptz,
  ultima_vista    timestamptz,
  enviado_at      timestamptz,
  enviado_por     text,
  primary key (anio, codigo)
);
alter table public.wrapped_clientes enable row level security;   -- sin políticas a propósito
create index if not exists wrapped_clientes_vend on public.wrapped_clientes (anio, vendedor_codigo);

-- ------------------------------------------------------------
--  Recalcula el resumen de todos los clientes con compras en el año.
--  hasta (opcional): por defecto, el último día del último mes cerrado.
--  Compara contra el mismo período del año anterior.
-- ------------------------------------------------------------
create or replace function public.wrapped_generar(p_anio int default null, p_hasta date default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anio   int  := coalesce(p_anio, extract(year from current_date)::int);
  v_desde  date := make_date(v_anio, 1, 1);
  v_hasta  date := coalesce(p_hasta, least((date_trunc('month', current_date) - interval '1 day')::date, make_date(v_anio, 12, 31)));
  v_pdesde date := make_date(v_anio - 1, 1, 1);
  v_phasta date := (v_hasta - interval '1 year')::date;
  n int;
begin
  with
  cli as (
    select distinct on (ltrim(trim(c.codigo_cliente), '0'))
           ltrim(trim(c.codigo_cliente), '0') as cod, c.codigo_cliente, c.nombre,
           coalesce(nullif(trim(c.tipo), ''), 'otros') as tipo, ltrim(ve.codigo, '0') as vend_cod, ve.nombre as vend_nom
    from clientes c
    left join vendedores ve on ve.id = c.vendedor_id
    where c.activo is not false
      and not exists (select 1 from clientes_estado ce
                      where ltrim(trim(ce.codigo), '0') = ltrim(trim(c.codigo_cliente), '0') and ce.activo = false)
    order by ltrim(trim(c.codigo_cliente), '0'), c.created_at desc nulls last
  ),
  art as (select distinct on (sku) sku, descripcion from ventas_articulos order by sku, fecha desc),
  v as (
    select ltrim(trim(vc.cliente_codigo), '0') as cod, vc.fecha, vc.sku, vc.unidades,
           case when left(vc.sku, 2) in ('01', '13') then 'vinos'
                when left(vc.sku, 2) = '02' then 'espirituosas'
                when left(vc.sku, 2) = '05' then 'cervezas'
                when left(vc.sku, 2) in ('07', '08') then 'sin_alcohol'
                else 'otros' end as cat
    from ventas_cliente vc
    where vc.fecha between v_pdesde and v_hasta
      -- solo bebidas: vinos, espirituosas, cervezas y sin alcohol (afuera café, pulpas, merchandising…)
      and left(vc.sku, 2) in ('01', '13', '02', '05', '07', '08')
  ),
  y      as (select v.* from v join cli using (cod) where v.fecha >= v_desde),
  tot    as (select cod, sum(unidades) as b,
                    count(distinct fecha) filter (where unidades > 0) as dias,
                    count(distinct sku)   filter (where unidades > 0) as etq
             from y group by cod having sum(unidades) > 0),
  prev   as (select cod, sum(unidades) as b from v where fecha between v_pdesde and v_phasta group by cod),
  prevsku as (select distinct cod, sku from v where fecha < v_desde and unidades > 0),
  ysku   as (select cod, sku, cat, sum(unidades) as b from y group by cod, sku, cat),
  nue    as (select ys.* from ysku ys
             where ys.b > 0 and not exists (select 1 from prevsku p where p.cod = ys.cod and p.sku = ys.sku)),
  nuec   as (select cod, count(*) as n from nue group by cod),
  meses  as (select t.cod, jsonb_agg(coalesce(m.b, 0) order by g.m) as arr
             from tot t cross join generate_series(1, 12) g(m)
             left join (select cod, extract(month from fecha)::int as mm, sum(unidades) as b from y group by 1, 2) m
                    on m.cod = t.cod and m.mm = g.m
             group by t.cod),
  dsem   as (select t.cod, jsonb_agg(coalesce(d.n, 0) order by g.d) as arr
             from tot t cross join generate_series(1, 7) g(d)
             left join (select cod, extract(isodow from fecha)::int as dd, count(distinct fecha) as n
                        from y where unidades > 0 group by 1, 2) d
                    on d.cod = t.cod and d.dd = g.d
             group by t.cod),
  mix    as (select cod, jsonb_object_agg(cat, b) as obj
             from (select cod, cat, sum(unidades) as b from y group by 1, 2 having sum(unidades) > 0) x
             group by cod),
  bod    as (select x.cod, jsonb_agg(jsonb_build_object('prov', x.prov, 'nombre', x.nombre, 'b', x.b) order by x.b desc) as arr
             -- se agrupa por nombre: Pernod Ricard tiene 3 códigos (0201/1002/1004)
             from (select ys.cod, min(left(ys.sku, 4)) as prov, coalesce(f.nombre_cliente, f.nombre) as nombre, sum(ys.b) as b,
                          row_number() over (partition by ys.cod order by sum(ys.b) desc, coalesce(f.nombre_cliente, f.nombre)) as rn
                   from ysku ys
                   join familia2_nombres f on f.prov = left(ys.sku, 4) and f.mostrar
                   where ys.cat in ('vinos', 'espirituosas', 'cervezas')
                   group by ys.cod, coalesce(f.nombre_cliente, f.nombre) having sum(ys.b) > 0) x
             where x.rn <= 5 group by x.cod),
  etq    as (select x.cod, jsonb_agg(jsonb_build_object('descripcion', coalesce(a.descripcion, x.sku), 'b', x.b) order by x.b desc) as arr
             from (select cod, sku, b, row_number() over (partition by cod order by b desc, sku) as rn
                   from ysku where cat in ('vinos', 'espirituosas', 'cervezas') and b > 0) x
             left join art a on a.sku = x.sku
             where x.rn <= 5 group by x.cod),
  nuet   as (select x.cod, jsonb_agg(jsonb_build_object('descripcion', coalesce(a.descripcion, x.sku), 'b', x.b) order by x.b desc) as arr
             from (select cod, sku, b, row_number() over (partition by cod order by b desc, sku) as rn
                   from nue where cat in ('vinos', 'espirituosas', 'cervezas')) x
             left join art a on a.sku = x.sku
             where x.rn <= 3 group by x.cod),
  rk     as (select t.cod, rank() over (partition by c.tipo order by t.b desc) as puesto,
                    count(*) over (partition by c.tipo) as de
             from tot t join cli c using (cod)),
  datos  as (
    select c.cod, c.nombre, c.tipo, c.vend_cod, c.vend_nom,
      jsonb_build_object(
        'cliente', jsonb_build_object('codigo', c.codigo_cliente, 'nombre', c.nombre, 'tipo', c.tipo, 'vendedor', c.vend_nom),
        'anio', v_anio, 'desde', v_desde, 'hasta', v_hasta,
        'botellas', t.b, 'botellas_prev', coalesce(p.b, 0),
        'dias_compra', t.dias, 'etiquetas', t.etq, 'nuevas', coalesce(nc.n, 0),
        'meses', m.arr, 'dias_semana', d.arr, 'mix', coalesce(x.obj, '{}'::jsonb),
        'top_bodegas', coalesce(bo.arr, '[]'::jsonb), 'top_etiquetas', coalesce(e.arr, '[]'::jsonb),
        'nuevas_top', coalesce(nt.arr, '[]'::jsonb),
        'ranking', case when r.de >= 20 then jsonb_build_object('puesto', r.puesto, 'de', r.de) end
      ) as j
    from tot t
    join cli c using (cod)
    join meses m using (cod)
    join dsem d using (cod)
    left join prev p using (cod)
    left join nuec nc using (cod)
    left join mix x using (cod)
    left join bod bo using (cod)
    left join etq e using (cod)
    left join nuet nt using (cod)
    left join rk r using (cod)
  )
  insert into wrapped_clientes (anio, codigo, nombre, tipo, vendedor_codigo, vendedor_nombre, datos, generado_at)
  select v_anio, cod, nombre, tipo, vend_cod, vend_nom, j, now() from datos
  on conflict (anio, codigo) do update
    set nombre = excluded.nombre, tipo = excluded.tipo, vendedor_codigo = excluded.vendedor_codigo,
        vendedor_nombre = excluded.vendedor_nombre, datos = excluded.datos, generado_at = excluded.generado_at;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function public.wrapped_generar(int, date) from public, anon, authenticated;

-- ------------------------------------------------------------
--  Lo que lee la página pública con el token del link.
--  contar=false para las vistas previas del equipo (no suma "vistas").
-- ------------------------------------------------------------
create or replace function public.wrapped_ver(p_token text, p_contar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare d jsonb;
begin
  if p_token is null or length(p_token) < 12 then return null; end if;
  if p_contar then
    update wrapped_clientes
       set vistas = vistas + 1, primera_vista = coalesce(primera_vista, now()), ultima_vista = now()
     where token = p_token
     returning datos into d;
  else
    select datos into d from wrapped_clientes where token = p_token;
  end if;
  return d;
end
$$;
revoke all on function public.wrapped_ver(text, boolean) from public;
grant execute on function public.wrapped_ver(text, boolean) to anon, authenticated;

-- Primera carga (año en curso hasta el último mes cerrado):
-- select public.wrapped_generar(2026);

-- ------------------------------------------------------------------
-- Link único (2/12/2026): portalgrandbar.com/tu-anio/ pide el número de
-- cliente (con o sin ceros adelante) y esta función devuelve su token.
-- OJO: cualquiera que pruebe números ve el resumen de ese cliente
-- (decisión de Josefina: solo número, sin CUIT).
-- Desde el 3/12/2026 cada número que se escribe queda anotado en
-- wrapped_intentos, exista o no (pedido de Josefina). Antes de esa fecha
-- solo están las vistas por cliente (wrapped_clientes.vistas).
-- ------------------------------------------------------------------
create table if not exists public.wrapped_intentos (
  id          bigint generated always as identity primary key,
  creado      timestamptz not null default now(),
  tipeado     text,          -- lo que mandó la página (solo dígitos)
  codigo      text,          -- normalizado, sin ceros adelante
  anio        int,
  encontrado  boolean not null
);
alter table public.wrapped_intentos enable row level security;  -- sin políticas: solo service role
revoke all on public.wrapped_intentos from anon, authenticated;
create index if not exists wrapped_intentos_creado on public.wrapped_intentos (creado);

create or replace function public.wrapped_por_codigo(p_codigo text, p_anio int default null)
returns text
language plpgsql volatile security definer
set search_path = public
as $$
declare
  c text := nullif(ltrim(regexp_replace(coalesce(p_codigo,''), '\D', '', 'g'), '0'), '');
  a int  := coalesce(p_anio, (select max(anio) from wrapped_clientes));
  t text;
begin
  if c is not null then
    select w.token into t from wrapped_clientes w where w.codigo = c and w.anio = a limit 1;
  end if;
  insert into wrapped_intentos (tipeado, codigo, anio, encontrado)
  values (left(p_codigo, 40), c, a, t is not null);
  return t;
end
$$;
revoke all on function public.wrapped_por_codigo(text, int) from public;
grant execute on function public.wrapped_por_codigo(text, int) to anon, authenticated;
