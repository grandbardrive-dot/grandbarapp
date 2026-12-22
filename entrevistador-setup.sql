-- ============================================================
--  El asistente que aprende (entrevistador) — 22/12/2026
--  Correr en el proyecto del PORTAL/HUB (xqhyemccbwmzxqzkrtwa) → SQL Editor
--
--  Una burbuja de ayuda que aparece en todos los portales y, charlando,
--  va entendiendo el trabajo de cada persona de GrandBar para despues
--  armarle su propio seguimiento (como "Rita", el agente de Andrea).
--
--   · entrevistador_charlas       la conversacion de cada persona (una por persona)
--   · entrevistador_conocimiento  lo que fue aprendiendo del trabajo de la persona
--   · entrevistador_perfil        el "perfil de trabajo" destilado (uno por persona)
--   · procesos_descubiertos       tareas/procesos concretos que descubrio;
--                                 son la materia prima para generar su "Rita"
--
--  Las cuatro tablas quedan CERRADAS: RLS prendido y sin ninguna regla, asi que
--  desde el navegador no se lee ni se escribe nada. Todo pasa por las functions
--  entrevistador y entrevistador-background, que verifican la sesion y usan la
--  llave de servicio. Lo recopilado lo ve SOLO Direccion (en entrevistador-dir).
-- ============================================================

create table if not exists public.entrevistador_charlas (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null unique,
  -- La conversacion tal cual se le manda a Claude (con los bloques de
  -- pensamiento sin tocar: si se editan, la API los rechaza). Solo se agrega.
  mensajes        jsonb not null default '[]'::jsonb,
  estado          text not null default 'listo'
                  check (estado in ('listo', 'pensando', 'trabajando', 'error')),
  error           text,
  pensando_desde  timestamptz,
  -- Para el saludo proactivo: el dia que saludo por ultima vez (1 saludo/dia).
  saludo_fecha    date,
  ultima_fecha    date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.entrevistador_conocimiento (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null,
  texto       text not null check (length(texto) between 1 and 2000),
  tema        text,
  activa      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists entrevistador_conoc_usuario_idx on public.entrevistador_conocimiento (usuario_id, created_at desc);

create table if not exists public.entrevistador_perfil (
  usuario_id        uuid primary key,
  rol               text,
  resumen           text,
  responsabilidades jsonb not null default '[]'::jsonb,
  herramientas      jsonb not null default '[]'::jsonb,
  frecuencias       jsonb not null default '{}'::jsonb,
  actualizado_at    timestamptz not null default now()
);

create table if not exists public.procesos_descubiertos (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null,
  rol             text,
  nombre          text not null,
  detalle         text,
  frecuencia      text,                 -- 'diaria' | 'semanal' | 'habiles' | 'mensual' | 'ocasional'
  horarios        text[] not null default '{}',
  fuente_sugerida text,                 -- de donde se podria verificar solo (ej. "ERP facturacion")
  estado          text not null default 'propuesto'
                  check (estado in ('propuesto', 'en_revision', 'aprobado', 'descartado', 'convertido')),
  tarea_id        uuid,                 -- se completa cuando Desarrollo lo vuelve tarea de Rita (procesos_tareas.id)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists procesos_descubiertos_usuario_idx on public.procesos_descubiertos (usuario_id, estado);

alter table public.entrevistador_charlas      enable row level security;
alter table public.entrevistador_conocimiento enable row level security;
alter table public.entrevistador_perfil       enable row level security;
alter table public.procesos_descubiertos      enable row level security;

-- Sin reglas a proposito: con RLS prendido y ninguna regla, solo la llave de
-- servicio (las functions) puede leer o escribir. Por las dudas se borra
-- cualquier regla que alguien haya creado a mano.
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public'
             and tablename in ('entrevistador_charlas', 'entrevistador_conocimiento', 'entrevistador_perfil', 'procesos_descubiertos') loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

revoke all on public.entrevistador_charlas, public.entrevistador_conocimiento,
              public.entrevistador_perfil, public.procesos_descubiertos
       from anon, authenticated;

-- Comprobar: las cuatro tienen que dar rls = true y reglas = 0
select c.relname as tabla, c.relrowsecurity as rls,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as reglas
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('entrevistador_charlas', 'entrevistador_conocimiento', 'entrevistador_perfil', 'procesos_descubiertos')
  and c.relkind = 'r'
order by 1;
