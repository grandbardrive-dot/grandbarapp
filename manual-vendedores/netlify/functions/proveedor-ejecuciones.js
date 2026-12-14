// ============================================================
//  GrandBar Hub · Function · proveedor-ejecuciones  (14/12/2026)
//   "Ejecuciones de tu marca" del portal de proveedores: las ejecuciones APROBADAS
//   (fotos que carga el vendedor en el punto de venta y valida Trade) de la marca del
//   proveedor, en vivo. Cada una con su foto, cliente, fecha y quién la hizo.
//   - El proveedor ve SOLO lo suyo: su empresa sale de su usuario del Portal. Se cruza
//     con el proveedor de la ejecución por nombre tolerante (Campari Group = Campari).
//   - El equipo (desarrollo, diseño, compras, marketing, dirección) puede mirar el de
//     una empresa con ?empresa= para revisar qué le aparece.
//   Fotos en el bucket privado acciones-evidencias (carpeta ejec/): se firman 1 h.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const BUCKET = 'acciones-evidencias';
const EQUIPO = ['desarrollo', 'diseno', 'compras', 'marketing', 'direccion', 'torneo'];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
// Nombre de proveedor para comparar: sin acentos ni "grupo/group/bodega(s)".
const nrmProv = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(grupo|group|bodegas?|s\.?a\.?)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// "campari" es "Campari" y "Campari Group"; "penaflor" es "Grupo Peñaflor" y "Peñaflor vinos".
const mismaEmpresa = (a, b) => a.length >= 4 && b.length >= 4 && (a === b || (' ' + a + ' ').includes(' ' + b + ' ') || (' ' + b + ' ').includes(' ' + a + ' '));

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'GET') return json(405, { error: 'Método no permitido.' });
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const cab = { apikey: srole, Authorization: 'Bearer ' + srole };
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,empresa,activo', { headers: cab });
    const perfil = (pRes.ok ? await pRes.json() : [])[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();
    const qp = event.queryStringParameters || {};
    let empresa;
    if (rol === 'proveedor') empresa = perfil.empresa || perfil.nombre;
    else if (EQUIPO.includes(rol)) empresa = String(qp.empresa || '').slice(0, 80);
    else return json(403, { error: 'No autorizado.' });
    const en = nrmProv(empresa);
    if (!en) return json(200, { empresa: empresa || null, ejecuciones: [] });

    // Ejecuciones aprobadas; se filtran por marca en JS (nombre tolerante, sin acentos).
    const r = await fetch(HUB_URL + '/rest/v1/ejecuciones?estado=eq.aprobada'
      + '&select=id,proveedor,tipo_nombre,cliente_nombre,vendedor_nombre,puntos,fotos,created_at,validado_at,resultado'
      + '&order=validado_at.desc.nullslast&limit=2000', { headers: cab });
    const todas = r.ok ? await r.json() : [];
    const mias = (Array.isArray(todas) ? todas : []).filter(e => mismaEmpresa(nrmProv(e.proveedor), en));

    // Firmar las fotos de la carpeta privada (las que ya son URL pública pasan tal cual).
    const st = (path, opts = {}) => fetch(HUB_URL + '/storage/v1/' + path, Object.assign({}, opts, { headers: Object.assign({}, cab, opts.headers || {}) }));
    const todos = [].concat(...mias.map(f => f.fotos || []));
    const url = {};
    todos.forEach(p => { if (/^https?:\/\//i.test(String(p))) url[p] = p; });
    const paths = todos.filter(p => !/^https?:\/\//i.test(String(p)));
    if (paths.length) {
      const sr = await st('object/sign/' + BUCKET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600, paths }) });
      const lista = sr.ok ? await sr.json() : [];
      (Array.isArray(lista) ? lista : []).forEach(x => { if (x && x.signedURL) url[x.path] = HUB_URL + '/storage/v1' + x.signedURL; });
    }

    const ejecuciones = mias.map(e => ({
      id: e.id,
      tipo: e.tipo_nombre || 'Ejecución',
      cliente: e.cliente_nombre || null,
      vendedor: e.vendedor_nombre || null,
      puntos: e.puntos || 0,
      fecha: e.validado_at || e.created_at || null,
      fotos: (e.fotos || []).map(p => url[p]).filter(Boolean),
    }));
    return json(200, { empresa, ejecuciones, total: ejecuciones.length });
  } catch (e) {
    return json(500, { error: 'No se pudieron leer las ejecuciones.', detalle: String((e && e.message) || e).slice(0, 200) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('proveedor-ejecuciones', module.exports.handler); } catch (e) {}
