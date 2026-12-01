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

module.exports = { MESES_ATRAS, hoyAR, mesesDisponibles, ultimoDia, contarActivos, leerMes, guardarMes };
