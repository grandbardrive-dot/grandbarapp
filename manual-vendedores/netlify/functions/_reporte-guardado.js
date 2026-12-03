// ============================================================
//  Historial del Reporte diario (01/12/2026).
//  Pedido del usuario: "un historial del reporte diario... seleccionar hasta dos meses atrás"
//  01/12/2026: el usuario sumó septiembre ("también tenemos esa info"): mes en curso + 3 anteriores.
//  (supervisores y Fernando; los vendedores quedan para después).
//  Las ventas de cualquier mes salen de CUBO, pero dos cosas no quedan guardadas en ningún lado:
//   · los objetivos: "Presupuesto Ventas" y "Objetivo CCC" son planillas de Drive que
//     Administración pisa cada mes (no dicen de qué mes son);
//   · los clientes activos: cuentas_cubo es una foto del momento.
//  Por eso se guardan por mes en la tabla reporte_diario_guardado del Portal (solo con la clave
//  de servicio). Se escriben al abrir el reporte del mes en curso y todas las noches
//  (reporte-diario-guardar, 23:50). Lo último que se guardó dentro del mes es su cierre.
//  Ojo: si Administración sube la planilla del mes siguiente antes de que termine el mes,
//  el mes que termina queda con esos objetivos nuevos.
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const { traerTodo } = require('./_paginar.js');
const { filtroVigentes } = require('./_cuentas-vigentes');
const { cod3 } = require('./_objetivos-vendedores');

const MESES_ATRAS = 3;   // se ve el mes en curso y los tres anteriores (01/12/2026: el usuario sumó septiembre)

// Hoy en Argentina, 'AAAA-MM-DD'.
const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

// ['2026-12', '2026-11', '2026-10'] a partir de 'AAAA-MM'.
function mesesDisponibles(mesActual) {
  const [a, m] = mesActual.split('-').map(Number);
  const out = [];
  for (let i = 0; i <= MESES_ATRAS; i++) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

// Último día del mes 'AAAA-MM' → 'AAAA-MM-DD'.
function ultimoDia(mes) {
  const [a, m] = mes.split('-').map(Number);
  return mes + '-' + String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0');
}

// Clientes activos (cuentas_cubo vigentes) por vendedor: { '027': 91, ... }.
async function contarActivos(cob) {
  const vig = await filtroVigentes(cob);
  const filas = await traerTodo(cob, 'cuentas_cubo?select=vendedor' + (vig ? '&' + vig : ''));
  const m = {};
  filas.forEach(f => { const c = cod3(f.vendedor); if (c) m[c] = (m[c] || 0) + 1; });
  return m;
}

// ---------- Lista de clientes activos de cada mes (02/12/2026) ----------
// Pedido del usuario: "de ahora en más, los clientes activos de los meses los vayas guardando
// vos ... que al final de cada mes tengamos un reporte que se guarde". Hasta noviembre los
// pasaba Sebastián en "Clientes activos.xlsx". Todas las noches reporte-diario-guardar guarda
// la lista del mes en curso en clientes_activos_mes (Portal, solo clave de servicio): un
// cliente por fila, con su vendedor y si compró. La última noche del mes queda como su cierre.

// Todas las filas de una consulta, o error si no vinieron todas (la base corta en 1000 y una
// página puede fallar en el medio: una lista a medias no se guarda ni se entrega).
async function traerCompleto(fetcher, q, que) {
  const cuenta = await fetcher(q + '&limit=1', { headers: { Prefer: 'count=exact' } });
  if (!cuenta || !cuenta.ok) throw new Error(que + ': la base respondió ' + (cuenta ? cuenta.status : 'nada'));
  const total = Number(String(cuenta.headers.get('content-range') || '').split('/')[1]);
  if (!total) return [];
  const filas = await traerTodo(fetcher, q);
  if (filas.length !== total) throw new Error(que + ' incompleta (' + filas.length + ' de ' + total + ')');
  return filas;
}

// Clientes activos (cuentas_cubo vigentes), uno por fila.
async function listarActivos(cob) {
  const vig = await filtroVigentes(cob);
  const q = 'cuentas_cubo?select=codigo,nombre,razon_social,rubro,vendedor,equipo&order=codigo' + (vig ? '&' + vig : '');
  const filas = await traerCompleto(cob, q, 'lista de activos');
  if (!filas.length) throw new Error('lista de activos vacía');
  const porCodigo = new Map();
  filas.forEach(f => {
    const codigo = String(f.codigo || '').trim();
    if (!codigo || porCodigo.has(codigo)) return;
    const t = s => (s == null ? null : String(s).trim().replace(/\s+/g, ' ') || null);
    porCodigo.set(codigo, { codigo, nombre: t(f.nombre), razon_social: t(f.razon_social), tipo: t(f.rubro), vendedor: cod3(f.vendedor) || null, equipo: t(f.equipo) });
  });
  return [...porCodigo.values()];
}

// { '027': 94, ... } a partir de la lista.
function contarLista(lista) {
  const m = {};
  lista.forEach(c => { if (c.vendedor) m[c.vendedor] = (m[c.vendedor] || 0) + 1; });
  return m;
}

// Códigos de los clientes que compraron entre desde y hasta (con cualquier vendedor; una nota
// de crédito sola no cuenta, igual que "con compra" del reporte). RPC del Manual.
async function compraronEntre(desde, hasta) {
  const k = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
  const r = await fetch('https://fzaxwuuodseyyinveknn.supabase.co/rest/v1/rpc/clientes_con_compra', {
    method: 'POST',
    headers: { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_desde: desde, p_hasta: hasta }),
  });
  if (!r.ok) throw new Error('ventas ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('ventas: respuesta inesperada');
  return j;
}

// Guarda la lista del mes: pisa cada cliente y después saca los de noches anteriores que ya
// no están activos. compraron = códigos que compraron (null si no se pudo saber).
async function guardarLista(mes, lista, compraron) {
  const h = hubServicio();
  if (!h) return false;
  const t0 = new Date().toISOString();
  const compro = Array.isArray(compraron) ? new Set(compraron) : null;
  const filas = lista.map(c => Object.assign({ mes }, c, { compro: compro ? compro.has(c.codigo) : null, guardado_at: t0 }));
  for (let i = 0; i < filas.length; i += 1000) {
    const r = await fetch(HUB_URL + '/rest/v1/clientes_activos_mes?on_conflict=mes,codigo', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, h),
      body: JSON.stringify(filas.slice(i, i + 1000)),
    });
    if (!r.ok) throw new Error('No se pudo guardar la lista de activos (' + r.status + ' ' + (await r.text()).slice(0, 200) + ')');
  }
  const d = await fetch(HUB_URL + '/rest/v1/clientes_activos_mes?mes=eq.' + encodeURIComponent(mes) + '&guardado_at=lt.' + encodeURIComponent(t0), { method: 'DELETE', headers: h });
  if (!d.ok) throw new Error('No se pudieron sacar los que ya no están activos (' + d.status + ')');
  return true;
}

// La lista guardada de un mes (para bajarla desde el reporte), o [] si no hay.
async function leerLista(mes) {
  const h = hubServicio();
  if (!h) return [];
  const get = (p, o) => fetch(HUB_URL + '/rest/v1/' + p, { headers: Object.assign({}, h, (o && o.headers) || {}) });
  return traerCompleto(get, 'clientes_activos_mes?mes=eq.' + encodeURIComponent(mes) + '&select=codigo,nombre,razon_social,tipo,vendedor,equipo,compro,guardado_at&order=codigo', 'lista guardada');
}

function hubServicio() {
  const k = process.env.HUB_SERVICE_ROLE;
  return k ? { apikey: k, Authorization: 'Bearer ' + k } : null;
}

// Lo guardado de un mes, o null.
async function leerMes(mes) {
  const h = hubServicio();
  if (!h) return null;
  const r = await fetch(HUB_URL + '/rest/v1/reporte_diario_guardado?mes=eq.' + encodeURIComponent(mes) + '&select=*', { headers: h });
  if (!r.ok) throw new Error('historial ' + r.status);
  return ((await r.json()) || [])[0] || null;
}

// Guarda lo que se pudo leer (lo que viene en null no pisa lo anterior).
async function guardarMes(mes, { presupuesto, obj_ccc, activos }) {
  const h = hubServicio();
  if (!h) return false;
  const hoy = hoyAR();
  const fila = { mes, guardado_at: new Date().toISOString() };
  if (Array.isArray(presupuesto) && presupuesto.length) { fila.presupuesto = presupuesto; fila.objetivos_al = hoy; }
  if (obj_ccc && Object.keys(obj_ccc).length) { fila.obj_ccc = obj_ccc; fila.objetivos_al = hoy; }
  if (activos && Object.keys(activos).length) { fila.activos = activos; fila.activos_al = hoy; }
  const r = await fetch(HUB_URL + '/rest/v1/reporte_diario_guardado?on_conflict=mes', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, h),
    body: JSON.stringify(fila),
  });
  if (!r.ok) throw new Error('No se pudo guardar el historial (' + r.status + ')');
  return true;
}

module.exports = { MESES_ATRAS, hoyAR, mesesDisponibles, ultimoDia, contarActivos, leerMes, guardarMes, listarActivos, contarLista, compraronEntre, guardarLista, leerLista };
