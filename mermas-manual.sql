-- ============================================================
--  MERMAS Y ROTURAS (10/12/2026) — base del MANUAL (fzaxwuuodseyyinveknn)
--  Dos consultas de solo lectura sobre ventas_articulos (ventas del ERP por SKU y día,
--  facturas − notas de crédito). Las usa la función `mermas`.
-- ============================================================

-- Costo unitario de cada SKU según el ERP: el de la última venta con costo (último año).
create or replace function public.mermas_costos(p_skus text[])
returns table (sku text, costo_unit numeric, fecha date)
language sql stable
as $$
  select distinct on (v.sku) v.sku, round(v.costo / v.unidades, 2), v.fecha
  from public.ventas_articulos v
  where v.sku = any(p_skus) and v.unidades > 0 and v.costo > 0
    and v.fecha >= current_date - 365
  order by v.sku, v.fecha desc;
$$;

-- Unidades despachadas por día (todas las que salieron facturadas, netas de NC).
create or replace function public.mermas_despachadas(p_desde date, p_hasta date)
returns table (fecha date, unidades numeric)
language sql stable
as $$
  select v.fecha, sum(v.unidades)
  from public.ventas_articulos v
  where v.fecha between p_desde and p_hasta
  group by v.fecha
  order by v.fecha;
$$;

grant execute on function public.mermas_costos(text[]) to anon, authenticated;
grant execute on function public.mermas_despachadas(date, date) to anon, authenticated;

-- 11/12/2026: Familia 1 de cada SKU según el ERP (2 primeros dígitos de la familia de ventas_articulos).
-- Devuelve un solo JSON {sku: "01"} para no chocar con el corte de 1000 filas.
create or replace function public.mermas_familias()
returns jsonb
language sql stable
as $$
  select coalesce(jsonb_object_agg(sku, f1), '{}'::jsonb)
  from (select distinct on (sku) sku, left(familia, 2) f1
        from public.ventas_articulos
        where familia is not null and familia <> ''
        order by sku, fecha desc) t;
$$;
grant execute on function public.mermas_familias() to anon, authenticated;
