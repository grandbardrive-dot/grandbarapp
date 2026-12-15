-- ============================================================
--  GrandBar Hub · Feedback del proveedor a la ejecución del vendedor (15/12/2026)
--  El proveedor, desde su panel, le deja feedback al vendedor sobre una evidencia
--  (ejecución aprobada de su marca). El vendedor lo ve en "Mis ejecuciones" y le
--  llega como notificación.
--  Se guarda en la propia fila de `ejecuciones` (una sola devolución por ejecución,
--  editable: si el proveedor vuelve a escribir, reemplaza la anterior).
--  Correr en el proyecto HUB (xqhyemccbwmzxqzkrtwa).
-- ============================================================

ALTER TABLE ejecuciones
  ADD COLUMN IF NOT EXISTS proveedor_feedback      text,
  ADD COLUMN IF NOT EXISTS proveedor_feedback_por  text,
  ADD COLUMN IF NOT EXISTS proveedor_feedback_at   timestamptz;

-- La escritura y la lectura pasan SIEMPRE por la función proveedor-ejecuciones
-- (service role), que valida que el proveedor sea el dueño de la marca. No hace
-- falta tocar RLS: la tabla ya se maneja solo por service role.
