// ============================================================
//  GrandBar Hub · Netlify Function · septima-clientes
//  Detalle de CLIENTES del incentivo Séptima: por cada vendedor participante,
//  qué clientes de su cartera vigente COMPRARON alguna línea Séptima en el período
//  (los que suman al avance) y cuáles todavía NO (pendientes de la cartera).
//  Lo usa la pantalla de Incentivos para desplegar "cuáles son esos clientes".
//
//  Misma lógica que septima-background (cartera vigente + ventas_cliente + septima_articulos),
//  pero devuelve las listas con nombre de cliente en vez de solo el total.
//  GET (abierto). Env: HUB_SERVICE_ROLE, MANUAL_ANON_KEY.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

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

async function calcular() {
  const [arts, obj, cfg, vends] = await Promise.all([
    todo(hub, 'septima_articulos?select=sku'),
    todo(hub, 'septima_objetivo?select=vendedor_codigo,equipo,es_supervisor,objetivo'),
    todo(hub, 'septima_config?select=k,v'),
    todo(hub, 'penaflor_vendedores?select=codigo,nombre'),
  ]);
  if (!arts.length || !obj.length) throw new Error('Faltan artículos/objetivo de Séptima');
  const C = {}; cfg.forEach(r => { C[r.k] = r.v; });
  const desde = C.desde || '2026-10-01';
  const hasta = C.hasta || '2026-11-30';
  const corte = hoyAR() < hasta ? hoyAR() : hasta;
  const nombreOf = {}; const equipoDe = {}; vends.forEach(v => { nombreOf[String(v.codigo)] = v.nombre; });
  const skuSet = new Set(arts.map(a => norm(a.sku)));
  // Solo vendedores participantes (no supervisores) tienen cartera de clientes.
  const partObj = obj.filter(o => !o.es_supervisor);
  const participantes = new Set(partObj.map(o => String(o.vendedor_codigo)));
  const objDe = {}; partObj.forEach(o => { objDe[String(o.vendedor_codigo)] = (o.objetivo != null ? Number(o.objetivo) : null); equipoDe[String(o.vendedor_codigo)] = o.equipo; });
  // SEGUIMIENTO: vendedores que se muestran aparte (sin objetivo, NO cuentan al incentivo)
  // solo para ver a qué clientes les vendió. Emiliano Lopez (047), nuevo vendedor OFF.
  const SEG = { '047': 'OFF' };
  const seguimiento = new Set(Object.keys(SEG).filter(c => !participantes.has(c)));
  // Para mapear la cartera necesitamos participantes + seguimiento.
  const track = new Set([...participantes, ...seguimiento]);

  // cartera vigente: cliente -> vendedor actual, y cliente -> nombre
  const vendManual = await todo(man, 'vendedores?select=id,codigo');
  const codOf = {}; vendManual.forEach(v => { codOf[v.id] = String(v.codigo); });
  const clientes = await todo(man, 'clientes?select=codigo_cliente,nombre,vendedor_id&order=codigo_cliente.asc');
  const cliVend = new Map(); const cliNombre = new Map();
  clientes.forEach(c => {
    const vc = codOf[c.vendedor_id];
    if (vc && track.has(vc)) { cliVend.set(String(c.codigo_cliente), vc); cliNombre.set(String(c.codigo_cliente), c.nombre || ('Cliente ' + c.codigo_cliente)); }
  });

  // descripciones de las líneas Séptima (para mostrar QUÉ compró cada cliente)
  const skus = arts.map(a => pad8(a.sku));
  const vals2 = [];
  skus.forEach(s => { vals2.push('"' + s + '"'); const sc = s.replace(/^0+/, ''); if (sc !== s) vals2.push('"' + sc + '"'); });
  const prods = await todo(man, 'productos_grandbar?select=codigo,descripcion&codigo=in.(' + vals2.join(',') + ')');
  const skuDesc = new Map(); prods.forEach(p => skuDesc.set(norm(p.codigo), p.descripcion || ''));

  // ventas Séptima del período
  const filas = [];
  const CH = 120;
  for (let i = 0; i < skus.length; i += CH) {
    const chunk = skus.slice(i, i + CH);
    const vals = [];
    chunk.forEach(s => { vals.push('"' + s + '"'); const sc = s.replace(/^0+/, ''); if (sc !== s) vals.push('"' + sc + '"'); });
    const path = 'ventas_cliente?select=cliente_codigo,sku,unidades,fecha'
      + '&fecha=gte.' + desde + '&fecha=lte.' + hasta
      + '&sku=in.(' + vals.join(',') + ')&order=cliente_codigo.asc';
    const lote = await todo(man, path);
    filas.push(...lote);
  }

  // neto por (vendedor, cliente) + qué líneas compró cada uno
  const neto = new Map();
  const lineasDe = new Map(); // `${vc}|${cli}` -> Set(descripcion)
  for (const f of filas) {
    if (!skuSet.has(norm(f.sku))) continue;
    const cli = String(f.cliente_codigo);
    const vc = cliVend.get(cli); if (!vc) continue;
    const k = vc + '|' + cli;
    neto.set(k, (neto.get(k) || 0) + (Number(f.unidades) || 0));
    if ((Number(f.unidades) || 0) > 0) {
      const d = skuDesc.get(norm(f.sku)); if (d) { if (!lineasDe.has(k)) lineasDe.set(k, new Set()); lineasDe.get(k).add(d); }
    }
  }
  const compro = new Set();
  for (const [k, n] of neto) { if (n > 0.0001) compro.add(k); }

  // armar listas por vendedor (participantes + seguimiento)
  const porVend = {};
  track.forEach(vc => { porVend[vc] = { codigo: vc, nombre: nombreOf[vc] || ('Vendedor ' + vc), equipo: equipoDe[vc] || SEG[vc] || null, objetivo: (objDe[vc] != null ? objDe[vc] : null), compraron: [], pendientes: [] }; });
  for (const [cli, vc] of cliVend) {
    const k = vc + '|' + cli;
    if (compro.has(k)) {
      const lineas = [...(lineasDe.get(k) || [])].sort((a, b) => a.localeCompare(b));
      porVend[vc].compraron.push({ codigo: cli, nombre: cliNombre.get(cli) || cli, lineas });
    } else {
      porVend[vc].pendientes.push({ codigo: cli, nombre: cliNombre.get(cli) || cli });
    }
  }
  const porNombre = s => String(s || '').toLowerCase();
  const ordenar = a => a.sort((x, y) => porNombre(x.nombre).localeCompare(porNombre(y.nombre)));
  Object.values(porVend).forEach(v => { ordenar(v.compraron); ordenar(v.pendientes); });

  const vendedores = [...participantes].map(vc => porVend[vc]).filter(Boolean);
  const seguim = [...seguimiento].map(vc => porVend[vc]).filter(Boolean);

  return { ok: true, desde, hasta, corte, vendedores, seguimiento: seguim };
}

exports.handler = async () => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    // Incentivo TERMINADO: devolver la lista congelada al cierre (la guarda septima-background
    // en el snapshot con final=true), así no cambia si después se mueven clientes de cartera.
    try {
      const snap = (await (await hub('incentivos_snapshots?incentivo=eq.SEPTIMA&select=data')).json())[0];
      if (snap && snap.data && snap.data.final && snap.data.clientes) {
        return { statusCode: 200, headers, body: JSON.stringify(Object.assign({}, snap.data.clientes, { final: true })) };
      }
    } catch (e) {}
    const data = await calcular();
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

module.exports.calcular = calcular;
try { module.exports.handler = require('./_errores').conErrores('septima-clientes', module.exports.handler); } catch (e) {}
