-- Aplicado en la base del Manual el 10/12/2026.
-- Cobertura Campari (5T): el período pasa de 3 meses corridos al trimestre en curso (Q).
-- Ej.: en diciembre toma del 01/10 a hoy (octubre, noviembre y diciembre).
CREATE OR REPLACE FUNCTION public.cobertura_5t(codes text[] DEFAULT NULL::text[])
 RETURNS TABLE(cliente_codigo text, aperol date, campari date, cynar date, skyy date, others date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  select vc.cliente_codigo,
    max(vc.fecha) filter (where m.marca='Aperol')  as aperol,
    max(vc.fecha) filter (where m.marca='Campari') as campari,
    max(vc.fecha) filter (where m.marca='Cynar')   as cynar,
    max(vc.fecha) filter (where m.marca='Skyy Inf') as skyy,
    max(vc.fecha) filter (where m.marca='Others')  as others
  from ventas_cliente vc
  join club_campari_marcas m on m.sku = lpad(vc.sku, 8, '0')
  where vc.fecha >= date_trunc('quarter', current_date)::date
    and vc.unidades > 0
    and (codes is null or vc.cliente_codigo = any(codes))
  group by vc.cliente_codigo;
$function$;
