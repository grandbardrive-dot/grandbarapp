-- Aplicado en la base del Manual el 16/12/2026 (migración convivencia_6_marcas).
-- Convivencia Campari pasa de 5 a 6 marcas: Skyy neutro y Skyy de sabor suman por separado
-- ("todas suman en realidad, other sería todo lo demás, en skyy neutro y de sabor se suma por
-- separado"). El período sigue siendo el trimestre en curso (Q).
--
-- La marca de los artículos NO cambia: la Cobertura (club_campari_avance → cobertura_productos)
-- sigue contando "Skyy Inf" con neutro y sabores juntos. La separación va en la columna nueva
-- `linea`, que solo usa cobertura_5t.
--
-- Arreglos de la lista de artículos (comparación con el archivo de Campari del 16/12):
--  · se saca el renglón "--------" (conceptos sin código de artículo), que contaba como Campari;
--  · se suman el combo Skyy VTK (Campari lo cuenta como Skyy Infusions), el combo Skyy Neutro +
--    Seven Up, Old Smuggler 1 lt, Cazalis, la promo Bulldog OFF y el VAP Aperol + Cinzano.
--  · Los "Kit" (Aperol Verano, Campari Verano, Aperol Día del Amigo) quedan afuera hasta confirmar
--    si traen la botella. Cinzano sigue afuera (desde 11/2026).

alter table public.club_campari_marcas add column if not exists linea text;
comment on column public.club_campari_marcas.linea is
  'Solo Convivencia (cobertura_5t): ''Skyy Vodka'' = Skyy neutro. La marca sigue siendo Skyy Inf para la Cobertura.';

update public.club_campari_marcas set linea = 'Skyy Vodka'
 where marca = 'Skyy Inf' and sku in ('02040509','02040541','02041235','02041242','02041271');

delete from public.club_campari_marcas where sku = '--------';

insert into public.club_campari_marcas (sku, marca, linea) values
  ('10010122', 'Skyy Inf', null),          -- Promo Vodka Skyy Raspberry VTK x 700 ml (combo)
  ('02510101', 'Skyy Inf', 'Skyy Vodka'),  -- Combo Skyy Neutro + Seven Up
  ('02040105', 'Others',   null),          -- Old Smuggler Añejo x 1000 ml
  ('02040601', 'Others',   null),          -- Cazalis Leger
  ('02040603', 'Others',   null),          -- Cazalis Bitter
  ('02041205', 'Others',   null),          -- Promo Bulldog OFF
  ('02040677', 'Aperol',   null)           -- VAP Aperol + Cinzano To Spritz x 750 ml
on conflict (sku, marca) do nothing;

-- skyy (cualquier Skyy) se mantiene para quien ya lo usa (aviso "Sin Campari", etc.).
-- Convivencia usa skyy_vodka (neutro) y skyy_inf (sabores) por separado.
drop function if exists public.cobertura_5t(text[]);
create function public.cobertura_5t(codes text[] default null::text[])
 returns table(cliente_codigo text, aperol date, campari date, cynar date, skyy date, others date,
               skyy_vodka date, skyy_inf date)
 language sql
 stable security definer
 set search_path = public
as $function$
  select vc.cliente_codigo,
    max(vc.fecha) filter (where m.marca = 'Aperol')   as aperol,
    max(vc.fecha) filter (where m.marca = 'Campari')  as campari,
    max(vc.fecha) filter (where m.marca = 'Cynar')    as cynar,
    max(vc.fecha) filter (where m.marca = 'Skyy Inf') as skyy,
    max(vc.fecha) filter (where m.marca = 'Others')   as others,
    max(vc.fecha) filter (where m.marca = 'Skyy Inf' and m.linea = 'Skyy Vodka')                as skyy_vodka,
    max(vc.fecha) filter (where m.marca = 'Skyy Inf' and m.linea is distinct from 'Skyy Vodka') as skyy_inf
  from ventas_cliente vc
  join club_campari_marcas m on m.sku = lpad(vc.sku, 8, '0')
  where vc.fecha >= date_trunc('quarter', current_date)::date
    and vc.unidades > 0
    and (codes is null or vc.cliente_codigo = any(codes))
  group by vc.cliente_codigo;
$function$;

grant execute on function public.cobertura_5t(text[]) to anon, authenticated, service_role;
