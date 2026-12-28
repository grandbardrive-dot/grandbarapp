// ============================================================
//  GrandBar Hub · Netlify Function · incentivo-ontrade
//  Incentivo "Malibu + Beefeater Familia · ON Trade" (Pernod). Devuelve TODOS los
//  vendedores con objetivo vs avance por producto + el objetivo GENERAL + la lista
//  de CLIENTES a los que cada vendedor le vendió Malibu / Beefeater (para el desplegable).
//
//  Fuentes: ontrade_objetivos + ontrade_config (HUB) + RPC ontrade_clientes (Manual,
//  misma lógica que ontrade_avance pero a nivel cliente). Avance = clientes distintos de
//  la cartera vigente que compraron el producto en el período (neto>0, activos).
//  GET (abierto). Env: HUB_SERVICE_ROLE, MANUAL_ANON_KEY.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

function hubHeaders() {
  const k = process.env.HUB_SERVICE_ROLE;
  if (!k) throw new Error('Falta HUB_SERVICE_ROLE');
  return { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' };
}
const hub = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({}, hubHeaders(), o.headers || {}) }));
const manKey = () => ({ apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY(), 'Content-Type': 'application/json' });

async function calcular() {
  const [cfgRows, objRows] = await Promise.all([
    hub('ontrade_config?select=k,v').then(r => r.json()).catch(() => []),
    hub('ontrade_objetivos?select=vendedor_codigo,vendedor_nombre,producto,objetivo').then(r => r.json()).catch(() => []),
  ]);
  const C = {}; (Array.isArray(cfgRows) ? cfgRows : []).forEach(r => { C[r.k] = r.v; });
  const desde = C.desde || '2026-10-01';
  const hasta = C.hasta || '2026-12-31';

  // Clientes por vendedor/producto (RPC Manual)
  const rc = await fetch(MAN_URL + '/rest/v1/rpc/ontrade_clientes', { method: 'POST', headers: manKey(), body: JSON.stringify({ desde, hasta }) });
  const cli = await rc.json().catch(() => null);
  if (!rc.ok || !Array.isArray(cli)) throw new Error('No se pudieron leer las compras de Malibu y Beefeater.');
  if (!Array.isArray(objRows) || !objRows.length) throw new Error('No se pudieron leer los objetivos de ON Trade.');

  const V = {}; // codigo -> fila
  const get = (cod, nombre) => {
    if (!V[cod]) V[cod] = { codigo: cod, nombre: nombre || ('Vendedor ' + cod), malibu: { obj: 0, clientes: [] }, beef: { obj: 0, clientes: [] } };
    else if (nombre && /^Vendedor /.test(V[cod].nombre)) V[cod].nombre = nombre;
    return V[cod];
  };
  (Array.isArray(objRows) ? objRows : []).forEach(o => {
    const f = get(String(o.vendedor_codigo), o.vendedor_nombre);
    const key = o.producto === 'beefeater_fam' ? 'beef' : 'malibu';
    f[key].obj = Number(o.objetivo) || 0;
  });
  // Solo cuentan los vendedores del incentivo (los que tienen objetivo); el resto se ignora.
  (Array.isArray(cli) ? cli : []).forEach(r => {
    const f = V[String(r.cod)]; if (!f) return;
    const key = r.producto === 'beefeater_fam' ? 'beef' : 'malibu';
    f[key].clientes.push({ codigo: String(r.cliente_codigo), nombre: r.cliente_nombre || String(r.cliente_codigo) });
  });

  const tot = { malibu: { obj: 0, av: 0 }, beef: { obj: 0, av: 0 } };
  const vendedores = Object.values(V).map(f => {
    f.malibu.av = f.malibu.clientes.length;
    f.beef.av = f.beef.clientes.length;
    const ord = a => a.sort((x, y) => String(x.nombre).toLowerCase().localeCompare(String(y.nombre).toLowerCase()));
    ord(f.malibu.clientes); ord(f.beef.clientes);
    const o = f.malibu.obj + f.beef.obj, a = f.malibu.av + f.beef.av;
    f.pct = o > 0 ? Math.min(999, Math.round(100 * a / o)) : (a > 0 ? 100 : 0);
    tot.malibu.obj += f.malibu.obj; tot.malibu.av += f.malibu.av;
    tot.beef.obj += f.beef.obj; tot.beef.av += f.beef.av;
    return f;
  }).sort((a, b) => b.pct - a.pct || a.nombre.localeCompare(b.nombre));

  return {
    ok: true, nombre: C.nombre || 'Malibu + Beefeater Familia · ON Trade', desde, hasta,
    total: tot, vendedores,
  };
}

// Para congelar el resultado final (lo usa incentivo-pernod-background el 1/1).
async function config() {
  const cfgRows = await hub('ontrade_config?select=k,v').then(r => r.json()).catch(() => []);
  const C = {}; (Array.isArray(cfgRows) ? cfgRows : []).forEach(r => { C[r.k] = r.v; });
  return { desde: C.desde || '2026-10-01', hasta: C.hasta || '2026-12-31' };
}
async function avance(desde, hasta) {
  const r = await fetch(MAN_URL + '/rest/v1/rpc/ontrade_avance', { method: 'POST', headers: manKey(), body: JSON.stringify({ desde, hasta }) });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('ontrade_avance: ' + JSON.stringify(j).slice(0, 160));
  return j;
}

exports.handler = async () => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    // Incentivo TERMINADO: lista congelada al cierre (guardada en el snapshot PR_Q4_2026).
    try {
      const snap = (await (await hub('incentivos_snapshots?incentivo=eq.PR_Q4_2026&select=data')).json())[0];
      const fin = snap && snap.data && snap.data.final && snap.data.ontrade_final;
      if (fin && fin.clientes) return { statusCode: 200, headers, body: JSON.stringify(Object.assign({}, fin.clientes, { final: true })) };
    } catch (e) {}
    const data = await calcular();
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

module.exports.calcular = calcular; module.exports.config = config; module.exports.avance = avance;
try { module.exports.handler = require('./_errores').conErrores('incentivo-ontrade', module.exports.handler); } catch (e) {}
