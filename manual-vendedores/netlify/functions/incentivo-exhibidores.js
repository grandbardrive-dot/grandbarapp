// ============================================================
//  GrandBar Hub · Netlify Function · incentivo-exhibidores
//  Incentivo Campari "Exhibidores" (convivencia Campari). Por vendedor cuenta los
//  EXHIBIDORES colocados (unidades vendidas de los SKU de exhibidor por su cartera
//  vigente) en el período, vs el objetivo, y define si COBRA (todo o nada).
//
//  Mendoza OFF (015/024/027): 2 Exhibidor Skyy Jungle + 1 Exhibidor Camperol → $100.000.
//  San Luis (006/041/043): 2 Exhibidor Camperol → $75.000.
//  SKUs: Skyy Jungle 02041106 · Camperol 02041274.
//
//  No llama al ERP: lee ventas_cliente (Manual) + cartera (clientes.vendedor_id).
//  Objetivos en exhibidores_objetivo (HUB). GET (abierto) ?mes=YYYY-MM (default dic 2026).
//  Env: HUB_SERVICE_ROLE, MANUAL_ANON_KEY.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const SKU_SKYY = '02041106';     // Exhibidor Skyy Jungle MDF
const SKU_CAMPEROL = '02041274'; // Exhibidor Camperol

const norm = v => String(v == null ? '' : v).trim().replace(/^0+/, '');
const pad8 = v => norm(v).padStart(8, '0');
const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

function hubHeaders() {
  const k = process.env.HUB_SERVICE_ROLE;
  if (!k) throw new Error('Falta HUB_SERVICE_ROLE');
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

async function calcular(mes) {
  const m = /^\d{4}-\d{2}$/.test(mes || '') ? mes : '2026-12';
  const desde = m + '-01';
  const [y, mm] = m.split('-').map(Number);
  const hasta = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);

  const obj = await todo(hub, 'exhibidores_objetivo?mes=eq.' + m + '&select=vendedor_codigo,region,premio,obj_skyy,obj_camperol');
  if (!obj.length) return { ok: true, mes: m, desde, hasta, vendedores: [] };
  const vendsN = await todo(hub, 'penaflor_vendedores?select=codigo,nombre');
  const nombreOf = {}; vendsN.forEach(v => { nombreOf[String(v.codigo)] = v.nombre; });
  const participantes = new Set(obj.map(o => String(o.vendedor_codigo)));

  // Cartera vigente: cliente -> vendedor, cliente -> nombre
  const vendManual = await todo(man, 'vendedores?select=id,codigo');
  const codOf = {}; vendManual.forEach(v => { codOf[v.id] = String(v.codigo); });
  const clientes = await todo(man, 'clientes?select=codigo_cliente,nombre,vendedor_id&order=codigo_cliente.asc');
  const cliVend = new Map(); const cliNombre = new Map();
  clientes.forEach(c => { const vc = codOf[c.vendedor_id]; if (vc && participantes.has(vc)) { cliVend.set(String(c.codigo_cliente), vc); cliNombre.set(String(c.codigo_cliente), c.nombre || ('Cliente ' + c.codigo_cliente)); } });

  // Ventas de los exhibidores en el período
  const skus = [pad8(SKU_SKYY), pad8(SKU_CAMPEROL)];
  const vals = [];
  skus.forEach(s => { vals.push('"' + s + '"'); const sc = s.replace(/^0+/, ''); if (sc !== s) vals.push('"' + sc + '"'); });
  const ventas = await todo(man, 'ventas_cliente?select=cliente_codigo,sku,unidades,fecha&fecha=gte.' + desde + '&fecha=lte.' + hasta + '&sku=in.(' + vals.join(',') + ')&order=cliente_codigo.asc');

  // Por vendedor: unidades por tipo + clientes
  const base = {};
  obj.forEach(o => { const vc = String(o.vendedor_codigo); base[vc] = { codigo: vc, nombre: nombreOf[vc] || ('Vendedor ' + vc), region: o.region, premio: Number(o.premio) || 0, obj_skyy: Number(o.obj_skyy) || 0, obj_camperol: Number(o.obj_camperol) || 0, placed_skyy: 0, placed_camperol: 0, _cli: {} }; });
  for (const f of ventas) {
    const u = Number(f.unidades) || 0; if (!(u > 0)) continue;
    const cli = String(f.cliente_codigo); const vc = cliVend.get(cli); if (!vc) continue;
    const esSkyy = norm(f.sku) === norm(SKU_SKYY);
    const v = base[vc]; if (!v) continue;
    if (esSkyy) v.placed_skyy += u; else v.placed_camperol += u;
    const c = v._cli[cli] || { codigo: cli, nombre: cliNombre.get(cli) || cli, skyy: 0, camperol: 0 };
    if (esSkyy) c.skyy += u; else c.camperol += u;
    v._cli[cli] = c;
  }

  const vendedores = Object.values(base).map(v => {
    const cumple = v.placed_skyy >= v.obj_skyy && v.placed_camperol >= v.obj_camperol;
    const objTot = v.obj_skyy + v.obj_camperol;
    const placedTot = Math.min(v.placed_skyy, v.obj_skyy) + Math.min(v.placed_camperol, v.obj_camperol);
    const pct = objTot > 0 ? Math.round(100 * placedTot / objTot) : 0;
    const clientes = Object.values(v._cli).sort((a, b) => String(a.nombre).toLowerCase().localeCompare(String(b.nombre).toLowerCase()));
    return { codigo: v.codigo, nombre: v.nombre, region: v.region, premio: v.premio, obj_skyy: v.obj_skyy, placed_skyy: v.placed_skyy, obj_camperol: v.obj_camperol, placed_camperol: v.placed_camperol, cumple, pct, clientes };
  }).sort((a, b) => a.region.localeCompare(b.region) || a.nombre.localeCompare(b.nombre));

  return { ok: true, mes: m, desde, hasta, corte: hoyAR() < hasta ? hoyAR() : hasta, vendedores };
}

exports.handler = async (event) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const qp = (event && event.queryStringParameters) || {};
    const data = await calcular(qp.mes);
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

try { module.exports.handler = require('./_errores').conErrores('incentivo-exhibidores', module.exports.handler); } catch (e) {}
