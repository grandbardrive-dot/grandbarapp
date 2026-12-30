// ============================================================
//  GrandBar Hub · Netlify Function · incentivo-ontrade
//  Incentivo "Malibu + Beefeater Familia · ON Trade" (Pernod). Devuelve TODOS los
//  vendedores con objetivo vs avance por producto + el objetivo GENERAL + la lista
//  de CLIENTES a los que cada vendedor le vendió Malibu / Beefeater (para el desplegable).
//
//  Fuentes: ontrade_objetivos + ontrade_config (HUB) + las botellas FACTURADAS por cliente que
//  deja cada mañana incentivo-pernod-background (snapshot PR_Q4_2026 › ontrade_facturadas) + la
//  cartera vigente (Manual).
//  Regla (pedido del 30/12/2026): suma un cliente ON (bares, restaurantes, discos, hoteles,
//  cafeterías, catering y eventos, según el rubro de CUBO) con 3 botellas FACTURADAS o más en el
//  período, netas de notas de crédito. No suman las sin cargo (la del 5+1) ni los clientes del OFF.
//  Antes: desde 1 botella y de cualquier canal (RPC ontrade_avance / ontrade_clientes, ya sin uso).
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

const PISO = 3;   // botellas facturadas para que el cliente sume

// Cartera vigente (solo activos) de esos clientes: codigo_cliente -> { cod: vendedor, nombre }
async function carteraDe(codigos) {
  const man = async p => {
    const r = await fetch(MAN_URL + '/rest/v1/' + p, { headers: manKey() });
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j)) throw new Error('No se pudo leer la cartera de clientes.');
    return j;
  };
  const vend = {}; (await man('vendedores?select=id,codigo')).forEach(v => { vend[v.id] = String(v.codigo); });
  const out = {};
  for (let i = 0; i < codigos.length; i += 150) {
    const lista = codigos.slice(i, i + 150).map(c => '"' + String(c).replace(/[^0-9A-Za-z]/g, '') + '"').join(',');
    const [cli, est] = await Promise.all([
      man('clientes?codigo_cliente=in.(' + lista + ')&select=codigo_cliente,nombre,activo,vendedor_id'),
      man('clientes_estado?codigo=in.(' + lista + ')&select=codigo,activo'),
    ]);
    const estado = {}; est.forEach(e => { estado[String(e.codigo)] = e.activo; });
    cli.forEach(c => {
      const k = String(c.codigo_cliente);
      const activo = estado[k] != null ? estado[k] : (c.activo !== false);
      if (activo && vend[c.vendedor_id]) out[k] = { cod: vend[c.vendedor_id], nombre: String(c.nombre || k).trim() };
    });
  }
  return out;
}

// fact: { corte, clientes: [{ codigo, producto, botellas }] }. Sin eso, el último guardado.
async function calcular(fact) {
  if (!fact) {
    const s = await hub('incentivos_snapshots?incentivo=eq.PR_Q4_2026&select=f:data->ontrade_facturadas').then(r => r.json()).catch(() => null);
    fact = Array.isArray(s) && s[0] && s[0].f;
  }
  if (!fact || !Array.isArray(fact.clientes)) throw new Error('Todavía no están calculadas las botellas facturadas de Malibu y Beefeater.');
  const [cfgRows, objRows] = await Promise.all([
    hub('ontrade_config?select=k,v').then(r => r.json()).catch(() => []),
    hub('ontrade_objetivos?select=vendedor_codigo,vendedor_nombre,producto,objetivo').then(r => r.json()).catch(() => []),
  ]);
  const C = {}; (Array.isArray(cfgRows) ? cfgRows : []).forEach(r => { C[r.k] = r.v; });
  const desde = C.desde || '2026-10-01';
  const hasta = C.hasta || '2026-12-31';

  // Todos los que compraron (los que suman y los que están cerca), con el vendedor que hoy tiene cada uno
  const compraron = fact.clientes.filter(c => Number(c.botellas) > 0);
  const cartera = await carteraDe([...new Set(compraron.map(c => String(c.codigo)))]);
  const cli = compraron.filter(c => cartera[String(c.codigo)]).map(c => ({ cod: cartera[String(c.codigo)].cod, producto: c.producto, cliente_codigo: String(c.codigo), cliente_nombre: cartera[String(c.codigo)].nombre, botellas: Number(c.botellas) }));
  if (!Array.isArray(objRows) || !objRows.length) throw new Error('No se pudieron leer los objetivos de ON Trade.');

  const V = {}; // codigo -> fila
  const get = (cod, nombre) => {
    if (!V[cod]) V[cod] = { codigo: cod, nombre: nombre || ('Vendedor ' + cod), malibu: { obj: 0, clientes: [], cerca: [] }, beef: { obj: 0, clientes: [], cerca: [] } };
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
    const item = { codigo: String(r.cliente_codigo), nombre: r.cliente_nombre || String(r.cliente_codigo), botellas: r.botellas };
    if (r.botellas >= PISO) f[key].clientes.push(item);
    else f[key].cerca.push(Object.assign(item, { faltan: PISO - r.botellas }));
  });

  const tot = { malibu: { obj: 0, av: 0 }, beef: { obj: 0, av: 0 } };
  const vendedores = Object.values(V).map(f => {
    f.malibu.av = f.malibu.clientes.length;
    f.beef.av = f.beef.clientes.length;
    const ord = a => a.sort((x, y) => String(x.nombre).toLowerCase().localeCompare(String(y.nombre).toLowerCase()));
    ord(f.malibu.clientes); ord(f.beef.clientes); ord(f.malibu.cerca); ord(f.beef.cerca);
    const o = f.malibu.obj + f.beef.obj, a = f.malibu.av + f.beef.av;
    f.pct = o > 0 ? Math.min(999, Math.round(100 * a / o)) : (a > 0 ? 100 : 0);
    tot.malibu.obj += f.malibu.obj; tot.malibu.av += f.malibu.av;
    tot.beef.obj += f.beef.obj; tot.beef.av += f.beef.av;
    return f;
  }).sort((a, b) => b.pct - a.pct || a.nombre.localeCompare(b.nombre));

  return {
    ok: true, nombre: C.nombre || 'Malibu + Beefeater Familia · ON Trade', desde, hasta, corte: fact.corte || null, piso: PISO,
    total: tot, vendedores,
  };
}

// Para congelar el resultado final (lo usa incentivo-pernod-background el 1/1).
async function config() {
  const cfgRows = await hub('ontrade_config?select=k,v').then(r => r.json()).catch(() => []);
  const C = {}; (Array.isArray(cfgRows) ? cfgRows : []).forEach(r => { C[r.k] = r.v; });
  return { desde: C.desde || '2026-10-01', hasta: C.hasta || '2026-12-31' };
}
// Avance por vendedor y producto (lo que lee incentivos.js), de la misma cuenta que la lista.
const avanceDe = r => r.vendedores.flatMap(v => [
  { cod: v.codigo, producto: 'malibu', clientes: v.malibu.av },
  { cod: v.codigo, producto: 'beefeater_fam', clientes: v.beef.av },
]);
async function avance() { return avanceDe(await calcular()); }

exports.handler = async (event) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    // Lleva clientes y botellas por vendedor: solo con sesión del portal (30/12/2026; antes se leía sin entrar).
    const h = (event && event.headers) || {};
    const token = String(h.authorization || h.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    const u = token ? await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: hubHeaders().apikey, Authorization: 'Bearer ' + token } }) : null;
    if (!u || !u.ok) return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: 'Sesión inválida' }) };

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

module.exports.calcular = calcular; module.exports.config = config; module.exports.avance = avance; module.exports.avanceDe = avanceDe;
try { module.exports.handler = require('./_errores').conErrores('incentivo-ontrade', module.exports.handler); } catch (e) {}
