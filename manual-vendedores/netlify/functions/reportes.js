// ============================================================
//  GrandBar Hub · Function · reportes
//   Cualquier usuario CARGA reportes para Dirección.
//   Fernando (direccion/admin/duenio) los revisa: aprueba /
//   pide cambios / rechaza y deja una DEVOLUCIÓN.
//   Tabla `reportes` en el Hub. Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const DIR_ROLES = ['direccion', 'admin', 'duenio'];
const ESTADOS = ['pendiente', 'aprobado', 'rechazado', 'revision'];
const { pushA } = require('./_notificar');
const { miraDireccion } = require('./_ver-direccion');   // Sebastián: panel de Dirección solo para mirar (01/12/2026)

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }

// Rótulo del área con nombres legibles (17/11/2026): antes quedaba "Torneo", "Diseno" o "Ventas San_luis ON".
const NOMBRE_ROL = { torneo: 'Trade Marketing', diseno: 'Diseño', desarrollo: 'Desarrollo', compras: 'Compras', marketing: 'Marketing',
  tesoreria: 'Tesorería', administracion: 'Administración', equipo_admin: 'Administración', deposito: 'Depósito', kaf: 'KAF',
  mayorista: 'Tienda mayorista', reclamos: 'Reclamos', direccion: 'Dirección', admin: 'Dirección', duenio: 'Dirección' };
function areaDe(perfil) {
  const canal = String(perfil.canal || '').toUpperCase();
  const r0 = String(perfil.region || '').toLowerCase();
  const reg = r0 === 'san_luis' ? 'San Luis' : r0 ? r0.charAt(0).toUpperCase() + r0.slice(1) : '';
  const rol = String(perfil.rol || '').toLowerCase();
  if (rol && rol !== 'ventas') {
    return NOMBRE_ROL[rol] || (rol.charAt(0).toUpperCase() + rol.slice(1));
  }
  return ['Ventas', reg, canal].filter(Boolean).join(' ');
}

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const sb = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', ...(opts.headers || {}) } });

    const perfil = (await (await sb('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,canal,region,es_supervisor')).json())[0] || {};
    const isDir = DIR_ROLES.includes(String(perfil.rol || '').toLowerCase());

    // ---------- POST ----------
    if (event.httpMethod === 'POST') {
      let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}

      if (b.accion === 'crear') {
        if (!b.titulo) return json(400, { error: 'Falta el título del reporte.' });
        if (!b.contenido && !b.enlace) return json(400, { error: 'Escribí el reporte o pegá un enlace.' });
        const fila = {
          usuario_id: user.id, autor_nombre: perfil.nombre || user.email, area: areaDe(perfil),
          tipo: ['diario', 'semanal', 'mensual', 'puntual'].includes(b.tipo) ? b.tipo : 'diario',
          periodo: b.periodo || null, titulo: b.titulo, contenido: b.contenido || null, enlace: b.enlace || null,
          estado: 'pendiente',
        };
        const r = await sb('reportes', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
        if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 160) });
        // Avisar a Dirección (campanita + push)
        try {
          const dirs = await (await sb('usuarios?rol=in.(' + DIR_ROLES.join(',') + ')&select=id')).json();
          for (const dd of (Array.isArray(dirs) ? dirs : [])) {
            await pushA(sb, dd.id, { title: '📥 ' + (fila.autor_nombre || 'Un usuario') + ' te envió un reporte', body: fila.titulo, url: '/reportes.html', tag: 'rep-new' });
          }
        } catch (e) {}
        return json(200, { ok: true, reporte: (await r.json())[0] });
      }

      if (b.accion === 'reenviar' && b.id) {
        if (!isDir) return json(403, { error: 'Solo Dirección puede reenviar.' });
        const destinos = Array.isArray(b.destinos) ? [...new Set(b.destinos.map(String).filter(Boolean))] : [];
        if (!destinos.length) return json(400, { error: 'Elegí al menos un destinatario.' });
        const orig = (await (await sb('reportes?id=eq.' + encodeURIComponent(b.id) + '&select=*')).json())[0];
        if (!orig) return json(404, { error: 'No existe el reporte.' });
        const quien = perfil.nombre || 'Dirección';
        const nota = '↪ Reenviado por ' + quien + (b.nota ? ': ' + b.nota : '') + '. Reporte original de ' + (orig.autor_nombre || '—') + '.';
        const filas = destinos
          .filter((d) => d !== String(orig.usuario_id))
          .map((d) => ({
            usuario_id: d, autor_nombre: orig.autor_nombre, area: orig.area, tipo: orig.tipo,
            periodo: orig.periodo, titulo: '↪ ' + orig.titulo, contenido: orig.contenido, enlace: orig.enlace,
            estado: 'aprobado', devolucion: nota, revisado_por: user.id, revisado_por_nombre: quien, revisado_at: new Date().toISOString(),
          }));
        if (!filas.length) return json(400, { error: 'El único destinatario elegido es el autor del reporte.' });
        const r = await sb('reportes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(filas) });
        if (!r.ok) return json(502, { error: 'No pude reenviar: ' + (await r.text()).slice(0, 160) });
        return json(200, { ok: true, enviados: filas.length });
      }

      if (b.accion === 'revisar' && b.id) {
        if (!isDir) return json(403, { error: 'Solo Dirección puede revisar.' });
        const est = String(b.estado || '');
        if (!ESTADOS.includes(est)) return json(400, { error: 'Estado inválido.' });
        const patch = { estado: est, devolucion: b.devolucion || null, revisado_por: user.id, revisado_por_nombre: perfil.nombre || user.email, revisado_at: new Date().toISOString() };
        const up = await sb('reportes?id=eq.' + encodeURIComponent(b.id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
        const rep = up.ok ? ((await up.json()) || [])[0] : null;
        // Avisarle al autor que tiene la devolución (19/10/2026: antes no se enteraba).
        if (rep && rep.usuario_id && String(rep.usuario_id) !== String(user.id)) {
          const txt = { aprobado: ['✅', 'aprobó'], revision: ['↺', 'te pidió cambios en'], rechazado: ['✕', 'rechazó'] }[est];
          if (txt) {
            try {
              await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
                destinatario_id: rep.usuario_id, icono: txt[0], titulo: (perfil.nombre || 'Dirección') + ' ' + txt[1] + ' tu reporte',
                detalle: String(rep.titulo || '').slice(0, 140) + (b.devolucion ? ' · ' + String(b.devolucion).slice(0, 140) : ''),
                link: '/mis-reportes.html', ref: 'rep-rev-' + rep.id + '-' + Date.now() }) });
            } catch (e) {}
          }
        }
        return json(200, { ok: true });
      }

      if (b.accion === 'borrar' && b.id) {
        const cur = (await (await sb('reportes?id=eq.' + encodeURIComponent(b.id) + '&select=usuario_id,estado')).json())[0];
        if (!cur) return json(404, { error: 'No existe.' });
        const esMio = String(cur.usuario_id) === String(user.id);
        if (!isDir && !(esMio && cur.estado === 'pendiente')) return json(403, { error: 'No autorizado.' });
        await sb('reportes?id=eq.' + encodeURIComponent(b.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        return json(200, { ok: true });
      }
      return json(400, { error: 'Acción inválida' });
    }

    // ---------- GET ----------
    const qp = event.queryStringParameters || {};

    // Lista de usuarios para reenviar (solo Dirección)
    if (qp.usuarios) {
      if (!isDir) return json(403, { error: 'Solo Dirección.' });
      const rows = await (await sb('usuarios?select=id,nombre,rol,canal,region,es_supervisor,activo&order=nombre.asc&limit=1000')).json();
      // Solo gente de la empresa con acceso: sin proveedores ni clientes (son externos) ni
      // cuentas dadas de baja (19/10/2026).
      const arr = (Array.isArray(rows) ? rows : [])
        .filter((u) => String(u.id) !== String(user.id) && u.activo !== false && !['proveedor', 'cliente'].includes(String(u.rol || '').toLowerCase()))
        .map(({ activo, ...u }) => u);
      return json(200, { usuarios: arr });
    }

    // Vista Dirección: todos los reportes. Sebastián la ve solo para mirar (solo_mira: la pantalla
    // no muestra aprobar, reenviar ni IA, y los POST de revisar/reenviar siguen exigiendo Dirección).
    const mira = !isDir && miraDireccion(user.email);
    if (qp.admin) {
      if (!isDir && !mira) return json(403, { error: 'Solo Dirección.' });
      let path = 'reportes?select=*&order=created_at.desc&limit=500';
      if (qp.estado && ESTADOS.includes(qp.estado)) path += '&estado=eq.' + qp.estado;
      const rl = await sb(path);
      if (!rl.ok) throw new Error('No se pudieron leer los reportes.');
      const rows = await rl.json();
      // Las copias que Dirección reenvía ("↪ …") son de quien las recibe: no son reportes
      // nuevos y no se cuentan (antes el único "Aprobado" era un reenvío de Fernando).
      const arr = (Array.isArray(rows) ? rows : []).filter((r) => !/^↪/.test(String(r.titulo || '')));
      const cont = { total: arr.length, pendiente: 0, aprobado: 0, rechazado: 0, revision: 0 };
      arr.forEach(r => { if (cont[r.estado] !== undefined) cont[r.estado]++; });
      return json(200, { reportes: arr, conteo: cont, es_direccion: true, solo_mira: mira });
    }

    // Vista usuario: mis reportes
    const rows = await (await sb('reportes?usuario_id=eq.' + encodeURIComponent(user.id) + '&select=*&order=created_at.desc&limit=200')).json();
    return json(200, { reportes: Array.isArray(rows) ? rows : [], es_direccion: isDir, nombre: perfil.nombre || user.email });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('reportes', module.exports.handler);
