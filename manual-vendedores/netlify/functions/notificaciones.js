// ============================================================
//  GrandBar Hub · Function · notificaciones (Dirección)
//   Junta lo que le compete a Fernando: reportes nuevos,
//   respuestas a sus reuniones, y novedades de la app.
//   Solo rol direccion/admin/duenio. Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const DIR_ROLES = ['direccion', 'admin', 'duenio'];

// Novedades de la app (agregá nuevas arriba con su fecha).
// (17/11/2026) Se sacaron los 3 anuncios del 18/08 ("Nuevo: Agenda", "Nuevo: Reportes", "Tu Panel de
// Dirección"): quedaban fijos en la campanita de Fernando.
const NOVEDADES = [];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const H = { apikey: srole, Authorization: 'Bearer ' + srole };
    const sb = (path) => fetch(HUB_URL + '/rest/v1/' + path, { headers: H });
    const uid = encodeURIComponent(user.id);

    // ---- Hasta dónde vio la campanita (03/12/2026) ----
    // Pedido del usuario: "una vez que la toque y la vea se marque como vista", y que la campanita
    // no vuelva a salir hasta que haya algo nuevo. Antes se guardaba solo en el navegador: en otro
    // aparato, o si en ese navegador entraba otra cuenta, los avisos viejos volvían a contar.
    // Ahora queda en la base (notif_visto, una fila por usuario, solo clave de servicio):
    //   visto_hasta = fecha del aviso más nuevo que vio; extras = los pendientes del panel que ya vio
    //   (los de Luciana, que no tienen fecha: se reconocen por el texto).
    const leerVisto = async () => {
      try {
        const r = await sb('notif_visto?user_id=eq.' + uid + '&select=visto_hasta,extras');
        if (!r.ok) return null;
        const f = (await r.json())[0];
        return f ? { hasta: f.visto_hasta || null, extras: f.extras || [] } : null;
      } catch (e) { return null; }
    };

    if (event.httpMethod === 'POST') {
      let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}
      const previo = await leerVisto();
      let hasta = previo ? previo.hasta : null;
      const t = b.hasta ? Date.parse(b.hasta) : NaN;
      if (!isNaN(t)) {
        // Nunca más adelante que ahora (un reloj adelantado taparía avisos que todavía no llegaron),
        // y nunca hacia atrás (otro aparato pudo haber visto algo más nuevo).
        const nuevo = t > Date.now() + 60000 ? new Date().toISOString() : String(b.hasta);
        if (!hasta || Date.parse(hasta) < Date.parse(nuevo)) hasta = nuevo;
      }
      const fila = { user_id: user.id, visto_hasta: hasta, updated_at: new Date().toISOString() };
      if (Array.isArray(b.extras)) fila.extras = b.extras.slice(0, 30).map(s => String(s).slice(0, 300));
      const w = await fetch(HUB_URL + '/rest/v1/notif_visto?on_conflict=user_id', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, H),
        body: JSON.stringify(fila),
      });
      if (!w.ok) return json(500, { error: 'No se pudo guardar (' + w.status + ')' });
      // Los avisos guardados quedan como leídos (la columna existía pero nadie la usaba).
      if (hasta) {
        try {
          await fetch(HUB_URL + '/rest/v1/notificaciones?destinatario_id=eq.' + uid + '&created_at=lte.' + encodeURIComponent(hasta) + '&or=(leida.is.null,leida.eq.false)', {
            method: 'PATCH',
            headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }, H),
            body: JSON.stringify({ leida: true }),
          });
        } catch (e) {}
      }
      return json(200, { ok: true, visto: { hasta, extras: fila.extras || (previo ? previo.extras : []) } });
    }

    const perfil = (await (await sb('usuarios?id=eq.' + uid + '&select=rol')).json())[0] || {};
    const isDir = DIR_ROLES.includes(String(perfil.rol || '').toLowerCase());
    const visto = await leerVisto();

    const notifs = [];

    // 0) Notificaciones propias (tabla) — para CUALQUIER usuario
    try {
      const rows = await (await sb('notificaciones?destinatario_id=eq.' + encodeURIComponent(user.id) + '&select=*&order=created_at.desc&limit=60')).json();
      (Array.isArray(rows) ? rows : []).forEach(r => notifs.push({
        id: 'nt-' + r.id, icon: r.icono || '🔔', tipo: 'evento',
        titulo: r.titulo, detalle: r.detalle || '', ts: r.created_at, link: r.link || '#',
      }));
    } catch (e) {}

    // El resto (agregados) es sólo para Dirección
    if (!isDir) {
      notifs.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
      return json(200, { notificaciones: notifs.slice(0, 60), visto });
    }

    // 1) Reportes pendientes de revisar
    try {
      const reps = await (await sb('reportes?estado=eq.pendiente&select=id,autor_nombre,titulo,area,created_at&order=created_at.desc&limit=40')).json();
      (Array.isArray(reps) ? reps : []).forEach(r => notifs.push({
        id: 'rep-' + r.id, icon: '📥', tipo: 'reporte',
        titulo: (r.autor_nombre || 'Un usuario') + ' te envió un reporte',
        detalle: (r.titulo || '') + (r.area ? ' · ' + r.area : ''),
        ts: r.created_at, link: 'reportes.html',
      }));
    } catch (e) {}

    // 2) Respuestas a sus reuniones: ya no se arman acá (19/10/2026). Esta consulta traía
    //    las de TODAS las reuniones de la empresa, sin mirar quién las creó, y con la fecha
    //    de la reunión en vez de la de la respuesta. reuniones.js le guarda a quien creó la
    //    reunión un aviso en la tabla notificaciones cada vez que alguien confirma o dice que
    //    no puede, y ese aviso ya sale en el punto 0.

    // 3) Novedades de la app
    NOVEDADES.forEach(n => notifs.push({ ...n, tipo: 'novedad' }));

    notifs.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
    return json(200, { notificaciones: notifs.slice(0, 60), visto });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('notificaciones', module.exports.handler);
