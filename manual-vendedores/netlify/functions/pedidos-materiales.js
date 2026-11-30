// ============================================================
//  GrandBar Hub · Function · pedidos-materiales  (30/11/2026)
//   Pedido de materiales POP desde la visita del manual (Catálogo de Materiales).
//   Antes se abría un WhatsApp a Josefina; ahora (revisión del manual del 30/11):
//   - POST crear (vendedor): queda guardado y les llega (campanita + push) a Diseño y
//     Desarrollo (Josefina y Nahuel, roles diseno/desarrollo) y a los usuarios del
//     portal del proveedor del material (marca o proveedor del material, mismo nombre).
//   - GET: Diseño/Desarrollo ven todos (últimos 120 días); el proveedor, los que
//     tienen materiales suyos; el vendedor, los suyos (?vista=mias).
//   - POST estado (Diseño/Desarrollo): nuevo → en_preparacion → entregado / cancelado.
//   Tabla pedidos_materiales (Hub) sin políticas: solo se usa desde acá.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const CARGAN = ['ventas', 'mayorista', 'desarrollo', 'diseno'];
const ATIENDEN = ['diseno', 'desarrollo'];
const VEN_TODO = ['diseno', 'desarrollo', 'marketing', 'compras', 'torneo', 'direccion', 'admin'];
const ESTADOS = ['nuevo', 'en_preparacion', 'entregado', 'cancelado'];

const { pushA } = require('./_notificar');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
// Nombre de proveedor para comparar: sin acentos ni "grupo/group/bodega(s)" (igual que acciones-evidencias).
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
    const man = async path => { const r = await fetch(MAN_URL + '/rest/v1/' + path, { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY } }); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,empresa,codigo_vendedor,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();

    // ---------------- GET ----------------
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      const desde = new Date(Date.now() - 120 * 86400000).toISOString();
      let filas;
      if (q.vista === 'mias') {
        filas = await hub('pedidos_materiales?vendedor_id=eq.' + user.id + '&order=created_at.desc&limit=200');
      } else if (rol === 'proveedor') {
        const empresa = perfil.empresa || perfil.nombre;
        const todos = await hub('pedidos_materiales?created_at=gte.' + encodeURIComponent(desde) + '&estado=neq.cancelado&order=created_at.desc&limit=1000');
        filas = (Array.isArray(todos) ? todos : []).filter(p => (p.proveedores || []).some(x => coincide(x, empresa)))
          .map(p => ({ ...p, items: (p.items || []).filter(i => coincide(i.proveedor, empresa) || coincide(i.marca, empresa)) }));
      } else if (VEN_TODO.includes(rol)) {
        filas = await hub('pedidos_materiales?created_at=gte.' + encodeURIComponent(desde) + '&order=created_at.desc&limit=1000');
      } else return json(403, { error: 'No autorizado.' });
      return json(200, { ok: true, pedidos: Array.isArray(filas) ? filas : [], puede_atender: ATIENDEN.includes(rol) });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}

    // ---------------- POST estado ----------------
    if (b.accion === 'estado') {
      if (!ATIENDEN.includes(rol)) return json(403, { error: 'Solo Diseño y Desarrollo cambian el estado.' });
      if (!esUuid(b.id) || !ESTADOS.includes(b.estado)) return json(400, { error: 'Datos incompletos.' });
      const r = await sb('pedidos_materiales?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ estado: b.estado, atendido_por: perfil.nombre || user.email || null, atendido_at: new Date().toISOString(), nota: texto(b.nota, 400) }) });
      if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 150) });
      return json(200, { ok: true });
    }

    // ---------------- POST crear (vendedor) ----------------
    if (!CARGAN.includes(rol)) return json(403, { error: 'Solo los vendedores piden materiales.' });
    const crudos = (Array.isArray(b.items) ? b.items : []).slice(0, 40)
      .map(i => ({ nombre: texto(i && i.nombre, 160), cantidad: Math.max(1, Math.min(9999, Math.round(Number(i && i.cantidad) || 1))), material_id: esUuid(i && i.material_id) ? i.material_id : null }))
      .filter(i => i.nombre);
    if (!crudos.length) return json(400, { error: 'Agregá al menos un material.' });

    // Proveedor y marca de cada material del catálogo (los escritos a mano no tienen).
    const ids = [...new Set(crudos.map(i => i.material_id).filter(Boolean))];
    let mats = [], provs = [], marcas = [];
    if (ids.length) {
      mats = await man('materials?id=in.(' + ids.join(',') + ')&select=id,name,supplier_id,brand_id');
      const pIds = [...new Set(mats.map(m => m.supplier_id).filter(esUuid))];
      const bIds = [...new Set(mats.map(m => m.brand_id).filter(esUuid))];
      if (pIds.length) provs = await man('proveedores?id=in.(' + pIds.join(',') + ')&select=id,nombre');
      if (bIds.length) marcas = await man('brands?id=in.(' + bIds.join(',') + ')&select=id,name');
    }
    const provDe = {}, marcaDe = {};
    (Array.isArray(provs) ? provs : []).forEach(p => { provDe[p.id] = p.nombre; });
    (Array.isArray(marcas) ? marcas : []).forEach(m => { marcaDe[m.id] = m.name; });
    const matDe = {}; (Array.isArray(mats) ? mats : []).forEach(m => { matDe[m.id] = m; });
    const items = crudos.map(i => {
      const m = i.material_id ? matDe[i.material_id] : null;
      return { ...i, proveedor: m ? (provDe[m.supplier_id] || null) : null, marca: m ? (marcaDe[m.brand_id] || null) : null };
    });

    // Usuarios del portal de esos proveedores (por el nombre del proveedor o de la marca).
    const provUsers = (await hub('usuarios?rol=eq.proveedor&select=id,nombre,empresa,activo')) || [];
    const destProv = (Array.isArray(provUsers) ? provUsers : []).filter(u => u.activo !== false)
      .filter(u => items.some(i => coincide(i.proveedor, u.empresa || u.nombre) || coincide(i.marca, u.empresa || u.nombre)));
    const proveedores = [...new Set(items.map(i => i.proveedor || i.marca).filter(Boolean))];

    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha_requerida || '')) ? b.fecha_requerida : null;
    const fila = {
      vendedor_id: user.id, vendedor_codigo: texto(perfil.codigo_vendedor, 20), vendedor_nombre: texto(perfil.nombre, 120),
      cliente_codigo: texto(b.cliente_codigo, 30), cliente_nombre: texto(b.cliente_nombre, 160), cliente_tipo: texto(b.cliente_tipo, 40),
      fecha_requerida: fecha, observaciones: texto(b.observaciones, 500), items, proveedores,
    };
    const r = await sb('pedidos_materiales', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
    if (!r.ok) return json(502, { error: 'No pude guardar el pedido: ' + (await r.text()).slice(0, 150) });
    const guardado = (await r.json())[0] || {};

    // Avisos: Diseño y Desarrollo, y el proveedor (solo con sus materiales).
    const resumen = items.map(i => i.cantidad + ' × ' + i.nombre).join(', ');
    const equipo = await hub('usuarios?rol=in.(diseno,desarrollo)&select=id,rol,activo');
    const avisar = async (uid, titulo, detalle, link) => {
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: uid, icono: '📦', titulo, detalle, link }) }); } catch (e) {}
      try { await pushA(sb, uid, { title: '📦 ' + titulo, body: detalle, url: '/' + link }); } catch (e) {}
    };
    const quien = (fila.vendedor_nombre || 'Un vendedor') + ' · ' + (fila.cliente_nombre || fila.cliente_codigo || 'cliente');
    await Promise.all((Array.isArray(equipo) ? equipo : []).filter(u => u.activo !== false).map(u =>
      avisar(u.id, 'Pedido de materiales · ' + (fila.cliente_nombre || ''), quien + ': ' + resumen.slice(0, 200), (u.rol === 'diseno' ? 'panel-diseno.html' : 'panel-desarrollo.html') + '#materiales')));
    await Promise.all(destProv.map(u => {
      const suyos = items.filter(i => coincide(i.proveedor, u.empresa || u.nombre) || coincide(i.marca, u.empresa || u.nombre));
      return avisar(u.id, 'Pedido de materiales de tu marca', quien + ': ' + suyos.map(i => i.cantidad + ' × ' + i.nombre).join(', ').slice(0, 200), 'proveedor.html#pedidos-materiales');
    }));

    return json(200, { ok: true, id: guardado.id, proveedores: [...new Set(destProv.map(u => u.empresa || u.nombre))] });
  } catch (e) {
    return json(500, { error: 'Error: ' + (e && e.message || e) });
  }
};
