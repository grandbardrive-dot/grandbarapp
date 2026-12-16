// ============================================================
//  GrandBar Hub · Function · procesos  (16/12/2026)
//   "Mi día" del Agente de Procesos para los puestos administrativos.
//   Lee el catálogo del puesto (procesos_tareas) + lo cumplido hoy
//   (procesos_cumplimiento) y deja marcar una tarea o subir su comprobante.
//   Rol → puesto: facturacion→facturacion (Andrea). Los jefes miran con ?puesto=.
//   Comprobantes en el bucket privado acciones-evidencias (carpeta procesos/).
//   Env: HUB_SERVICE_ROLE.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const BUCKET = 'acciones-evidencias';
const MAX_BYTES = 6 * 1024 * 1024;
const ROL_PUESTO = { facturacion: 'facturacion' };
const VE_TODO = ['administracion', 'direccion', 'admin', 'duenio', 'desarrollo', 'diseno', 'equipo_admin'];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const extDe = (mime, fn) => { const m = String(fn || '').match(/\.([a-z0-9]{1,5})$/i); if (m) return m[1].toLowerCase(); return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[String(mime || '').split(';')[0]]) || 'bin'; };

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida. Volvé a entrar al portal.' });
    const user = await uRes.json();

    const cab = (extra) => Object.assign({ apikey: srole, Authorization: 'Bearer ' + srole }, extra || {});
    const sb = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: cab(Object.assign({ 'Content-Type': 'application/json' }, o.headers || {})) }));
    const st = (p, o = {}) => fetch(HUB_URL + '/storage/v1/' + p, Object.assign({}, o, { headers: cab(o.headers) }));
    const hub = async p => { const r = await sb(p); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();
    const puestoPropio = ROL_PUESTO[rol] || null;
    const qp = event.queryStringParameters || {};
    const puestoVer = puestoPropio || (VE_TODO.includes(rol) ? String(qp.puesto || 'facturacion').slice(0, 40) : null);
    if (!puestoVer) return json(403, { error: 'No autorizado.' });
    const fecha = hoyAR();

    async function dia(usuarioId, puesto) {
      const tareas = await hub('procesos_tareas?puesto=eq.' + encodeURIComponent(puesto) + '&activa=eq.true&select=id,clave,nombre,detalle,frecuencia,horarios,verificacion,fuente,orden&order=orden.asc');
      const cumpl = await hub('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(usuarioId) + '&fecha=eq.' + fecha + '&select=tarea_id,estado,verificado_por,comprobante_url,comprobante_nombre,detalle,hecho_at');
      const cmap = {}; (Array.isArray(cumpl) ? cumpl : []).forEach(c => { cmap[c.tarea_id] = c; });
      const paths = []; (Array.isArray(cumpl) ? cumpl : []).forEach(c => { if (c.comprobante_url && !/^https?:/i.test(c.comprobante_url)) paths.push(c.comprobante_url); });
      const firm = {};
      if (paths.length) { const r = await st('object/sign/' + BUCKET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600, paths }) }); const l = r.ok ? await r.json() : []; (Array.isArray(l) ? l : []).forEach(x => { if (x && x.signedURL) firm[x.path] = HUB_URL + '/storage/v1' + x.signedURL; }); }
      return (Array.isArray(tareas) ? tareas : []).map(t => { const c = cmap[t.id] || {}; let url = c.comprobante_url; if (url && !/^https?:/i.test(url)) url = firm[url] || null;
        return { id: t.id, clave: t.clave, nombre: t.nombre, detalle: t.detalle, frecuencia: t.frecuencia, horarios: t.horarios || [], verificacion: t.verificacion, fuente: t.fuente || null, estado: c.estado || 'pendiente', verificado_por: c.verificado_por || null, comprobante_url: url || null, comprobante_nombre: c.comprobante_nombre || null, detalle: c.detalle || null, hecho_at: c.hecho_at || null }; });
    }

    if (event.httpMethod === 'GET') {
      // Panel de jefes: todo el equipo de un puesto, con su avance de hoy
      if (qp.equipo && VE_TODO.includes(rol)) {
        const roles = Object.keys(ROL_PUESTO).filter(r => ROL_PUESTO[r] === puestoVer);
        const filtro = roles.length ? ('rol=in.(' + roles.map(encodeURIComponent).join(',') + ')') : 'rol=eq.__none__';
        const gente = await hub('usuarios?' + filtro + '&activo=neq.false&select=id,nombre&order=nombre.asc');
        const equipo = [];
        for (const g of (Array.isArray(gente) ? gente : [])) equipo.push({ usuario_id: g.id, nombre: g.nombre || '—', tareas: await dia(g.id, puestoVer) });
        return json(200, { fecha, puesto: puestoVer, soloLectura: true, equipo });
      }
      const uid = (VE_TODO.includes(rol) && qp.usuario && esUuid(qp.usuario)) ? qp.usuario : user.id;
      const tareas = await dia(uid, puestoVer);
      return json(200, { fecha, puesto: puestoVer, nombre: perfil.nombre, soloLectura: !puestoPropio, tareas });
    }

    if (event.httpMethod === 'POST') {
      if (!puestoPropio) return json(403, { error: 'Solo el dueño del puesto puede cargar sus tareas.' });
      let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (_) {}
      if (!esUuid(b.tarea_id)) return json(400, { error: 'Falta la tarea.' });
      const t = (await hub('procesos_tareas?id=eq.' + b.tarea_id + '&puesto=eq.' + encodeURIComponent(puestoPropio) + '&select=id,clave'))[0];
      if (!t) return json(404, { error: 'Esa tarea no existe en tu puesto.' });

      if (b.accion === 'descumplir') {
        await sb('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(user.id) + '&tarea_id=eq.' + b.tarea_id + '&fecha=eq.' + fecha, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        return json(200, { ok: true });
      }
      if (b.accion !== 'cumplir') return json(400, { error: 'Acción inválida.' });

      let compUrl = null, compNom = null;
      if (b.file_base64) {
        const m = /^data:([^;]+);base64,(.+)$/.exec(String(b.file_base64));
        const mime = (b.mime || (m ? m[1] : 'application/octet-stream')).split(';')[0];
        const data = m ? m[2] : String(b.file_base64).replace(/^data:[^,]*,/, '');
        let buf; try { buf = Buffer.from(data, 'base64'); } catch (_) { buf = null; }
        if (!buf || !buf.length || buf.length > MAX_BYTES) return json(413, { error: 'Comprobante inválido o muy grande (máx 6 MB).' });
        const path = 'procesos/' + encodeURIComponent(puestoPropio) + '/' + fecha + '/' + t.clave + '-' + Date.now() + '.' + extDe(mime, b.filename);
        const up = await st('object/' + BUCKET + '/' + path, { method: 'POST', headers: { 'Content-Type': mime, 'x-upsert': 'true' }, body: buf });
        if (!up.ok) return json(502, { error: 'No se pudo subir el comprobante.' });
        compUrl = path; compNom = b.filename ? String(b.filename).slice(0, 100) : 'comprobante';
      }
      const row = { usuario_id: user.id, puesto: puestoPropio, tarea_id: t.id, clave: t.clave, fecha, estado: 'hecha', verificado_por: compUrl ? 'ia' : 'persona', comprobante_url: compUrl, comprobante_nombre: compNom, hecho_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      const r = await sb('procesos_cumplimiento?on_conflict=usuario_id,tarea_id,fecha', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar: ' + (await r.text()).slice(0, 150) });
      return json(200, { ok: true, comprobante_url: compUrl });
    }
    return json(405, { error: 'Método no permitido.' });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('procesos', module.exports.handler); } catch (e) {}
