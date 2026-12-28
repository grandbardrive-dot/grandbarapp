// ============================================================
//  GrandBar Hub · Netlify Function · campari-sinventa
//  Para la Cobertura de Campari: por cada vendedor, la lista de los clientes
//  de su cartera a los que NO les vendió NINGUNA de las 5 marcas Campari
//  (Aperol/Campari/Cynar/Skyy/Others) en el período. Es la lista para salir a cubrir.
//
//  Dos períodos: p3 = trimestre en curso (lo que trae el RPC cobertura_5t),
//  pm = este mes. Devuelve TODOS los vendedores; la pantalla de Incentivos filtra
//  a los que ve cada usuario (se engancha por código de vendedor).
//  GET (abierto). Env: HUB_SERVICE_ROLE, MANUAL_ANON_KEY.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

function hubHeaders() {
  const k = process.env.HUB_SERVICE_ROLE || HUB_ANON;
  return { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' };
}
const hub = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({}, hubHeaders(), o.headers || {}) }));
const man = (p, o = {}) => fetch(MAN_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({ apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY(), 'Content-Type': 'application/json' }, o.headers || {}) }));

async function todo(fn, path) {
  const out = []; const PAG = 1000;
  for (let off = 0; off < 300000; off += PAG) {
    const r = await fn(path + (path.includes('?') ? '&' : '?') + 'limit=' + PAG + '&offset=' + off);
    if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 180));
    const lote = await r.json();
    out.push(...lote);
    if (!Array.isArray(lote) || lote.length < PAG) break;
  }
  return out;
}

const MARCAS = ['aperol', 'campari', 'cynar', 'skyy', 'others'];
// OFF Mendoza a Campari SOLO le vende a VINOTECAS (mismo criterio que el objetivo de
// Convivencia en incentivos.js). Para esos vendedores la lista "sin Campari" se limita
// a vinotecas; el resto (ON Mza / San Luis) ve toda su cartera activa.
const OFF_MZA = new Set(['015', '027', '024', '047', '011']);

async function calcular() {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  const mesDesde = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-01';

  // 1) Cartera vigente: cliente -> vendedor (código) + nombre, solo clientes ACTIVOS.
  const [vends, clientes, est, usuarios, excl] = await Promise.all([
    todo(man, 'vendedores?select=id,codigo'),
    todo(man, 'clientes?select=codigo_cliente,nombre,vendedor_id,activo,tipo&order=codigo_cliente.asc'),
    todo(man, 'clientes_estado?select=codigo,activo'),
    (await hub('usuarios?rol=eq.ventas&select=codigo_vendedor,nombre')).json(),
    // Clientes que NO van en el objetivo de Convivencia (autoservicios/bajas mal cargados). Tabla editable en el HUB.
    (await hub('campari_convivencia_excluidos?activo=eq.true&select=codigo_cliente')).json(),
  ]);
  const excluidos = new Set((Array.isArray(excl) ? excl : []).map(r => String(r.codigo_cliente)));
  const codOf = {}; vends.forEach(v => { codOf[v.id] = String(v.codigo); });
  const estMap = {}; (Array.isArray(est) ? est : []).forEach(r => { estMap[String(r.codigo)] = r.activo; });
  const nombreDeCod = {}; (Array.isArray(usuarios) ? usuarios : []).forEach(u => { if (u.codigo_vendedor) nombreDeCod[String(u.codigo_vendedor)] = u.nombre; });

  const cliVend = new Map(); const cliNombre = new Map();
  clientes.forEach(c => {
    const vc = codOf[c.vendedor_id]; if (!vc) return;
    const k = String(c.codigo_cliente);
    const activo = (k in estMap) ? estMap[k] : (c.activo !== false);
    if (!activo || cliVend.has(k)) return;
    if (excluidos.has(k)) return; // autoservicios / bajas que no cuentan para Convivencia Campari
    // OFF Mza: solo vinotecas (es a quien le puede vender Campari).
    if (OFF_MZA.has(vc) && String(c.tipo || '').toLowerCase() !== 'vinoteca') return;
    cliVend.set(k, vc); cliNombre.set(k, c.nombre || ('Cliente ' + k));
  });

  // 2) Compradores de Campari (cualquiera de las 5 marcas), del RPC cobertura_5t (trimestre en curso).
  let rows = [];
  try { rows = await (await man('rpc/cobertura_5t', { method: 'POST', body: '{}' })).json(); } catch (e) { rows = null; }
  // Sin las compras, todos saldrían como "no compró".
  if (!Array.isArray(rows)) throw new Error('No se pudieron leer las compras de Campari.');
  const compro3m = new Set(); const comproMes = new Set();
  rows.forEach(r => {
    const k = String(r.cliente_codigo);
    let hay3 = false, hayMes = false;
    MARCAS.forEach(m => { const f = r[m]; if (f) { hay3 = true; if (String(f) >= mesDesde) hayMes = true; } });
    if (hay3) compro3m.add(k);
    if (hayMes) comproMes.add(k);
  });

  // 3) Por vendedor: los clientes de su cartera que NO compraron ninguna marca.
  const porVend = {}; // vcod -> { p3:[], pm:[] }
  const ensure = vc => (porVend[vc] = porVend[vc] || { codigo: vc, nombre: nombreDeCod[vc] || ('Vendedor ' + vc), p3: [], pm: [] });
  for (const [cli, vc] of cliVend) {
    const v = ensure(vc);
    const item = { codigo: cli, nombre: cliNombre.get(cli) || cli };
    if (!compro3m.has(cli)) v.p3.push(item);
    if (!comproMes.has(cli)) v.pm.push(item);
  }
  const ord = a => a.sort((x, y) => String(x.nombre).toLowerCase().localeCompare(String(y.nombre).toLowerCase()));
  const porVendedor = {};
  Object.values(porVend).forEach(v => { ord(v.p3); ord(v.pm); porVendedor[v.codigo] = v; });

  return { ok: true, mesDesde, porVendedor };
}

exports.handler = async () => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const data = await calcular();
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

try { module.exports.handler = require('./_errores').conErrores('campari-sinventa', module.exports.handler); } catch (e) {}
