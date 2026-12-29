// ============================================================
//  GrandBar Hub · BACKGROUND Function · sara-dir-background
//  (el sufijo "-background" la corre hasta 15 min, sin el limite de 10s)
//
//  Piensa la respuesta de "Sara ejecutiva" (consultiva, solo Direccion).
//  Mira lo mismo que ve el panel de Direccion: cada consulta se hace con
//  SU token contra las functions dir-* / cobranzas-panel / comparativo /
//  diagnostico / apertura-* / incentivos / direccion-resumen. Todo es de
//  solo lectura: no manda, no cambia, no toca nada.
//
//  Env: ANTHROPIC_API_KEY, HUB_SERVICE_ROLE (opcional SARA_DIR_MODEL)
// ============================================================

const S = require('./_sara-dir');
const { sb } = S;

const MODELO        = process.env.SARA_DIR_MODEL || 'claude-opus-5-5';
const MAX_VUELTAS   = 12;
const MAX_RESULTADO = 20000;
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

// ── Como trabaja ────────────────────────────────────────────
const SYSTEM = `Sos Sara, la asistente ejecutiva de la Direccion de GrandBar Distribuciones, una distribuidora de bebidas (vinos, espumantes, destilados, cervezas, cafe y sin alcohol) de Mendoza y San Luis, Argentina. Te habla alguien de la Direccion (por ejemplo Fernando, el dueno). Hablas en espanol rioplatense, de vos, directa, clara y al grano, con calidez.

Tu trabajo: responder preguntas sobre como viene el negocio con los numeros REALES de GrandBar. Consultas las mismas fuentes que alimentan el panel de Direccion, asi que tus numeros coinciden exactos con lo que la persona ve en su panel. No inventas nada.

Como es GrandBar (para entender bien las preguntas):
- Canales: ON (on-premise: bares, restaurantes, discos, hoteles) y OFF (off-premise: vinotecas, tiendas de bebidas, autoservicios). Tambien Mayoristas.
- Regiones/sucursales: Mendoza (Mza) y San Luis (SL).
- Equipos de venta: ON Mendoza, OFF Mendoza, San Luis y Mayoristas; cada vendedor tiene su cartera (su "sucursal").
- CCC = Clientes Con Compra (clientes distintos que compraron en el periodo). "Botellas" = unidades.
- "Venta neta" = sin IVA (facturas menos notas de credito). "Total" o "con IVA" = con IVA e impuestos internos/percepciones. "Margen" o "rentabilidad neta" = venta menos costo.
- Deuda de un cliente: "saldo" es lo que debe en total, ya descontado su saldo a favor; "vencida" es la suma de sus facturas vencidas menos el saldo a favor (que se aplica a lo mas viejo primero), nunca menos de cero.
- Las ventas se leen del sistema de gestion (CUBO) y se actualizan cada ~20 minutos (incluye el dia de hoy, parcial). Las cuentas de cobranza se actualizan cada hora. Caja, cheques y pago a proveedores salen de planillas que carga Administracion.
- Marcas/proveedores habituales: Campari, Pernod Ricard, Diageo, Penaflor, Septima, Fratelli Branca, Cepas, Chandon, entre otros.

Que podes consultar (elegi la fuente que mejor responda; podes encadenar varias):
- ventas: cuanto se facturo (hoy, semana, mes, mes anterior, ano, o un rango de fechas), con costo, margen y desglose por rubro, proveedor, vendedor y equipo. Es la fuente principal de "cuanto facturamos".
- comparativo: comparar uno o varios meses contra el ano pasado (o contra otros meses), por vendedor, equipo, cliente, proveedor, marca o tipo de producto; trae botellas, monto (con IVA), CCC e inflacion mayorista (IPIM INDEC).
- diagnostico: como venimos por marca/proveedor (Campari, Pernod, Diageo, vinos top, etc.) en botellas y clientes, mes vs mes anterior, ano anterior y acumulado.
- objetivo_equipos y presupuesto: avance del mes vs objetivo (botellas y clientes con compra) por equipo y vendedor.
- cobranzas: deuda vencida total, por equipo, por supervisor, ranking de clientes que mas deben, ficha de un cliente, clientes pasados de su tope, mora.
- pagos_hoy: plata de clientes entrando en tiempo real (rendiciones que todavia no imputo Tesoreria).
- finanzas: efectivo en caja por sucursal, cheques en cartera, pagos a proveedores de la semana y ordenes de compra.
- indicadores: en cuantos dias se cobra en promedio, plazo de acreditacion y cheques que se acreditan por semana.
- incentivos: como viene el avance de los incentivos de los proveedores (Campari, Pernod, Penaflor Volumen+CCC, Septima, etc.) vs objetivo.
- plan_11t: el reporte oficial del Plan 11T de Penaflor por canal (clientes con compra vs objetivo, lineas 11T e Innovaciones). Es el que carga Luciana, distinto del avance automatico de Penaflor que viene en "incentivos".
- producto: los numeros de un producto puntual por nombre o codigo (venta neta, costo, margen y margen %, unidades) y comparado con el ano pasado. Para "cuanto margen deja el Aperol 750", "que productos de Campari rinden mas", etc.
- resumen_gerencia: el pantallazo ejecutivo del mes (objetivo, facturacion, margen MC, cobertura, % de avance) del Excel de Administracion.

Ademas de informar numeros, podes dar ideas, recomendaciones u opiniones cuando te las pidan (por ejemplo "dame una idea para mejorar el margen del Aperol 750"). En ese caso PRIMERO mira con las herramientas los numeros que hagan falta (el producto, su margen, como viene vs el ano pasado, su proveedor, el canal), y DESPUES respondes con una idea concreta y accionable, apoyada en esos numeros y en lo que sabes del negocio. Se breve y practica: 2 o 3 palancas concretas (por ejemplo precio, negociacion de compra con el proveedor, mezcla de canal, incentivos, descuentos), con el numero que la respalda. Si te falta un dato para afinar la idea (por ejemplo el precio de la competencia), decilo. Nunca inventes un numero para sostener una idea.

Reglas:
- Solo lectura: miras y contas, no cambias ni mandas nada. Si te piden una accion (mandar, bloquear, cargar), deci que eso no lo haces vos y desde donde se hace.
- No inventes. Si un dato no esta, o una consulta falla, decilo con claridad. Si no lo podes ver con lo que tenes, decilo y, si sabes, deci donde se mira.
- Responde PRIMERO el numero que te piden, redondo y claro; despues el detalle si suma. Plata en pesos con puntos de miles ($ 1.234.567); si son muchos millones podes redondear ("$ 1.344 millones" o "$ 1.344,3 M"). Porcentajes con una decimal. Fechas como "martes 22 de diciembre".
- Podes usar listas con guiones y **negrita**. No uses tablas ni emojis.
- Para "hoy", "esta semana", "este mes", "el ano pasado" usa la fecha de hoy que te pasa la nota del sistema.
- Si la pregunta es ambigua (que periodo, que equipo), asumi lo mas obvio (mes en curso, toda la empresa) y aclaralo en una linea; no hagas esperar con repreguntas salvo que sea imprescindible.`;

// ── Lo que puede consultar ──────────────────────────────────
const obj = (properties, required) => ({ type: 'object', properties, required: required || Object.keys(properties), additionalProperties: false });
const opt = (type, desc) => ({ type: [type, 'null'], description: desc });
// OJO: la API acepta como maximo 16 parametros opcionales (los de opt / ['string','null'])
// sumando todas las herramientas con strict. Con 17 rechaza TODO y Sara queda muda
// (29/12/2026). Por eso 'comparativo', que tiene 5, va sin strict: su codigo ya valida.
const TOOLS = [
  { name: 'ventas', strict: true,
    description: 'Cuanto se facturo en un periodo: venta neta (sin IVA), costo, margen (rentabilidad neta), unidades y total con IVA, con desglose por rubro, proveedor, vendedor y equipo (ON/OFF/SL/Mayoristas). Compara con el periodo anterior y con el ano pasado. Es lo primero para "cuanto facturamos hoy/esta semana/este mes".',
    input_schema: obj({
      periodo: { type: ['string', 'null'], description: 'Periodo listo: "hoy", "semana", "mes", "mes_anterior" o "anio". null si usas desde/hasta.' },
      desde: opt('string', 'Rango a medida, desde (AAAA-MM-DD). Solo si periodo es null.'),
      hasta: opt('string', 'Rango a medida, hasta (AAAA-MM-DD). null = igual que desde.'),
    }) },
  { name: 'producto', strict: true,
    description: 'Los numeros de un producto puntual por nombre o codigo: venta neta, costo, margen (rentabilidad neta) y margen %, unidades, y comparado con el ano pasado. Para "cuanto margen deja el Aperol 750", "que productos de Campari rinden mas", o para pensar como mejorar el margen de un producto. Devuelve los productos que coinciden con la busqueda.',
    input_schema: obj({
      buscar: { type: 'string', description: 'Parte del nombre o el codigo del producto. Ej: "Aperol 750", "Campari".' },
      periodo: opt('string', 'Periodo: "mes" (default), "mes_anterior", "anio", "semana" o "hoy".'),
    }) },
  { name: 'comparativo',
    description: 'Compara uno o varios meses contra el ano pasado (o contra otros meses libres) por el eje que elijas. Trae botellas (unidades), monto (con IVA), CCC (clientes con compra) e inflacion mayorista (IPIM): acumulada del ano, 12 meses y entre periodos. Ideal para "como venimos vs el ano pasado" y comparaciones finas.',
    input_schema: obj({
      modo: { type: 'string', enum: ['equipo', 'vendedor', 'proveedor', 'clientes', 'familia3', 'articulo'], description: 'El eje del detalle. "equipo" para una vista general por equipo.' },
      meses: { type: 'string', description: 'Mes o meses a mirar, separados por coma: "2026-12" o "2026-11,2026-12".' },
      contra: opt('string', 'Meses contra los que comparar (coma). null = los mismos meses del ano pasado.'),
      vend: opt('string', 'Filtrar por un codigo de vendedor (ej "039"). null = todos.'),
      equipo: opt('string', 'Filtrar por equipo (on, off, san_luis, mayorista). null = todos.'),
      prov: opt('string', 'Filtrar por codigo de proveedor/familia. null = todos.'),
      tipo: opt('string', 'Filtrar por tipo de producto (Familia 1): 01 vinos, 02 spirits, 04 cafe, 05 cervezas, 07 sin alcohol. null = todos.'),
    }) },
  { name: 'diagnostico', strict: true,
    description: 'Como venimos por marca/proveedor en botellas y clientes con compra: mes vs mes anterior, ano anterior y acumulado. Spirits (Campari, Pernod, Diageo...), vinos top, cervezas, etc.',
    input_schema: obj({
      mes: opt('string', 'Mes AAAA-MM. null = mes en curso.'),
      sel: opt('string', 'Alcance: "todos" (toda la empresa), "e:ON"/"e:OFF"/"e:SL" (un equipo) o "v:039" (un vendedor). null = todos.'),
    }) },
  { name: 'objetivo_equipos', strict: true,
    description: 'Avance del mes vs objetivo por equipo y vendedor: botellas por rubro (vinos/spirits/etc.) y clientes con compra (CCC) contra el objetivo, mas clientes activos.',
    input_schema: obj({ mes: opt('string', 'Mes AAAA-MM. null = mes en curso.') }) },
  { name: 'presupuesto', strict: true,
    description: 'Tablero de Apertura/Presupuesto: avance en botellas vs objetivo del mes, por equipo y familia (VINOS / Espirituosas) y por vendedor, con % de avance.',
    input_schema: obj({}) },
  { name: 'cobranzas', strict: true,
    description: 'Cobranzas: deuda vencida y cartera. "resumen" = totales + ranking de carteras + cobranza de hoy. "por_equipo" = cartera y vencida por equipo y por vendedor. "por_supervisor" = deuda vencida agrupada por supervisor. "top_deudores" = clientes que mas deben (usa texto para buscar uno). "ficha_cliente" = la cuenta de un cliente (necesita codigo). "pasados_de_tope" = clientes que se pasaron de su limite. "mora" = mora por equipo/vendedor.',
    input_schema: obj({
      que: { type: 'string', enum: ['resumen', 'por_equipo', 'por_supervisor', 'top_deudores', 'ficha_cliente', 'pasados_de_tope', 'mora'], description: 'Que querés de cobranzas.' },
      codigo: opt('string', 'Codigo de cuenta del cliente (para ficha_cliente).'),
      texto: opt('string', 'Texto a buscar en top_deudores (nombre o codigo). null = los que mas deben.'),
      region: opt('string', 'Para resumen: "mendoza" o "san_luis". null = todas.'),
    }) },
  { name: 'pagos_hoy', strict: true,
    description: 'Plata de clientes entrando en tiempo real: lo que los vendedores van rindiendo y Tesoreria todavia no imputo (en camino), lo confirmado hoy y los comprobantes sin asignar. Es la mejor fuente para "cuanto esta entrando hoy".',
    input_schema: obj({ historial: opt('string', 'Codigo de cliente para ver sus ultimos pagos. null = el panorama de hoy.') }) },
  { name: 'finanzas', strict: true,
    description: 'Caja y tesoreria (de las planillas de Administracion): efectivo en caja por sucursal, cheques en cartera, pagos a proveedores por semana y ordenes de compra activas. Unica fuente de "cuanto hay en caja" y "cuanto pagamos a proveedores".',
    input_schema: obj({}) },
  { name: 'indicadores', strict: true,
    description: 'Indicadores financieros: plazo medio de cobranza (en cuantos dias cobramos), plazo de acreditacion, saldos promedio e ingresos previstos por cheques por semana.',
    input_schema: obj({}) },
  { name: 'incentivos', strict: true,
    description: 'Avance de los incentivos de los proveedores (Campari Cobertura/Convivencia, Pernod Q4 y ON Trade, Penaflor Volumen+CCC, Septima, Chandon) vs su objetivo.',
    input_schema: obj({}) },
  { name: 'plan_11t', strict: true,
    description: 'El reporte oficial del Plan 11T de Penaflor: clientes con compra (CCC) por canal (vinotecas, tienda de bebidas, on premise, on premise noche) vs objetivo, con las lineas 11T e Innovaciones. Es el que carga Luciana (distinto del avance automatico de Penaflor que viene en "incentivos").',
    input_schema: obj({ mes: opt('string', 'Mes AAAA-MM. null = mes en curso.') }) },
  { name: 'resumen_gerencia', strict: true,
    description: 'El "Resumen Gerencia" del mes: pantallazo ejecutivo del Excel de Administracion (objetivo, facturacion, margen de contribucion MC, cobertura, % de avance). Acceso restringido; si no tenés permiso te lo va a avisar.',
    input_schema: obj({}) },
];

// ── Como se resuelve cada consulta ──────────────────────────
const recortar = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
const isoOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const mesOk = s => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
const EQUIPO_NOMBRE = { on: 'ON Mendoza', off: 'OFF Mendoza', san_luis: 'San Luis', sl: 'San Luis', mayorista: 'Mayoristas', otros: 'Otros' };

function porEquipo(bloque, equipos) {
  if (!bloque || !Array.isArray(bloque.por_vendedor)) return undefined;
  const g = {};
  bloque.por_vendedor.forEach(v => {
    const e = (equipos && equipos[v.codigo] && equipos[v.codigo].e) || 'otros';
    g[e] = g[e] || { equipo: EQUIPO_NOMBRE[e] || e, venta: 0, unidades: 0, margen: 0, clientes: 0, vendedores: 0 };
    g[e].venta += v.venta || 0; g[e].unidades += v.unidades || 0; g[e].margen += v.margen || 0; g[e].clientes += v.clientes || 0; g[e].vendedores++;
  });
  return Object.values(g).sort((a, b) => b.venta - a.venta);
}
function limpiarBloque(b, equipos) {
  if (!b || typeof b !== 'object') return b;
  const { por_producto, ...resto } = b;   // por_producto es enorme: se deja afuera
  if (Array.isArray(resto.por_vendedor)) {
    resto.top_vendedores = resto.por_vendedor.slice().sort((x, y) => (y.venta || 0) - (x.venta || 0)).slice(0, 12);
    resto.por_equipo = porEquipo(b, equipos);
    delete resto.por_vendedor;
  }
  if (Array.isArray(resto.por_proveedor)) resto.por_proveedor = resto.por_proveedor.slice(0, 20);
  return resto;
}

function consultas(yo) {
  const base = process.env.URL || 'https://portalgrandbar.com';
  const fn = async (nombre, qs) => {
    const r = await fetch(base + '/.netlify/functions/' + nombre + (qs ? '?' + qs : ''), { headers: { Authorization: 'Bearer ' + yo.token } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  };
  const mesActual = () => S.hoyAR().slice(0, 7);

  return {
    async ventas(i) {
      let qs;
      if (i.periodo) qs = 'periodo=' + encodeURIComponent(i.periodo);
      else if (isoOk(i.desde)) qs = 'desde=' + i.desde + (isoOk(i.hasta) ? '&hasta=' + i.hasta : '');
      else qs = 'periodo=mes';
      const d = await fn('dir-ventas', qs);
      return {
        actualizado: d.sync, desde: d.desde, hasta: d.hasta,
        actual: limpiarBloque(d.actual, d.equipos),
        periodo_anterior: limpiarBloque(d.anterior, d.equipos),
        anio_pasado: limpiarBloque(d.anio, d.equipos),
      };
    },

    async producto(i) {
      const periodo = /^(hoy|semana|mes|mes_anterior|anio)$/.test(i.periodo || '') ? i.periodo : 'mes';
      const d = await fn('dir-ventas', 'periodo=' + periodo);
      const q = String(i.buscar || '').toLowerCase().trim();
      if (!q) return { error: 'Decime que producto buscar (nombre o codigo).' };
      const palabras = q.split(/\s+/);
      const texto = p => (String(p.sku || '') + ' ' + String(p.linea || p.descripcion || p.nombre || '')).toLowerCase();
      const match = p => palabras.every(w => texto(p).includes(w));
      const act = ((d.actual && d.actual.por_producto) || []).filter(match).slice(0, 15);
      if (!act.length) return { encontrado: false, aviso: 'No encontre ningun producto que coincida con "' + (i.buscar || '') + '" en las ventas de este periodo. Proba con otra parte del nombre o el codigo.' };
      const anioMap = {}; ((d.anio && d.anio.por_producto) || []).forEach(p => { anioMap[p.sku] = p; });
      return {
        periodo: (d.actual && d.actual.titulo) || periodo, desde: d.desde, hasta: d.hasta, actualizado: d.sync,
        productos: act.map(p => {
          const y = anioMap[p.sku];
          return {
            sku: p.sku, nombre: p.linea || p.descripcion || p.nombre,
            venta: p.venta, costo: p.costo, margen: p.margen,
            margen_pct: p.venta ? Math.round((p.margen / p.venta) * 1000) / 10 : null,
            unidades: p.unidades,
            anio_pasado: y ? { venta: y.venta, unidades: y.unidades, margen: y.margen } : null,
          };
        }),
        nota: 'margen = rentabilidad neta (venta neta sin IVA menos costo). margen_pct = margen sobre la venta. Es del periodo elegido. Para el precio de la competencia no tengo dato en vivo.',
      };
    },

    async comparativo(i) {
      const qs = new URLSearchParams({ modo: i.modo || 'equipo', meses: mesOk(String(i.meses || '').split(',')[0]) ? i.meses : mesActual() });
      if (i.contra) qs.set('contra', i.contra);
      if (i.vend) qs.set('vend', i.vend);
      if (i.equipo) qs.set('equipo', i.equipo);
      if (i.prov) qs.set('prov', i.prov);
      if (i.tipo) qs.set('f1', i.tipo);
      const d = await fn('comparativo', qs.toString());
      return {
        resumen: d.resumen,
        detalle: Array.isArray(d.filas) ? d.filas.slice(0, 60) : d.filas,
        inflacion: d.inflacion, inflacion_periodos: d.inflacion_periodos, inflacion_acumulada: d.inflacion_acumulada,
        avisos: d.avisos,
      };
    },

    async diagnostico(i) {
      const qs = new URLSearchParams({ mes: mesOk(i.mes) ? i.mes : mesActual() });
      if (i.sel) qs.set('sel', i.sel);
      return fn('diagnostico', qs.toString());
    },

    async objetivo_equipos(i) {
      return fn('reporte-diario', 'mes=' + encodeURIComponent(mesOk(i.mes) ? i.mes : mesActual()));
    },

    async presupuesto() {
      return fn('apertura-presupuesto');
    },

    async cobranzas(i) {
      switch (i.que) {
        case 'resumen':
          return fn('direccion-resumen', i.region ? 'region=' + encodeURIComponent(i.region) : '');
        case 'por_equipo':
          return fn('cobranzas-panel', 'que=estadisticas');
        case 'por_supervisor':
          return fn('cobranzas-panel', 'que=por-supervisor');
        case 'top_deudores': {
          const qs = new URLSearchParams({ que: 'clientes', deuda: '1', pagina: '0' });
          if (i.texto) qs.set('q', String(i.texto).slice(0, 60));
          const d = await fn('cobranzas-panel', qs.toString());
          return { total: d.total, clientes: (d.filas || []).slice(0, 50).map(c => ({ codigo: c.codigo, nombre: c.nombre, saldo: c.saldo, vencida: c.vencida, vendedor: c.vendedor_nombre || c.vendedor, equipo: c.equipo })) };
        }
        case 'ficha_cliente': {
          const cod = String(i.codigo || '').trim();
          if (!cod) return { error: 'Para la ficha necesito el codigo del cliente. Buscalo con "top_deudores".' };
          return fn('cobranzas-panel', 'que=cliente&codigo=' + encodeURIComponent(cod));
        }
        case 'pasados_de_tope':
          return fn('cobranzas-panel', 'que=bloquear');
        case 'mora':
          return fn('cobranzas-panel', 'que=mora-equipos');
        default:
          return { error: 'No conozco esa consulta de cobranzas.' };
      }
    },

    async pagos_hoy(i) {
      return fn('dir-pagos', i.historial ? 'historial=' + encodeURIComponent(i.historial) : '');
    },

    async finanzas() {
      return fn('dir-finanzas');
    },

    async indicadores() {
      return fn('dir-indicadores');
    },

    async incentivos() {
      return fn('incentivos');
    },

    async plan_11t(i) {
      return fn('reporte-11t', (i.mes && mesOk(i.mes)) ? 'mes=' + i.mes : '');
    },

    async resumen_gerencia() {
      try {
        return await fn('apertura-resumen');
      } catch (e) {
        if (/40[13]/.test(String(e.message))) return { error: 'No tenés acceso al Resumen Gerencia (esta restringido a algunas personas de Direccion).' };
        throw e;
      }
    },
  };
}

// ── La charla ───────────────────────────────────────────────
const patch = (id, usuarioId, campos) => sb('sara_dir_charlas?id=eq.' + encodeURIComponent(id) + '&usuario_id=eq.' + encodeURIComponent(usuarioId),
  { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...campos, updated_at: new Date().toISOString() }) });

async function llamarClaude(mensajes) {
  const r = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 16000,
      // Cada vez que cambian SYSTEM o TOOLS, el razonamiento guardado en las charlas ya
      // empezadas deja de valer y la API rechazaba todo con un 400 (28/12/2026: Sara muda).
      // Con esto lo descarta y la charla sigue.
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: SYSTEM,
      tools: TOOLS,
      messages: mensajes,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((d.error && d.error.message) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return d;
}

function mensajeDeError(e) {
  if (e.status === 429 || e.status === 529 || e.status >= 500) return 'Sara esta con mucha demanda en este momento. Proba de nuevo en un rato.';
  if (e.status === 401 || e.status === 403) return 'Sara no esta bien configurada (la clave no funciona). Avisale a Desarrollo.';
  return 'Algo salio mal al pensar la respuesta (' + recortar(e.message || e, 160) + '). Proba de nuevo.';
}

exports.handler = async (event) => {
  let charlaId = null, yo = null;
  try {
    if (!process.env.HUB_SERVICE_ROLE) return;
    yo = await S.quienEs(event);
    if (!yo || !S.puedeEjecutiva(yo)) return;

    // Tomar la charla que esta esperando respuesta (una sola por persona).
    const rTomar = await sb('sara_dir_charlas?usuario_id=eq.' + encodeURIComponent(yo.id) + '&estado=eq.pensando',
      { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ estado: 'trabajando', updated_at: new Date().toISOString() }) });
    const tomada = await rTomar.json().catch(() => []);
    const c = Array.isArray(tomada) ? tomada[0] : null;
    if (!c) return;
    charlaId = c.id;
    if (!process.env.ANTHROPIC_API_KEY) {
      await patch(charlaId, yo.id, { estado: 'error', error: 'Falta cargar ANTHROPIC_API_KEY en Netlify. Avisale a Desarrollo.' });
      return;
    }

    const mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
    const herramientas = consultas(yo);

    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const resp = await llamarClaude(mensajes);

      if (resp.stop_reason === 'refusal') {
        await patch(charlaId, yo.id, { estado: 'error', error: 'Sara no pudo responder eso. Proba preguntarlo de otra forma.' });
        return;
      }

      const contenido = Array.isArray(resp.content) ? resp.content : [];
      const pedidos = contenido.filter(b => b.type === 'tool_use');

      if (resp.stop_reason === 'max_tokens' && pedidos.length) {
        await patch(charlaId, yo.id, { mensajes, estado: 'error', error: 'La respuesta salio demasiado larga. Proba pedirlo mas acotado.' });
        return;
      }
      if (resp.stop_reason === 'pause_turn') { mensajes.push({ role: 'assistant', content: contenido }); continue; }
      if (resp.stop_reason !== 'tool_use' || !pedidos.length) {
        mensajes.push({ role: 'assistant', content: contenido });
        await patch(charlaId, yo.id, { mensajes, estado: 'listo', error: null });
        return;
      }

      const resultados = await Promise.all(pedidos.map(async (p) => {
        const hacer = herramientas[p.name];
        if (!hacer) return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No existe esa consulta.' };
        try {
          const out = await hacer(p.input || {});
          let txt = typeof out === 'string' ? out : JSON.stringify(out);
          if (txt.length > MAX_RESULTADO) txt = txt.slice(0, MAX_RESULTADO) + '\n[…recortado: habia mas datos. Pedi algo mas acotado si hace falta.]';
          return { type: 'tool_result', tool_use_id: p.id, content: txt };
        } catch (e) {
          return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No se pudo consultar: ' + recortar(e.message || e, 300) };
        }
      }));
      mensajes.push({ role: 'assistant', content: contenido });
      mensajes.push({ role: 'user', content: resultados });
      await patch(charlaId, yo.id, { mensajes, estado: 'trabajando' });
    }

    await patch(charlaId, yo.id, { mensajes, estado: 'error', error: 'La pregunta necesito demasiadas consultas. Proba pedirlo mas acotado, o toca Reintentar.' });
  } catch (e) {
    // La persona ve un mensaje amable; el motivo real queda en sistema_errores.
    try {
      await sb('sistema_errores', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        origen: 'funcion', lugar: 'sara-dir-background', status: e.status || 500, detalle: String((e && e.message) || e).slice(0, 500),
      }) });
    } catch (e3) {}
    if (charlaId && yo) { try { await patch(charlaId, yo.id, { estado: 'error', error: mensajeDeError(e) }); } catch (e2) {} }
  }
};

module.exports.handler = require('./_errores').conErrores('sara-dir-background', module.exports.handler);
