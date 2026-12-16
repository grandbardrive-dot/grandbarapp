-- Aplicado en la base del Manual el 16/12/2026 (migración convivencia_lista_skus).
-- La lista de artículos de Campari (club_campari_marcas) queda IGUAL a la que pasó el usuario
-- ("para jose.xlsx": exportación de CUBO de las familias Campari, 01/01 a 03/12/2026, 95 códigos).
-- Pedido: "tal cual están en la lista que pasé". La misma lista la usan la Convivencia
-- (cobertura_5t) y la Cobertura (club_campari_avance).
--
-- La lista no trae la marca de cada artículo; se asignó así:
--  · Cinzano, Soda Nihuil + Vermut y lo de Bulldog → Others.
--  · Kits, jarras, copas, vasos y exhibidores → la marca que muestran (Camperol → Campari;
--    exhibidores y gigantografía de Skyy → Skyy Inf, sabores).
--  · Bebidas de promo → la marca con la que se compran en la misma factura del día (ventas 2026):
--    Sprite p/ Skyy → Skyy Inf (121 de 127), San Telmo → Aperol (111 de 112),
--    Schweppes → Cynar (63 de 70), Callia → Aperol.
-- Efecto al 16/12 (trimestre): Convivencia +1 cliente con 4+ (AS DE OROS, por Copas Campari);
-- Cobertura 844 → 846 clientes con compra.

-- Salen (24): no están en la lista. Para volver atrás, reinsertar con su marca:
--  Others: 02040144 02040706 02040812 · Campari: 02041216 02041236 02041246 02041247 02041250
--  09050109 09050115 10010121 · Cynar: 02041229 10010124 · Aperol: 09050108 09050116 09050123
--  09050175 10010120 · Skyy Inf: 02040527 02040537 02041234 02041261 10010122 ·
--  Skyy Inf con linea 'Skyy Vodka': 02510101
delete from public.club_campari_marcas where sku in (
  '02040144','02040527','02040537','02040706','02040812','02041216','02041229','02041234',
  '02041236','02041246','02041247','02041250','02041261','02510101','09050108','09050109',
  '09050115','09050116','09050123','09050175','10010120','10010121','10010122','10010124');

-- Entran (23):
insert into public.club_campari_marcas (sku, marca, linea) values
  ('02040409','Others',null),   -- Bulldog Jigger
  ('02040411','Others',null),   -- Bulldog Bolso
  ('02040610','Others',null),   -- Cinzano Rosso x 450ml
  ('02040617','Others',null),   -- Cinzano Bianco x 450ml
  ('02040668','Others',null),   -- Promo Cinzano Segundo x 750ml
  ('02040678','Others',null),   -- Promo Cinzano Bianco x 450ml
  ('02041259','Others',null),   -- Promo Soda Nihuil x 1750ml + Vermut
  ('02040657','Aperol',null),   -- Kit Aperol Verano
  ('02040680','Aperol',null),   -- Kit Aperol Dia del Amigo
  ('02041254','Aperol',null),   -- Promo San Telmo Extra Brut OFF
  ('02041272','Aperol',null),   -- Promo Callia Extra Brut OFF
  ('02040671','Campari',null),  -- Kit Campari Verano
  ('02040675','Campari',null),  -- Jarras Campari
  ('02040676','Campari',null),  -- Copas Campari Caja x 6
  ('02041101','Campari',null),  -- Vaso Campari Polipapel
  ('02041104','Campari',null),  -- Exhibidor Campari Multimarca
  ('02041274','Campari',null),  -- Exhibidor Camperol
  ('02041256','Cynar',null),    -- Promo Schweppes Pomelo / Tonica x 1.5lt OFF
  ('02041248','Skyy Inf',null), -- Promo Sprite x 1.5lt p/ Vodka Skyy
  ('02041273','Skyy Inf',null), -- Exhibidor Skyy
  ('02041105','Skyy Inf',null), -- Exhibidor Skyy MDF
  ('02041106','Skyy Inf',null), -- Exhibidor Skyy Jungle MDF
  ('02041107','Skyy Inf',null)  -- Gigantografia Skyy Jungle
on conflict (sku, marca) do nothing;

-- 16/12/2026, después (migración convivencia_vuelven_combos_vtk): "volvé a sumar los combos VTK".
-- No están en la lista "para jose" pero Campari los cuenta en su archivo. La lista queda en 99.
-- (El Promo Cinzano Rosso VTK 10010123 nunca estuvo y sigue afuera.)
insert into public.club_campari_marcas (sku, marca, linea) values
  ('10010120','Aperol',null),   -- Promo Aperol VTK x 750ml
  ('10010121','Campari',null),  -- Promo Campari VTK x 750ml
  ('10010122','Skyy Inf',null), -- Promo Vodka Skyy Raspberry VTK x 700 ml (sabores)
  ('10010124','Cynar',null)     -- Promo Cynar VTK x 750ml
on conflict (sku, marca) do nothing;

-- 16/12/2026, último (migración convivencia_solo_lista_sin_vtk): el usuario decidió "solo la
-- lista, sin los VTK". Se sacan otra vez los 4 combos VTK; la lista queda en los 95 de "para jose".
delete from public.club_campari_marcas where sku in ('10010120','10010121','10010122','10010124');
