// ============================================================
//  GrandBar Hub · Function · baja-rotacion  (30/11/2026)
//   Herramienta "Baja Rotación" de la visita: el vendedor marca por qué un cliente
//   dejó de reponer un producto (todavía tiene stock, baja salida, dejó de trabajarlo,
//   compra a otro proveedor, otro). Antes no se guardaba; ahora le llega a Trade
//   Marketing (Juan Pablo Sepúlveda, rol torneo) en trade-baja-rotacion.html.
//   - POST guardar (vendedor): un registro por vendedor + cliente + producto + día;
//     si cambia el motivo ese mismo día, se actualiza.
//   - GET: Trade Marketing y el equipo comercial ven todo (últimos 90 días o ?desde=).
//   - POST revisar (Trade Marketing): lo marca como revisado.
//   Tabla baja_rotacion (Hub) sin políticas: solo se usa desde acá.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';

const CARGAN = ['ventas', 'mayorista', 'desarrollo', 'diseno'];
const VEN_TODO = ['torneo', 'compras', 'marketing', 'desarrollo', 'diseno', 'direccion', 'admin'];
const REVISAN = ['torneo', 'desarrollo', 'diseno'];
const MOTIVOS = ['Todavía tiene stock', 'Baja salida', 'Dejó de trabajarlo', 'Compra a otro proveedor', 'Otro'];

const { pushA } = require('./_notificar');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
const entero = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : null; };
const hoyAR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const sb = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const hub = async path => { const r = await sb(path); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,codigo_vendedor,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();

    // ---------------- GET: lista para Trade Marketing ----------------
    if (event.httpMethod === 'GET') {
      if (!VEN_TODO.includes(rol)) return json(403, { error: 'No autorizado.' });
      const q = event.queryStringParameters || {};
      const desde = /^\d{4}-\d{2}-\d{2}$/.test(q.desde || '') ? q.desde
        : new Date(Date.now() - 3 * 3600000 - 90 * 86400000).toISOString().slice(0, 10);
      const filas = await hub('baja_rotacion?dia=gte.' + desde + '&select=*&order=created_at.desc&limit=2000');
      return json(200, { ok: true, desde, filas: Array.isArray(filas) ? filas : [], puede_revisar: REVISAN.includes(rol) });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}

    // ---------------- POST revisar ----------------
    if (b.accion === 'revisar') {
      if (!REVISAN.includes(rol)) return json(403, { error: 'Solo Trade Marketing lo marca como revisado.' });
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id || ''))) return json(400, { error: 'Falta el registro.' });
      const si = b.revisada !== false;
      const r = await sb('baja_rotacion?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ revisada: si, revisada_por: si ? (perfil.nombre || user.email || null) : null, revisada_at: si ? new Date().toISOString() : null }) });
      if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 150) });
      return json(200, { ok: true });
    }

    // ---------------- POST guardar (vendedor) ----------------
    if (!CARGAN.includes(rol)) return json(403, { error: 'Solo los vendedores cargan la baja rotación.' });
    const fila = {
      dia: hoyAR(),
      vendedor_id: user.id,
      vendedor_codigo: texto(perfil.codigo_vendedor, 20) || ('u:' + user.id.slice(0, 8)),
      vendedor_nombre: texto(perfil.nombre, 120),
      cliente_codigo: texto(b.cliente_codigo, 30),
      cliente_nombre: texto(b.cliente_nombre, 160),
      cliente_tipo: texto(b.cliente_tipo, 40),
      producto: texto(b.producto, 200),
      sku: texto(b.sku, 60),
      categoria: texto(b.categoria, 30),
      dias_sin_comprar: entero(b.dias_sin_comprar),
      freq_dias: entero(b.freq_dias),
      motivo: MOTIVOS.includes(b.motivo) ? b.motivo : null,
      updated_at: new Date().toISOString(),
    };
    if (!fila.cliente_codigo || !fila.producto || !fila.sku || !fila.motivo) return json(400, { error: 'Faltan datos.' });

    // ¿Es el primero de este vendedor para este cliente hoy? (para avisar una sola vez por visita)
    const previos = await hub('baja_rotacion?vendedor_codigo=eq.' + encodeURIComponent(fila.vendedor_codigo)
      + '&cliente_codigo=eq.' + encodeURIComponent(fila.cliente_codigo) + '&dia=eq.' + fila.dia + '&select=id&limit=1');

    const r = await sb('baja_rotacion?on_conflict=vendedor_codigo,cliente_codigo,sku,dia', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(fila) });
    if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 150) });

    if (!(Array.isArray(previos) && previos.length)) {
      const trade = await hub('usuarios?rol=eq.torneo&select=id,activo');
      const n = {
        titulo: 'Baja rotación · ' + (fila.cliente_nombre || fila.cliente_codigo),
        detalle: (fila.vendedor_nombre || 'Un vendedor') + ': ' + fila.producto + ' — ' + fila.motivo,
        link: 'trade-baja-rotacion.html',
      };
      await Promise.all((Array.isArray(trade) ? trade : []).filter(u => u.activo !== false).map(async u => {
        try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: u.id, icono: '🐢', titulo: n.titulo, detalle: n.detalle, link: n.link }) }); } catch (e) {}
        try { await pushA(sb, u.id, { title: '🐢 ' + n.titulo, body: n.detalle, url: '/' + n.link }); } catch (e) {}
      }));
    }
    return json(200, { ok: true });
  } catch (e) {
    return json(500, { error: 'Error: ' + (e && e.message || e) });
  }
};
