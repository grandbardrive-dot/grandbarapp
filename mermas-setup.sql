-- ============================================================
--  MERMAS Y ROTURAS del depósito (10/12/2026) — base del Portal (xqhyemccbwmzxqzkrtwa)
--  Carga: Iván Malvezzi. Lista de bajas: Laura. Listas: Sebastián. Dashboard: Francisco y Sebastián.
--  Todo pasa por la función `mermas` (service role): las tablas tienen RLS SIN políticas,
--  nadie las lee ni las escribe con la clave pública.
-- ============================================================

-- Quién entra y con qué perfil. Nadie más tiene acceso al módulo.
--   carga     = Iván (carga, ve sus últimos 14 días, edita/borra mientras no esté dada de baja)
--   bajas     = Laura (lista de bajas, tilda "dada de baja")
--   admin     = Sebastián (administra las listas y ve todo)
--   dashboard = Francisco (solo el dashboard)
create table if not exists public.mermas_acceso (
  email  text primary key,
  perfil text not null check (perfil in ('carga','bajas','admin','dashboard')),
  nombre text
);

-- Las listas desplegables. Un ítem desactivado no sale en la carga, pero los registros viejos lo conservan.
create table if not exists public.mermas_listas (
  id        bigserial primary key,
  lista     text not null check (lista in ('causa','situacion','responsable','encargado','area','ruta')),
  nombre    text not null,
  orden     int  not null default 0,
  activo    boolean not null default true,
  pide_ruta boolean not null default false,   -- solo Áreas: Reparto pide Ruta
  creado    timestamptz not null default now(),
  unique (lista, nombre)
);

create table if not exists public.mermas (
  id          bigserial primary key,
  evento      bigint not null,
  fecha       date   not null,
  sku         text   not null,
  producto    text   not null,                 -- descripción TAL COMO ESTABA al cargar
  unidades    int    not null check (unidades > 0),
  causa_id    bigint not null references public.mermas_listas(id),
  origen_id   bigint not null references public.mermas_listas(id),
  origen_grupo text  not null check (origen_grupo in ('llego','persona')),
  encargado_id bigint not null references public.mermas_listas(id),
  area_id     bigint not null references public.mermas_listas(id),
  ruta_id     bigint references public.mermas_listas(id),
  obs         text,
  costo_unit  numeric,                         -- costo del ERP al cargar (null = sin costo conocido)
  valor       numeric,                         -- unidades × costo_unit
  cargado_por uuid, cargado_por_nombre text, cargado_en timestamptz not null default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  baja        boolean not null default false,
  baja_por    uuid, baja_por_nombre text, baja_en timestamptz
);
create index if not exists mermas_fecha_idx on public.mermas (fecha);
create index if not exists mermas_baja_idx on public.mermas (baja, cargado_en);
create index if not exists mermas_cargado_idx on public.mermas (cargado_en);

alter table public.mermas_acceso enable row level security;
alter table public.mermas_listas enable row level security;
alter table public.mermas        enable row level security;
revoke all on public.mermas_acceso, public.mermas_listas, public.mermas from anon, authenticated;

-- Accesos con cuenta hoy. Iván y Francisco todavía no tienen usuario en el Portal:
-- cuando Nahuel les cree la cuenta, ponerles rol 'mermas' y sumar su mail acá, p. ej.:
--   update usuarios set rol = 'mermas', nombre = 'Iván Malvezzi' where email = '<mail de Iván>';
--   insert into mermas_acceso values ('<mail de Iván>', 'carga', 'Iván Malvezzi');
--   update usuarios set rol = 'mermas', nombre = 'Francisco' where email = '<mail de Francisco>';
--   insert into mermas_acceso values ('<mail de Francisco>', 'dashboard', 'Francisco');
insert into public.mermas_acceso (email, perfil, nombre) values
  ('proveedores@grandbar.com.ar', 'bajas', 'Laura'),
  ('sbertoldi@grandbar.com.ar',   'admin', 'Sebastián')
on conflict (email) do nothing;

-- Valores iniciales de las listas
insert into public.mermas_listas (lista, nombre, orden, pide_ruta)
select l, n, o, (l = 'area' and n = 'Reparto')
from (values
  ('causa','Abollado',1),('causa','Desvanecido',2),('causa','Falla',3),('causa','Faltantes',4),('causa','Manchado',5),
  ('causa','Picado',6),('causa','Pinchado',7),('causa','Roto',8),('causa','Sin etiqueta',9),('causa','Vencido',10),
  ('situacion','Abollado en Pallet',1),('situacion','Devolución',2),('situacion','En caja',3),('situacion','Pinchado en Pallet',4),
  ('responsable','Carolina Carrada',1),('responsable','Diego Sebastianelli',2),('responsable','Emmanuel Zalazar',3),
  ('responsable','Gastón Paredes',4),('responsable','Gastón Porro',5),('responsable','Geremias Montiel',6),
  ('responsable','Ivan Malvezzi',7),('responsable','Lucas Buenanueva',8),('responsable','Lucas Porro',9),
  ('responsable','Lucas Sanchez',10),('responsable','Matías Paredes',11),('responsable','Nicolás Russo',12),
  ('responsable','Ramiro Martínez',13),('responsable','Vanina Malanca',14),
  ('encargado','Ivan Malvezzi',1),('encargado','Lucas Porro',2),('encargado','Lucas Buenanueva',3),
  ('area','Spirits',1),('area','Vinos',2),('area','Reparto',3),('area','Gaseosas',4),('area','Mayoristas',5),
  ('ruta','1 - Ciudad',1),('ruta','2 - Guaymallén',2),('ruta','3 - Luján',3),('ruta','4 - Godoy Cruz',4),
  ('ruta','5 - Maipú',5),('ruta','6 - Este',6),('ruta','7 - Las Heras',7),('ruta','8 - Boliches',8)
) v(l, n, o)
on conflict (lista, nombre) do nothing;

-- ============================================================
--  En la base del MANUAL (fzaxwuuodseyyinveknn), donde están las ventas del ERP
--  (ventas_articulos = facturas − notas de crédito, por SKU y día). Ver mermas-manual.sql.
-- ============================================================
