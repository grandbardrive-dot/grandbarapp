// ============================================================
//  GrandBar Hub · Function · partner-pedidos  (30/11/2026)
//   Pedidos de acción a partners (manual de discos > ACUERDOS CON PARTNERS).
//   Desde el 30/11 los aprueban el supervisor Y la marca; si cualquiera de los
//   dos no aprueba, no sale. La tabla partner_pedidos está en la base del
//   Manual: un trigger calcula el estado final con sup_estado + prov_estado y
//   decide qué marca tiene que aprobar (prov_empresa):
//     Campari → Campari · Pernod Ricard → Pernod Ricard · Diageo → Grupo Peñaflor
//     (lo distribuye) · "Otra marca" → solo el supervisor.
//
//   GET                       (proveedor) pedidos de su marca, últimos 180 días.
//   POST accion=resolver      (proveedor) { id, decision: 'aprobado'|'rechazado', nota }
//   POST accion=nuevo         (vendedor, recién enviado) { id } → avisa a la marca y al supervisor.
//   POST accion=decidio       (supervisor, después de decidir) { id } → avisa al vendedor
//                             si ya quedó resuelto y a la marca si ahora le toca a ella.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const { pushA } = require('./_notificar');
const { regionDe } = require('./_equipo.js');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
// Nombre de empresa para comparar: sin acentos ni "grupo/group/bodega(s)" (igual que pedidos-materiales).
const nrmProv = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(grupo|group|bodegas?|s\.?a\.?)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const coincide = (a, b) => { const x = nrmProv(a), y = nrmProv(b); return x.length >= 4 && y.length >= 4 && (x === y || x.includes(y) || y.includes(x)); };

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
    const man = (path, opts = {}) => fetch(MAN_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const manGet = async path => { const r = await man(path); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=id,nombre,rol,empresa,codigo_vendedor,canal,region,es_supervisor,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();
    const empresa = perfil.empresa || perfil.nombre || '';

    const avisar = async (uid, icono, titulo, detalle, link) => {
      if (!uid) return;
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: uid, icono, titulo, detalle, link }) }); } catch (e) {}
      try { await pushA(sb, uid, { title: icono + ' ' + titulo, body: detalle, url: '/' + link }); } catch (e) {}
    };
    // Vendedor del pedido en el Portal (por su código) y sus supervisores (misma región y canal).
    const vendedorHub = async p => (p.vendedor_codigo
      ? (await hub('usuarios?codigo_vendedor=eq.' + encodeURIComponent(p.vendedor_codigo) + '&select=id,canal,region,codigo_vendedor,activo'))[0]
      : null) || null;
    const supervisoresDe = async vend => {
      if (!vend) return [];
      const rows = await hub('usuarios?es_supervisor=eq.true&select=id,canal,region,codigo_vendedor,activo');
      const pc = String(vend.canal || '').toLowerCase(), preg = regionDe(vend);
      return (Array.isArray(rows) ? rows : []).filter(u => u.activo !== false && u.id !== vend.id).filter(u => {
        if (preg && regionDe(u) !== preg) return false;
        const uc = String(u.canal || '').toLowerCase();
        return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
      }).map(u => u.id);
    };
    const usuariosMarca = async prov => {
      if (!prov) return [];
      const us = await hub('usuarios?rol=eq.proveedor&select=id,nombre,empresa,activo');
      return (Array.isArray(us) ? us : []).filter(u => u.activo !== false && coincide(prov, u.empresa || u.nombre)).map(u => u.id);
    };
    const resumen = p => (p.cliente_nombre || 'Cliente') + ' · ' + (p.necesita || '').slice(0, 140);

    // ---------------- GET (proveedor) ----------------
    if (event.httpMethod === 'GET') {
      if (rol !== 'proveedor') return json(403, { error: 'No autorizado.' });
      const desde = new Date(Date.now() - 180 * 86400000).toISOString();
      const filas = await manGet('partner_pedidos?prov_requerido=eq.true&created_at=gte.' + encodeURIComponent(desde) + '&order=created_at.desc&limit=500'
        + '&select=id,cliente_nombre,vendedor_nombre,marca,necesita,volumen,preferidas,fee,notas,estado,sup_estado,prov_empresa,prov_estado,prov_por,prov_at,nota_proveedor,created_at');
      const mias = (Array.isArray(filas) ? filas : []).filter(p => coincide(p.prov_empresa, empresa));
      return json(200, { ok: true, pedidos: mias });
    }
    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}
    if (!esUuid(b.id)) return json(400, { error: 'Falta el pedido.' });
    const p = (await manGet('partner_pedidos?id=eq.' + b.id + '&select=*'))[0];
    if (!p) return json(404, { error: 'No encontré ese pedido.' });

    // ---------------- POST resolver (proveedor) ----------------
    if (b.accion === 'resolver') {
      if (rol !== 'proveedor' || !p.prov_requerido || !coincide(p.prov_empresa, empresa)) return json(403, { error: 'Este pedido no es de tu marca.' });
      if (!['aprobado', 'rechazado'].includes(b.decision)) return json(400, { error: 'Decisión inválida.' });
      if (p.prov_estado !== 'pendiente') return json(409, { error: 'Este pedido ya estaba resuelto.' });
      const r = await man('partner_pedidos?id=eq.' + p.id + '&prov_estado=eq.pendiente', { method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ prov_estado: b.decision, prov_por: texto(perfil.nombre || empresa, 120), prov_at: new Date().toISOString(), nota_proveedor: texto(b.nota, 400) }) });
      const out = r.ok ? (await r.json())[0] : null;
      if (!out) return json(502, { error: 'No pude guardar la decisión.' });
      const ok = b.decision === 'aprobado';
      const vend = await vendedorHub(out);
      const det = resumen(out) + (out.estado === 'pendiente' ? ' · falta el supervisor' : '');
      if (out.estado !== 'pendiente' && vend) await avisar(vend.id, out.estado === 'aprobado' ? '✅' : '❌',
        (out.estado === 'aprobado' ? 'Aprobaron tu pedido de acción de ' : 'No aprobaron tu pedido de acción de ') + (out.marca || 'la marca'),
        resumen(out) + (out.nota_proveedor ? ' · “' + out.nota_proveedor + '”' : ''), 'manual-vendedores/clientes.html');
      await Promise.all((await supervisoresDe(vend)).map(id => avisar(id, ok ? '✅' : '❌',
        (out.marca || 'La marca') + (ok ? ' aprobó' : ' no aprobó') + ' un pedido de acción', det, 'supervisor-pedidos.html')));
      return json(200, { ok: true, estado: out.estado, prov_estado: out.prov_estado });
    }

    // ---------------- POST nuevo (vendedor) ----------------
    if (b.accion === 'nuevo') {
      if (Date.now() - new Date(p.created_at).getTime() > 30 * 60000) return json(200, { ok: true, avisado: false });
      const vend = await vendedorHub(p);
      if (!vend || vend.id !== perfil.id) return json(403, { error: 'Este pedido no es tuyo.' });
      const det = resumen(p) + ' · lo pide ' + (p.vendedor_nombre || 'un vendedor');
      await Promise.all((await supervisoresDe(vend)).map(id => avisar(id, '📨', 'Pedido de acción para validar · ' + (p.marca || ''), det, 'supervisor-pedidos.html')));
      if (p.prov_requerido) await Promise.all((await usuariosMarca(p.prov_empresa)).map(id =>
        avisar(id, '📨', 'Pedido de acción de un boliche para aprobar', (p.marca ? p.marca + ' · ' : '') + det, 'proveedor.html#pedidos-accion')));
      return json(200, { ok: true, avisado: true });
    }

    // ---------------- POST decidio (supervisor) ----------------
    if (b.accion === 'decidio') {
      if (!perfil.es_supervisor && !['desarrollo', 'direccion', 'admin'].includes(rol)) return json(403, { error: 'No autorizado.' });
      const vend = await vendedorHub(p);
      if (p.estado !== 'pendiente' && vend) await avisar(vend.id, p.estado === 'aprobado' ? '✅' : '❌',
        (p.estado === 'aprobado' ? 'Aprobaron tu pedido de acción de ' : 'No aprobaron tu pedido de acción de ') + (p.marca || 'la marca'),
        resumen(p) + (p.nota_supervisor ? ' · “' + p.nota_supervisor + '”' : ''), 'manual-vendedores/clientes.html');
      return json(200, { ok: true });
    }
    return json(400, { error: 'Acción inválida.' });
  } catch (e) {
    return json(500, { error: 'Error: ' + (e && e.message || e) });
  }
};
