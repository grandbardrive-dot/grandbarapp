// ============================================================
//  GrandBar Hub · Function · reservas-beneficios  (30/11/2026)
//   Beneficios exclusivos del manual (planes de la sección BENEFICIOS EXCLUSIVOS, ej.
//   visitas a bodega): el vendedor los reserva para un cliente con una fecha.
//   - POST crear (vendedor): queda pendiente y le llega al proveedor del beneficio (sus
//     usuarios del portal) y al supervisor del vendedor ("solicitó una visita").
//   - POST resolver (proveedor): aprobada / rechazada. Le llega al vendedor y al
//     supervisor; en la visita el beneficio sale aprobado.
//   - POST cancelar (el vendedor que la pidió, mientras esté pendiente).
//   - GET: el proveedor ve las suyas; el vendedor, las de un cliente
//     (?vista=cliente&cliente_codigo=); el supervisor, las de su equipo (?vista=equipo,
//     pantalla supervisor-reservas.html, solo consulta);
//     Trade, el equipo comercial y Desarrollo ven todas.
//   Tabla reservas_beneficios (Hub) sin políticas: solo se usa desde acá.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const CARGAN = ['ventas', 'mayorista', 'desarrollo', 'diseno'];
const VEN_TODO = ['torneo', 'compras', 'marketing', 'desarrollo', 'diseno', 'direccion', 'admin'];
const EST_TX = { pendiente: 'pendiente', aprobada: 'aprobada', rechazada: 'rechazada', cancelada: 'cancelada' };

const { pushA } = require('./_notificar');
const { regionDe } = require('./_equipo.js');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const hoyAR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const nrmProv = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(grupo|group|bodegas?|s\.?a\.?)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const coincide = (a, b) => { const x = nrmProv(a), y = nrmProv(b); return x.length >= 4 && y.length >= 4 && (x === y || x.includes(y) || y.includes(x)); };
const fCorta = f => { const p = String(f || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; };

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
    const man = async path => { const r = await fetch(MAN_URL + '/rest/v1/' + path, { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY } }); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=id,nombre,rol,empresa,codigo_vendedor,canal,region,es_supervisor,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();

    // Supervisores del equipo de un vendedor (misma región y canal, como la Agenda Eficiente).
    async function supervisoresDe(vend) {
      const rows = await hub('usuarios?es_supervisor=eq.true&select=id,canal,region,codigo_vendedor,activo');
      const pc = String(vend.canal || '').toLowerCase(), preg = regionDe(vend);
      return (Array.isArray(rows) ? rows : []).filter(u => u.activo !== false && u.id !== vend.id).filter(u => {
        if (preg && regionDe(u) !== preg) return false;
        const uc = String(u.canal || '').toLowerCase();
        return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
      }).map(u => u.id);
    }
    const avisar = async (uid, icono, titulo, detalle, link) => {
      if (!uid) return;
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: uid, icono, titulo, detalle, link }) }); } catch (e) {}
      try { await pushA(sb, uid, { title: icono + ' ' + titulo, body: detalle, url: '/' + link }); } catch (e) {}
    };

    // ---------------- GET ----------------
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      let filas = [];
      if (q.vista === 'cliente') {
        const cod = texto(q.cliente_codigo, 30);
        if (!cod) return json(400, { error: 'Falta el cliente.' });
        filas = await hub('reservas_beneficios?cliente_codigo=eq.' + encodeURIComponent(cod) + '&order=created_at.desc&limit=50');
      } else if (rol === 'proveedor') {
        const empresa = perfil.empresa || perfil.nombre;
        const todas = await hub('reservas_beneficios?order=created_at.desc&limit=500');
        filas = (Array.isArray(todas) ? todas : []).filter(r => coincide(r.proveedor, empresa));
      } else if (q.vista === 'equipo' && perfil.es_supervisor) {
        const vends = await hub('usuarios?rol=eq.ventas&select=id,canal,region,codigo_vendedor');
        const pc = String(perfil.canal || '').toLowerCase(), preg = regionDe(perfil);
        const ids = new Set((Array.isArray(vends) ? vends : []).filter(u => (!preg || regionDe(u) === preg)
          && (!pc || pc === 'ambos' || String(u.canal || '').toLowerCase() === 'ambos' || String(u.canal || '').toLowerCase() === pc)).map(u => u.id));
        const todas = await hub('reservas_beneficios?order=created_at.desc&limit=500');
        filas = (Array.isArray(todas) ? todas : []).filter(r => ids.has(r.vendedor_id));
      } else if (VEN_TODO.includes(rol)) {
        filas = await hub('reservas_beneficios?order=created_at.desc&limit=500');
      } else return json(403, { error: 'No autorizado.' });
      return json(200, { ok: true, reservas: Array.isArray(filas) ? filas : [] });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}

    // ---------------- POST resolver (proveedor) ----------------
    if (b.accion === 'resolver') {
      if (rol !== 'proveedor' && !['desarrollo', 'diseno'].includes(rol)) return json(403, { error: 'Lo aprueba el proveedor desde su portal.' });
      if (!esUuid(b.id) || !['aprobada', 'rechazada'].includes(b.estado)) return json(400, { error: 'Datos incompletos.' });
      const r0 = (await hub('reservas_beneficios?id=eq.' + b.id + '&select=*'))[0];
      if (!r0) return json(404, { error: 'No encontré la reserva.' });
      if (rol === 'proveedor' && !coincide(r0.proveedor, perfil.empresa || perfil.nombre)) return json(403, { error: 'Esa reserva no es de tu marca.' });
      if (r0.estado !== 'pendiente') return json(409, { error: 'Esa reserva ya está ' + (EST_TX[r0.estado] || r0.estado) + '.' });
      const r = await sb('reservas_beneficios?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ estado: b.estado, resuelto_por: perfil.empresa || perfil.nombre || user.email, resuelto_at: new Date().toISOString(), nota: texto(b.nota, 400) }) });
      if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 150) });
      const ok = b.estado === 'aprobada';
      const det = (r0.plan_nombre || 'Beneficio') + ' · ' + (r0.cliente_nombre || r0.cliente_codigo) + ' · ' + fCorta(r0.fecha) + (b.nota ? ' — ' + texto(b.nota, 140) : '');
      await avisar(r0.vendedor_id, ok ? '✅' : '❌', (ok ? 'Aprobaron tu reserva' : 'Rechazaron tu reserva') + ' de ' + (r0.proveedor || 'el proveedor'), det, 'manual-vendedores/clientes.html');
      const vend = (await hub('usuarios?id=eq.' + encodeURIComponent(r0.vendedor_id || '') + '&select=id,canal,region,codigo_vendedor'))[0];
      if (vend) await Promise.all((await supervisoresDe(vend)).map(id => avisar(id, ok ? '✅' : '❌', 'Reserva ' + (ok ? 'aprobada' : 'rechazada') + ' · ' + (r0.vendedor_nombre || ''), det, 'supervisor-reservas.html')));
      return json(200, { ok: true });
    }

    // ---------------- POST cancelar (vendedor) ----------------
    if (b.accion === 'cancelar') {
      if (!esUuid(b.id)) return json(400, { error: 'Falta la reserva.' });
      const r0 = (await hub('reservas_beneficios?id=eq.' + b.id + '&select=*'))[0];
      if (!r0 || r0.vendedor_id !== user.id) return json(403, { error: 'Solo quien la pidió la puede cancelar.' });
      if (r0.estado !== 'pendiente') return json(409, { error: 'Ya está ' + (EST_TX[r0.estado] || r0.estado) + '.' });
      await sb('reservas_beneficios?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'cancelada', resuelto_por: perfil.nombre || null, resuelto_at: new Date().toISOString() }) });
      return json(200, { ok: true });
    }

    // ---------------- POST crear (vendedor) ----------------
    if (!CARGAN.includes(rol)) return json(403, { error: 'Solo los vendedores reservan beneficios.' });
    if (!esUuid(b.plan_id)) return json(400, { error: 'Falta el beneficio.' });
    const fecha = String(b.fecha || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return json(400, { error: 'Elegí la fecha.' });
    if (fecha < hoyAR()) return json(400, { error: 'La fecha ya pasó.' });
    const plan = (await man('checklist_planes?id=eq.' + b.plan_id + '&select=id,nombre,proveedor,activo'))[0];
    if (!plan || plan.activo === false) return json(404, { error: 'Ese beneficio ya no está vigente.' });
    const fila = {
      plan_id: plan.id, plan_nombre: plan.nombre, proveedor: plan.proveedor || null,
      cliente_id: esUuid(b.cliente_id) ? b.cliente_id : null, cliente_codigo: texto(b.cliente_codigo, 30), cliente_nombre: texto(b.cliente_nombre, 160),
      vendedor_id: user.id, vendedor_codigo: texto(perfil.codigo_vendedor, 20), vendedor_nombre: texto(perfil.nombre, 120),
      fecha, estado: 'pendiente',
    };
    if (!fila.cliente_codigo) return json(400, { error: 'Falta el cliente.' });
    const r = await sb('reservas_beneficios', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
    if (!r.ok) return json(502, { error: 'No pude guardar la reserva: ' + (await r.text()).slice(0, 150) });
    const guardada = (await r.json())[0] || {};

    const det = (fila.vendedor_nombre || 'Un vendedor') + ' · ' + (fila.cliente_nombre || fila.cliente_codigo) + ' · ' + fCorta(fecha);
    const provUsers = await hub('usuarios?rol=eq.proveedor&select=id,nombre,empresa,activo');
    const dest = (Array.isArray(provUsers) ? provUsers : []).filter(u => u.activo !== false && coincide(fila.proveedor, u.empresa || u.nombre));
    await Promise.all(dest.map(u => avisar(u.id, '🎟️', 'Pedido de reserva: ' + (fila.plan_nombre || 'beneficio'), det + ' · para aprobar', 'proveedor.html#reservas')));
    await Promise.all((await supervisoresDe(perfil)).map(id => avisar(id, '🎟️', 'Solicitó una visita para un cliente · ' + (fila.vendedor_nombre || ''), (fila.plan_nombre || 'Beneficio') + ' · ' + (fila.cliente_nombre || '') + ' · ' + fCorta(fecha) + ' · esperando al proveedor', 'supervisor-reservas.html')));

    return json(200, { ok: true, reserva: guardada, proveedor_con_portal: dest.length > 0, proveedor: fila.proveedor });
  } catch (e) {
    return json(500, { error: 'Error: ' + (e && e.message || e) });
  }
};
