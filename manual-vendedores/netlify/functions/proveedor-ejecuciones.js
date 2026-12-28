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
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
let pushA = async () => {};
try { ({ pushA } = require('./_notificar')); } catch (e) {}

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido.' });
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const cab = { apikey: srole, Authorization: 'Bearer ' + srole };
    const sb = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, Object.assign({}, opts, { headers: Object.assign({}, cab, { 'Content-Type': 'application/json' }, opts.headers || {}) }));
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

    // ======= POST: el proveedor deja feedback al vendedor sobre su evidencia =======
    if (event.httpMethod === 'POST') {
      if (rol !== 'proveedor') return json(403, { error: 'Solo el proveedor puede dejar feedback.' });
      if (!en) return json(403, { error: 'Tu usuario no tiene empresa cargada.' });
      let body = {}; try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Datos inválidos.' }); }
      if (!esUuid(body.id)) return json(400, { error: 'Falta la ejecución.' });
      const borrar = body.texto === '' || body.texto === null; // mandar vacío = borrar el feedback
      const txt = borrar ? null : texto(body.texto, 600);
      if (!borrar && !txt) return json(400, { error: 'Escribí el feedback para el vendedor.' });

      const eRes = await fetch(HUB_URL + '/rest/v1/ejecuciones?id=eq.' + encodeURIComponent(body.id)
        + '&select=id,proveedor,estado,usuario_id,vendedor_nombre,tipo_nombre,cliente_nombre', { headers: cab });
      const ej = (eRes.ok ? await eRes.json() : [])[0];
      if (!ej) return json(404, { error: 'No encontré la ejecución.' });
      if (ej.estado !== 'aprobada') return json(400, { error: 'Solo se puede comentar una ejecución aprobada.' });
      if (!mismaEmpresa(nrmProv(ej.proveedor), en)) return json(403, { error: 'Esa ejecución no es de tu marca.' });

      const ahora = new Date().toISOString();
      const patch = { proveedor_feedback: txt, proveedor_feedback_por: borrar ? null : empresa, proveedor_feedback_at: borrar ? null : ahora };
      const up = await sb('ejecuciones?id=eq.' + encodeURIComponent(body.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!up.ok) return json(502, { error: 'No se pudo guardar el feedback.' });

      // Avisar al vendedor (campanita + push). Solo cuando se deja feedback, no al borrar.
      if (!borrar && ej.usuario_id) {
        const det = (ej.tipo_nombre || 'Tu ejecución') + (ej.cliente_nombre ? ' · ' + ej.cliente_nombre : '') + ' · ' + txt.slice(0, 120);
        try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: ej.usuario_id, icono: '💬', titulo: empresa + ' comentó tu ejecución', detalle: det, link: '/manual-vendedores/ejecuciones.html' }) }); } catch (e) {}
        try { await pushA(sb, ej.usuario_id, { title: '💬 ' + empresa + ' comentó tu ejecución', body: det, url: '/manual-vendedores/ejecuciones.html' }); } catch (e) {}
      }
      // También a Trade (28/12/2026, pedido de Juan Pablo Sepúlveda): lo lee en Ejecuciones a validar › Con comentario.
      if (!borrar) {
        const link = '/trade-ejecuciones.html?ver=comentadas', titulo = empresa + ' comentó una ejecución';
        const det = [ej.vendedor_nombre, ej.cliente_nombre || ej.tipo_nombre, txt.slice(0, 160)].filter(Boolean).join(' · ');
        try {
          const tr = await sb('usuarios?rol=eq.torneo&select=id,activo');
          const trade = tr.ok ? await tr.json() : [];
          for (const u of (Array.isArray(trade) ? trade : []).filter(u => u.activo !== false && u.id !== ej.usuario_id)) {
            try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: u.id, icono: '💬', titulo, detalle: det, link }) }); } catch (e) {}
            try { await pushA(sb, u.id, { title: '💬 ' + titulo, body: det, url: link }); } catch (e) {}
          }
        } catch (e) {}
      }
      return json(200, { ok: true, feedback: txt, feedback_por: borrar ? null : empresa, feedback_at: borrar ? null : ahora });
    }

    if (!en) return json(200, { empresa: empresa || null, ejecuciones: [] });

    // Ejecuciones aprobadas; se filtran por marca en JS (nombre tolerante, sin acentos).
    // Sin "resultado": los datos de la ejecución que carga el vendedor los ve Trade, no el proveedor (16/12/2026).
    const r = await fetch(HUB_URL + '/rest/v1/ejecuciones?estado=eq.aprobada'
      + '&select=id,proveedor,tipo_nombre,cliente_nombre,vendedor_nombre,puntos,fotos,created_at,validado_at,proveedor_feedback,proveedor_feedback_at'
      + '&order=created_at.desc&limit=2000', { headers: cab });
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
      feedback: e.proveedor_feedback || null,
      feedback_at: e.proveedor_feedback_at || null,
    }));
    // Las del KAF entran sin pasar por validación (sin validado_at): se ordenan todas por su fecha, lo último arriba.
    ejecuciones.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
    return json(200, { empresa, ejecuciones, total: ejecuciones.length });
  } catch (e) {
    return json(500, { error: 'No se pudieron leer las ejecuciones.', detalle: String((e && e.message) || e).slice(0, 200) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('proveedor-ejecuciones', module.exports.handler); } catch (e) {}
