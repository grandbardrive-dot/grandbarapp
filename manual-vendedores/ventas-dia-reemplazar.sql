-- ============================================================
--  ventas_dia_reemplazar (22/12/2026) · base del Manual
--  Reemplaza las ventas de UN día (ventas_articulos y ventas_cliente) en una sola operación.
--
--  Antes, sync-ventas borraba el día y después lo grababa de a 500 renglones, cada paso por
--  separado. El 22/12 a las 12:06 la base cortó el segundo paso (rol anon: 3 s por consulta, con
--  un Comparativo pesado corriendo a la vez) y el 21/12 quedó sin ventas por cliente para todos los
--  vendedores hasta la corrida siguiente. Ya había pasado el 01/12 y el 16/12.
--  Ahora, si algo falla, se deshace todo y queda lo que ya estaba.
--
--  statement_timeout: PostgREST toma el de la función, así que esta grabación tiene 30 s y no 3.
--  Corre con los permisos de quien la llama (security invoker): no abre nada nuevo.
-- ============================================================
create or replace function public.ventas_dia_reemplazar(p_fecha date, p_articulos jsonb, p_clientes jsonb)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
set statement_timeout to '30s'
as $function$
declare
  v_art int;
  v_cli int;
begin
  if p_fecha is null
     or jsonb_typeof(p_articulos) is distinct from 'array'
     or jsonb_typeof(p_clientes) is distinct from 'array' then
    raise exception 'ventas_dia_reemplazar: faltan la fecha o las listas' using errcode = '22023';
  end if;

  delete from ventas_articulos where fecha = p_fecha;
  insert into ventas_articulos (sku, fecha, descripcion, marca, familia, familia_nombre, codigo_barras,
                                unidades, importe, importe_iva, imp_interno, costo, costo_pleno, comprobantes, actualizado)
  select x.sku, x.fecha, x.descripcion, x.marca, x.familia, x.familia_nombre, x.codigo_barras,
         x.unidades, x.importe, x.importe_iva, x.imp_interno, x.costo, x.costo_pleno, x.comprobantes, coalesce(x.actualizado, now())
    from jsonb_to_recordset(p_articulos) as x(sku text, fecha date, descripcion text, marca text, familia text,
         familia_nombre text, codigo_barras text, unidades numeric, importe numeric, importe_iva numeric,
         imp_interno numeric, costo numeric, costo_pleno numeric, comprobantes int, actualizado timestamptz);
  get diagnostics v_art = row_count;

  delete from ventas_cliente where fecha = p_fecha;
  insert into ventas_cliente (cliente_codigo, sku, fecha, vendedor, vendedor_nombre, unidades, importe, costo, percep)
  select x.cliente_codigo, x.sku, x.fecha, x.vendedor, x.vendedor_nombre, x.unidades, x.importe, x.costo, x.percep
    from jsonb_to_recordset(p_clientes) as x(cliente_codigo text, sku text, fecha date, vendedor text,
         vendedor_nombre text, unidades numeric, importe numeric, costo numeric, percep numeric);
  get diagnostics v_cli = row_count;

  return jsonb_build_object('articulos', v_art, 'clientes', v_cli);
end;
$function$;

revoke all on function public.ventas_dia_reemplazar(date, jsonb, jsonb) from public, authenticated;
grant execute on function public.ventas_dia_reemplazar(date, jsonb, jsonb) to anon, service_role;
