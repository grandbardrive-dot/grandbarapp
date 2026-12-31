// ============================================================
//  GrandBar Hub · Function · ejecuciones  (26/11/2026)
//   Plan de puntos por ejecución (exhibiciones, barras, punteras, etc.).
//   El vendedor arma la ejecución en el cliente, saca la foto y la carga;
//   Juan Pablo Sepúlveda (Trade, rol 'torneo') la valida (aprobar / pedir
//   rehacer / rechazar). Las aprobadas suman puntos → billetera del vendedor →
//   se convierten en plata (valor del punto configurable).
//   Arranca con Campari. Catálogo editable (ejecuciones_tipos).
//
//   Tablas (HUB): ejecuciones_tipos, ejecuciones, ejecuciones_config.
//   Fotos en el bucket privado acciones-evidencias, carpeta ejec/.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const BUCKET = 'acciones-evidencias';
const PREF = 'ejec/';
const MAX_FOTOS = 3, MAX_BYTES = 3 * 1024 * 1024;
// Video de una ejecución (28/12/2026): el celular lo sube directo a la carpeta privada con un permiso
// de un solo uso, porque un pedido a la función no puede pasar los 6 MB.
const MAX_VIDEO = 50 * 1024 * 1024;
const VIDEO_EXT = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' };
// Presentaciones: fotos y videos por ejecución (en el deck van pasando en la misma filmina).
const MAX_MEDIOS_PRES = 12;
const TIPOS_PRES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' };

const CARGAN = ['ventas', 'mayorista', 'desarrollo', 'diseno'];
const KAF = ['kaf'];
const VALIDAN = ['torneo', 'desarrollo', 'diseno'];
const ADMIN = ['compras', 'admin', 'direccion', 'desarrollo', 'diseno', 'marketing'];
// Catálogo de ejecuciones (crear/editar/borrar modelos): además del equipo admin, Juan Pablo (torneo).
// El valor del punto ($) sigue siendo solo del equipo admin (config).
const CATALOGO = ['compras', 'admin', 'direccion', 'desarrollo', 'diseno', 'marketing', 'torneo'];
// Eliminada por Trade (31/12/2026): la fila y sus fotos quedan guardadas, pero no se muestra en ninguna
// lista ni suma puntos. Todo lo que lista ejecuciones sin pedir un estado tiene que llevar este filtro.
const SIN_ELIM = '&estado=neq.eliminada';
const VEN_COLA = ['torneo', 'compras', 'admin', 'direccion', 'desarrollo', 'diseno', 'marketing'];

// Cuestionario de resultado (fijo, Campari). Lo completan el KAF y el vendedor.
// Orden pedido por Fernando: Antecedente → Qué se hizo → Resultado.
const PREGUNTAS = [
  { k: 'copas_normal', t: '¿Cuántas copas/tragos vendía por semana ANTES, sin la acción?', tipo: 'num', seccion: 'Antecedente' },
  { k: 'precio_antes', t: '¿A qué precio lo vendía antes? ($)', tipo: 'num', seccion: 'Antecedente' },
  { k: 'producto', t: '¿Qué producto/marca se trabajó?', tipo: 'texto', max: 60, seccion: 'Qué se hizo' },
  { k: 'que_se_hizo', t: '¿Qué se hizo en el punto de venta?', tipo: 'texto', max: 300, seccion: 'Qué se hizo' },
  { k: 'copas_accion', t: '¿Cuántas copas/tragos vendió DURANTE la acción?', tipo: 'num', seccion: 'Resultado' },
  { k: 'precio', t: '¿A qué precio la vendió durante la acción? ($)', tipo: 'num', seccion: 'Resultado' },
  { k: 'botellas', t: '¿Cuántas botellas de la marca compró por la acción?', tipo: 'num', seccion: 'Resultado' },
  { k: 'repetiria', t: '¿Repetiría la acción?', tipo: 'texto', max: 20, seccion: 'Resultado' },
  { k: 'comentario_cliente', t: 'Comentario del cliente', tipo: 'texto', max: 400, seccion: 'Resultado' },
];
// El vendedor carga poco (en la visita no hay tiempo): 2 datos al cargar la ejecución.
// Lo que vendió con la acción no se sabe en el momento (16/12/2026): lo carga después, en la
// próxima visita al cliente o desde Mis ejecuciones (acción "resultado"); el levante se calcula solo.
const PREGUNTAS_VEND = [
  { k: 'producto', t: '¿Qué producto/marca se trabajó?', tipo: 'texto', max: 60 },
  { k: 'copas_normal', t: '¿Cuántas copas/tragos vende por semana normalmente?', tipo: 'num' },
];
const PREGUNTA_LUEGO = { k: 'copas_accion', t: '¿Cuántas copas/tragos vendió por semana con la acción?', tipo: 'num' };
// El KAF igual (16/12/2026): al cargar responde Antecedente y Qué se hizo; todo el Resultado (lo que
// vendió durante la acción, precio, botellas, si la repetiría y el comentario del cliente) va en la
// visita siguiente. Solo "durante la acción" es obligatoria.
const PREGUNTAS_KAF = PREGUNTAS.filter(p => p.seccion !== 'Resultado');
const PREGUNTAS_LUEGO_KAF = PREGUNTAS.filter(p => p.seccion === 'Resultado');
const PREGUNTA_LUEGO_KAF = PREGUNTAS_LUEGO_KAF.find(p => p.k === 'copas_accion');
function limpiarResultado(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {}; let hay = false;
  for (const p of PREGUNTAS) {
    let v = r[p.k];
    if (v == null || v === '') continue;
    if (p.tipo === 'num') { v = Number(v); if (!Number.isFinite(v)) continue; }
    else v = String(v).trim().slice(0, p.max || 200);
    out[p.k] = v; hay = true;
  }
  return hay ? out : null;
}

let pushA = null;
try { ({ pushA } = require('./_notificar')); } catch (e) { pushA = async () => {}; }

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const texto = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return s || null; };
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const intOf = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const numOf = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const arrTxt = (v, max, n) => (Array.isArray(v) ? v : []).map(x => texto(x, max)).filter(Boolean).slice(0, n || 30);
// Precio escrito a mano: "7.500" o "$ 7.500,50" son pesos con punto de miles (no 7,5).
const aPesos = v => { let s = String(v == null ? '' : v).replace(/[$\s]/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, ''); return Number(s.replace(',', '.')); };
const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

// Firma las fotos/videos de la carpeta privada (las que ya son URL pública pasan tal cual).
async function firmarMedios(st, filas, conMedios, expiresIn) {
  const todos = [].concat(...filas.map(f => (f.fotos || [])));
  const url = {};
  todos.forEach(p => { if (/^https?:\/\//i.test(String(p))) url[p] = p; });
  const paths = todos.filter(p => !/^https?:\/\//i.test(String(p)));
  if (paths.length) {
    const r = await st('object/sign/' + BUCKET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn, paths }) });
    const lista = r.ok ? await r.json() : [];
    (Array.isArray(lista) ? lista : []).forEach(x => { if (x && x.signedURL) url[x.path] = HUB_URL + '/storage/v1' + x.signedURL; });
  }
  return filas.map(f => {
    const o = { ...f, fotos_url: (f.fotos || []).map(p => url[p]).filter(Boolean) };
    if (conMedios) o.medios = (f.fotos || []).map(p => ({ p, u: url[p] || null }));
    return o;
  });
}
// Presentación compartida por link (para mandarla por mail): el que la abre NO ve bajas
// ni números negativos (ni siquiera en los datos), ni códigos internos.
const esLinkToken = v => /^[A-Za-z0-9_-]{20,64}$/.test(String(v || ''));
function resPublico(r) {
  if (!r || typeof r !== 'object') return null;
  const o = { ...r }; delete o._auto;
  const a = Number(o.copas_normal), d = Number(o.copas_accion);
  if (o.copas_normal != null && o.copas_accion != null && Number.isFinite(a) && Number.isFinite(d) && d < a) {
    ['copas_normal', 'copas_accion', 'uplift', 'uplift_pct', '_fuente', '_prelim'].forEach(k => delete o[k]);
  }
  Object.keys(o).forEach(k => { if (typeof o[k] === 'number' && o[k] < 0) delete o[k]; });
  return o;
}

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    // ---- Presentación por link (sin usuario): ?vista=presentacion_publica&t=<token del link> ----
    const qp0 = event.queryStringParameters || {};
    if (event.httpMethod === 'GET' && qp0.vista === 'presentacion_publica') {
      if (!esLinkToken(qp0.t)) return json(404, { error: 'El link no es válido.' });
      const cabS = { apikey: srole, Authorization: 'Bearer ' + srole };
      const r = await fetch(HUB_URL + '/rest/v1/presentaciones?link_token=eq.' + encodeURIComponent(qp0.t) + '&select=titulo,proveedor,periodo,datos', { headers: cabS });
      const p = r.ok ? (await r.json())[0] : null;
      if (!p) return json(404, { error: 'Este link ya no está activo. Pedile a GrandBar uno nuevo.' });
      const items = (Array.isArray(p.datos) ? p.datos : []).map(it => ({
        tipo_nombre: it.tipo_nombre || null, cliente_nombre: it.cliente_nombre || null, vendedor_nombre: it.vendedor_nombre || null,
        fuente: it.fuente || null, comentario: it.comentario || null, resultado: resPublico(it.resultado), fotos: it.fotos || [],
      }));
      const stS = (path, opts = {}) => fetch(HUB_URL + '/storage/v1/' + path, { ...opts, headers: Object.assign({}, cabS, opts.headers || {}) });
      // links de fotos/videos por 6 h (alcanza para verla tranquila); no se devuelven las rutas internas
      const conFotos = (await firmarMedios(stS, items, false, 6 * 3600)).map(({ fotos, ...x }) => x);
      return json(200, { publica: true, presentacion: { titulo: p.titulo, proveedor: p.proveedor, periodo: p.periodo, total: conFotos.length, datos: conFotos }, preguntas: PREGUNTAS });
    }
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida. Entrá al manual desde el Portal.' });
    const user = await uRes.json();

    const cab = (extra) => Object.assign({ apikey: srole, Authorization: 'Bearer ' + srole }, extra || {});
    const sb = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, { ...opts, headers: cab({ 'Content-Type': 'application/json', ...(opts.headers || {}) }) });
    const st = (path, opts = {}) => fetch(HUB_URL + '/storage/v1/' + path, { ...opts, headers: cab(opts.headers) });
    const hub = async path => { const r = await sb(path); return r.ok ? r.json() : []; };
    const man = async path => { const r = await fetch(MAN_URL + '/rest/v1/' + path, { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY } }); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,codigo_vendedor,canal,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const rol = String(perfil.rol || '').toLowerCase();
    const esVend = CARGAN.includes(rol), esKaf = KAF.includes(rol), esValida = VALIDAN.includes(rol), esAdmin = ADMIN.includes(rol), verCola = VEN_COLA.includes(rol), esCatalogo = CATALOGO.includes(rol);
    // El vendedor ve las ejecuciones de SU canal (ON/OFF) + las 'ambos'.
    const canal = String(perfil.canal || '').toLowerCase();
    const fCanal = (!esKaf && (canal === 'on' || canal === 'off')) ? '&or=(canal.eq.ambos,canal.eq.' + canal + ')' : '';
    // El KAF ve SOLO las ejecuciones de SU marca (kaf_perfiles.marca). Ej.: Facu Llaver (Campari) → solo Campari, no Pernod/Peñaflor/Diageo.
    let provKaf = null;
    if (esKaf) { const kp = (await hub('kaf_perfiles?usuario_id=eq.' + encodeURIComponent(user.id) + '&select=marca'))[0] || {}; provKaf = kp.marca ? String(kp.marca) : null; }
    const matchProv = (nombre) => { if (!esKaf || !provKaf) return true; const a = nrm(nombre), b = nrm(provKaf); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };

    async function config() {
      const c = (await hub('ejecuciones_config?id=eq.1&select=valor_punto,nota,modo,premio'))[0] || {};
      return { valor_punto: numOf(c.valor_punto, 100), nota: c.nota || null, modo: c.modo || 'plata', premio: c.premio || null };
    }
    // Links temporales (1 h) para las fotos de la carpeta privada.
    // conMedios: además devuelve medios = [{p, u}] en el mismo orden que fotos (para el editor).
    const firmar = (filas, conMedios) => firmarMedios(st, filas, conMedios, 3600);
    const puntosDe = async (uid) => {
      const r = await hub('ejecuciones?usuario_id=eq.' + encodeURIComponent(uid) + '&estado=eq.aprobada&select=proveedor,puntos');
      const map = {};
      (Array.isArray(r) ? r : []).forEach(e => { map[e.proveedor || 'Campari'] = (map[e.proveedor || 'Campari'] || 0) + (e.puntos || 0); });
      return map;
    };
    async function notificar(destId, n) {
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: destId, icono: n.icono || '🏆', titulo: n.titulo, detalle: n.detalle, link: n.link }) }); } catch (e) {}
      try { await pushA(sb, destId, { title: (n.icono || '🏆') + ' ' + n.titulo, body: n.detalle, url: n.link }); } catch (e) {}
    }

    // ============ GET ============
    if (event.httpMethod === 'GET') {
      const qp = event.queryStringParameters || {};

      // Pantalla de proveedores (con logo) para elegir antes del catálogo.
      if (qp.vista === 'proveedores') {
        if (!esVend && !esKaf) return json(403, { error: 'No autorizado.' });
        const tt = await hub('ejecuciones_tipos?activo=eq.true' + fCanal + '&select=proveedor');
        const cont = {}; (Array.isArray(tt) ? tt : []).forEach(t => { if (t.proveedor) cont[t.proveedor] = (cont[t.proveedor] || 0) + 1; });
        const logos = await man('proveedores?select=nombre,logo_url');
        const logoDe = (nombre) => {
          const n = nrm(nombre);
          const hit = (Array.isArray(logos) ? logos : []).find(p => { const pn = nrm(p.nombre); return pn && (pn === n || pn.includes(n) || n.includes(pn)); });
          return hit ? hit.logo_url : null;
        };
        const lista = Object.keys(cont).map(p => ({ proveedor: p, logo: logoDe(p), tipos: cont[p] })).filter(x => matchProv(x.proveedor)).sort((a, b) => a.proveedor.localeCompare(b.proveedor));
        return json(200, { proveedores: lista, esKaf });
      }

      if (qp.vista === 'vendedor') {
        if (!esVend && !esKaf) return json(403, { error: 'Solo los vendedores y el KAF cargan ejecuciones.' });
        const prov = texto(qp.proveedor, 120);
        if (esKaf && provKaf && prov && !matchProv(prov)) return json(403, { error: 'Solo ves las ejecuciones de ' + provKaf + '.' });
        const fProv = prov ? '&proveedor=eq.' + encodeURIComponent(prov) : '';
        const tipos = await hub('ejecuciones_tipos?activo=eq.true' + fProv + fCanal + '&select=id,proveedor,marca,nombre,categoria,canal,descripcion,puntos,icono,manual_objetivo,manual_si,manual_no,foto_si,foto_no,orden&order=orden.asc,nombre.asc');
        const mias0 = await hub('ejecuciones?usuario_id=eq.' + encodeURIComponent(user.id) + fProv + SIN_ELIM + '&select=id,tipo_nombre,proveedor,puntos,cliente_nombre,cliente_codigo,fotos,estado,validacion_comentario,resultado,comentario,created_at,validado_at,proveedor_feedback,proveedor_feedback_por,proveedor_feedback_at&order=created_at.desc&limit=100');
        let tiposF = (esKaf && provKaf) ? (Array.isArray(tipos) ? tipos : []).filter(t => matchProv(t.proveedor)) : (Array.isArray(tipos) ? tipos : []);
        // Logo por marca (para dividir el catálogo por marca en el front).
        const marcasLogo = await hub('ejecuciones_marcas?select=marca,logo_url');
        const logoMarca = {}; (Array.isArray(marcasLogo) ? marcasLogo : []).forEach(m => { if (m.marca) logoMarca[m.marca] = m.logo_url; });
        tiposF = tiposF.map(t => ({ ...t, marca_logo: t.marca ? (logoMarca[t.marca] || null) : null }));
        return json(200, { config: await config(), proveedor: prov || null, tipos: tiposF, mias: await firmar(Array.isArray(mias0) ? mias0 : []), puntos: await puntosDe(user.id), esKaf, preguntas: esKaf ? PREGUNTAS_KAF : PREGUNTAS_VEND, pregunta_luego: esKaf ? PREGUNTA_LUEGO_KAF : PREGUNTA_LUEGO, preguntas_luego: esKaf ? PREGUNTAS_LUEGO_KAF : [PREGUNTA_LUEGO], vendedor: { nombre: perfil.nombre, codigo: perfil.codigo_vendedor } });
      }

      if (qp.vista === 'cola') {
        if (!verCola) return json(403, { error: 'No autorizado.' });
        let q = 'ejecuciones?select=*' + SIN_ELIM + '&order=created_at.desc&limit=400';
        if (qp.estado === 'pendiente' || qp.estado === 'aprobada' || qp.estado === 'rechazada' || qp.estado === 'rehacer') q = 'ejecuciones?estado=eq.' + qp.estado + '&select=*&order=created_at.desc&limit=400';
        // Las que comentó la marca desde su portal, la última arriba (28/12/2026).
        if (qp.estado === 'comentadas') q = 'ejecuciones?proveedor_feedback=not.is.null' + SIN_ELIM + '&select=*&order=proveedor_feedback_at.desc.nullslast&limit=400';
        const filas = await hub(q);
        if (!Array.isArray(filas)) return json(502, { error: 'No se pudieron leer las ejecuciones.' });
        return json(200, { config: await config(), ejecuciones: await firmar(filas), puedeValidar: esValida });
      }

      if (qp.vista === 'catalogo') {
        if (!esCatalogo) return json(403, { error: 'No autorizado.' });
        const tipos = await hub('ejecuciones_tipos?select=*&order=proveedor.asc,orden.asc');
        return json(200, { config: await config(), tipos: Array.isArray(tipos) ? tipos : [] });
      }

      // Presentaciones guardadas (lista).
      if (qp.vista === 'presentaciones') {
        if (!esAdmin) return json(403, { error: 'No autorizado.' });
        const l = await hub('presentaciones?select=id,proveedor,periodo,titulo,total,generado_por,created_at&order=created_at.desc&limit=100');
        return json(200, { presentaciones: Array.isArray(l) ? l : [] });
      }
      // Una presentación, con las fotos firmadas para el deck.
      if (qp.vista === 'presentacion') {
        if (!esAdmin) return json(403, { error: 'No autorizado.' });
        if (!esUuid(qp.id)) return json(400, { error: 'Falta la presentación.' });
        const p = (await hub('presentaciones?id=eq.' + qp.id + '&select=*'))[0];
        if (!p) return json(404, { error: 'No encontré la presentación.' });
        const items = Array.isArray(p.datos) ? p.datos : [];
        const conFotos = await firmar(items, true);
        return json(200, { presentacion: { ...p, datos: conFotos }, preguntas: PREGUNTAS });
      }

      // Ranking simple por proveedor (opcional, para motivar).
      if (qp.vista === 'ranking') {
        if (!esVend && !verCola) return json(403, { error: 'No autorizado.' });
        const prov = texto(qp.proveedor, 60) || 'Campari';
        const r = await hub('ejecuciones?estado=eq.aprobada&proveedor=eq.' + encodeURIComponent(prov) + '&select=vendedor_codigo,vendedor_nombre,puntos');
        const map = {};
        (Array.isArray(r) ? r : []).forEach(e => { const k = e.vendedor_codigo || e.vendedor_nombre || '—'; (map[k] = map[k] || { codigo: e.vendedor_codigo, nombre: e.vendedor_nombre, puntos: 0 }).puntos += (e.puntos || 0); });
        const lista = Object.values(map).sort((a, b) => b.puntos - a.puntos).slice(0, 30);
        return json(200, { ranking: lista });
      }

      return json(400, { error: 'Vista desconocida.' });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido.' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Datos inválidos.' }); }

    // ============ Video: permiso de un solo uso para subirlo directo (vendedor y KAF) ============
    if (b.accion === 'permiso_video') {
      if (!esVend && !esKaf) return json(403, { error: 'Solo los vendedores y el KAF cargan ejecuciones.' });
      const ext = VIDEO_EXT[String(b.tipo || '').toLowerCase()];
      if (!ext) return json(400, { error: 'Ese formato de video no se acepta. Grabalo con la cámara del celular.' });
      if (!(Number(b.tamano) > 0) || Number(b.tamano) > MAX_VIDEO) return json(400, { error: 'El video pesa más de 50 MB. Grabá uno más corto.' });
      const p = PREF + 'v/' + user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      const r = await st('object/upload/sign/' + BUCKET + '/' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = r.ok ? await r.json().catch(() => ({})) : {};
      if (!d.url) return json(502, { error: 'No se pudo preparar la subida del video. Probá de nuevo.' });
      return json(200, { ok: true, path: p, url: HUB_URL + '/storage/v1' + d.url });
    }

    // ============ Cargar (vendedor) ============
    if (b.accion === 'cargar') {
      if (!esVend && !esKaf) return json(403, { error: 'Solo los vendedores y el KAF cargan ejecuciones.' });
      if (!esUuid(b.tipo_id)) return json(400, { error: 'Elegí la ejecución.' });
      const tipo = (await hub('ejecuciones_tipos?id=eq.' + b.tipo_id + '&select=id,nombre,proveedor,puntos,canal,activo'))[0];
      if (!tipo || tipo.activo === false) return json(404, { error: 'Esa ejecución ya no está disponible.' });
      if (esKaf && provKaf && !matchProv(tipo.proveedor)) return json(403, { error: 'Esa ejecución no es de tu marca (' + provKaf + ').' });
      const fotos = Array.isArray(b.fotos) ? b.fotos.slice(0, MAX_FOTOS) : [];
      if (!fotos.length) return json(400, { error: 'Sumá al menos una foto o un video.' });
      // Los videos ya están subidos: se confirma que sean de quien carga y que hayan llegado enteros.
      const preVid = PREF + 'v/' + user.id + '/';
      const videos = [...new Set(fotos.map(x => String(x || '')).filter(x => x.indexOf(PREF) === 0))];
      for (const vp of videos) {
        const nom = vp.slice(preVid.length);
        if (vp.indexOf(preVid) !== 0 || !/^\d+-[a-z0-9]{1,8}\.(mp4|mov|webm|3gp)$/.test(nom)) return json(400, { error: 'Uno de los videos no es válido.' });
        const lr = await st('object/list/' + BUCKET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: preVid.slice(0, -1), search: nom, limit: 5 }) });
        const obj = (lr.ok ? await lr.json() : []).find(o => o && o.name === nom);
        if (!obj) return json(400, { error: 'Un video no terminó de subir. Probá de nuevo.' });
        // Si se cortó la señal justo al guardar, el celular reintenta con el mismo video: no se duplica.
        const ya = (await hub('ejecuciones?usuario_id=eq.' + user.id + '&fotos=cs.' + encodeURIComponent(JSON.stringify([vp])) + '&select=*&limit=1'))[0];
        if (ya) return json(200, { ok: true, repetida: true, ejecucion: (await firmar([ya]))[0] });
      }

      // Cliente: opcional para el vendedor; obligatorio para el KAF.
      let cli = null;
      if (b.cliente_codigo && /^[\w-]{1,20}$/.test(String(b.cliente_codigo))) cli = (await man('clientes?codigo_cliente=eq.' + encodeURIComponent(b.cliente_codigo) + '&select=id,codigo_cliente,nombre'))[0] || null;
      // Código escrito a mano ("(05154) La Estafeta" o "3115"): se busca el cliente por ese código,
      // así la ejecución le aparece en la próxima visita a ese cliente (16/12/2026).
      if (!cli && b.cliente_nombre) {
        const mc = /^\(?\s*(\d{3,6})\s*\)?(?=\s|-|$)/.exec(String(b.cliente_nombre).trim());
        if (mc) {
          const n = mc[1].replace(/^0+/, '') || '0';
          const cands = [...new Set([mc[1], n.padStart(5, '0'), n])];
          cli = (await man('clientes?codigo_cliente=in.(' + cands.join(',') + ')&select=id,codigo_cliente,nombre&limit=1'))[0] || null;
        }
      }
      const cliNombre = cli ? cli.nombre : texto(b.cliente_nombre, 200);
      if (esKaf && !cliNombre) return json(400, { error: 'Elegí el punto de venta.' });
      const resultado = limpiarResultado(b.resultado);
      // El resultado (levante) se calcula solo: copas con la acción vs lo normal.
      if (resultado && resultado.copas_normal != null && resultado.copas_accion != null) {
        const base = Number(resultado.copas_normal), act = Number(resultado.copas_accion);
        resultado.uplift = Math.round(act - base);
        resultado.uplift_pct = base > 0 ? Math.round((act / base - 1) * 100) : null;
      }
      // Guardamos el canal en el resultado para que el deck muestre "botellas" (OFF) o "copas" (ON).
      if (resultado) resultado._canal = String(tipo.canal || '').toLowerCase();

      // Subir fotos. Si algo falla se borran solo las fotos de este pedido: el video ya subido queda,
      // para que al reintentar no haya que subirlo otra vez.
      const subidas = [], medios = [];
      const borrar = () => st('object/' + BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: subidas }) }).catch(() => {});
      const base = PREF + (texto(perfil.codigo_vendedor, 20) || 'sin') + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      for (let i = 0; i < fotos.length; i++) {
        const s = String(fotos[i] || '');
        if (videos.includes(s)) { if (!medios.includes(s)) medios.push(s); continue; }
        const mi = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(s);
        const mv = mi ? null : /^data:video\/(mp4|webm|quicktime);base64,(.+)$/.exec(s);
        const m = mi || mv;
        if (!m) { await borrar(); return json(400, { error: 'Una de las evidencias no es imagen ni video.' }); }
        const buf = Buffer.from(m[2], 'base64');
        const lim = mv ? 5 * 1024 * 1024 : MAX_BYTES;
        if (!buf.length || buf.length > lim) { await borrar(); return json(400, { error: mv ? 'El video es demasiado pesado (máx. 5 MB). Grabá uno más corto.' : 'Una de las fotos es demasiado pesada.' }); }
        const ext = mv ? (m[1] === 'quicktime' ? 'mov' : m[1]) : (m[1] === 'jpeg' ? 'jpg' : m[1]);
        const ct = (mv ? 'video/' : 'image/') + m[1];
        const p = base + '-' + (i + 1) + '.' + ext;
        const up = await st('object/' + BUCKET + '/' + p, { method: 'POST', headers: { 'Content-Type': ct, 'x-upsert': 'false' }, body: buf });
        if (!up.ok) { await borrar(); return json(502, { error: 'No se pudo subir la evidencia. Probá de nuevo.' }); }
        subidas.push(p); medios.push(p);
      }

      const nueva = {
        tipo_id: tipo.id, tipo_nombre: texto(tipo.nombre, 200), proveedor: texto(tipo.proveedor, 120),
        puntos: esKaf ? 0 : intOf(tipo.puntos, 0), fuente: esKaf ? 'kaf' : 'vendedor',
        usuario_id: user.id, vendedor_codigo: texto(perfil.codigo_vendedor, 20), vendedor_nombre: texto(perfil.nombre, 120),
        cliente_id: cli ? cli.id : null, cliente_codigo: cli ? texto(cli.codigo_cliente, 30) : null, cliente_nombre: cliNombre,
        fotos: medios, comentario: texto(b.comentario, 500), resultado, estado: 'pendiente',
      };
      const ins = await sb('ejecuciones', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(nueva) });
      if (!ins.ok) { await borrar(); return json(502, { error: 'No se pudo guardar la ejecución.' }); }
      const guardada = (await ins.json())[0] || nueva;

      // Vendedor y KAF pasan por la validación de Trade (29/12/2026; antes lo del KAF entraba aprobado).
      // La marca la ve recién cuando está aprobada.
      {
        const tit = 'Ejecución para validar';
        const det = tipo.nombre + (cliNombre ? ' · ' + cliNombre : '') + (nueva.vendedor_nombre ? ' · ' + nueva.vendedor_nombre + (esKaf ? ' (KAF)' : '') : '');
        const valid = await hub('usuarios?rol=eq.torneo&select=id,activo');
        for (const u of (Array.isArray(valid) ? valid : []).filter(u => u.activo !== false)) await notificar(u.id, { icono: '🏆', titulo: tit, detalle: det, link: '/trade-ejecuciones.html' });
      }
      return json(200, { ok: true, ejecucion: (await firmar([guardada]))[0] });
    }

    // ============ Lo que vendió con la acción (vendedor, 16/12/2026) ============
    // No se sabe al cargar la ejecución: quien la cargó lo completa en la próxima visita (o desde
    // Mis ejecuciones), con lo normal si no lo había puesto. El levante se recalcula. Lo ve Trade.
    if (b.accion === 'resultado') {
      if (!esUuid(b.id)) return json(400, { error: 'Falta la ejecución.' });
      const f = (await hub('ejecuciones?id=eq.' + b.id + '&select=id,usuario_id,estado,tipo_id,resultado'))[0];
      if (!f || f.usuario_id !== user.id) return json(403, { error: 'Solo quien cargó la ejecución puede completar lo que vendió.' });
      if (f.estado === 'eliminada') return json(400, { error: 'Trade eliminó esa ejecución: no hace falta cargar lo que vendió.' });
      if (f.estado === 'rechazada') return json(400, { error: 'Esa ejecución no fue aprobada: no hace falta cargar lo que vendió.' });
      const vacio = v => v == null || String(v).trim() === '';
      const accion = Number(b.copas_accion);
      if (vacio(b.copas_accion) || !Number.isFinite(accion) || accion < 0) return json(400, { error: esKaf ? 'Poné cuántas vendió durante la acción.' : 'Poné cuántas vendió por semana con la acción.' });
      const res = Object.assign({}, (f.resultado && typeof f.resultado === 'object') ? f.resultado : {});
      res.copas_accion = accion;
      const normal = Number(b.copas_normal);
      if (!vacio(b.copas_normal) && Number.isFinite(normal) && normal >= 0) res.copas_normal = normal;
      const prod = texto(b.producto, 60);
      if (prod && !res.producto) res.producto = prod;
      // El resto del Resultado (lo carga el KAF): precio, botellas, repetiría, comentario del cliente. Opcional.
      for (const p of PREGUNTAS) {
        if (p.seccion !== 'Resultado' || p.k === 'copas_accion' || vacio(b[p.k])) continue;
        if (p.tipo === 'num') { const n = /^precio/.test(p.k) ? aPesos(b[p.k]) : Number(b[p.k]); if (Number.isFinite(n) && n >= 0) res[p.k] = n; }
        else { const t = texto(b[p.k], p.max || 200); if (t) res[p.k] = t; }
      }
      if (res.copas_normal != null) {
        const base = Number(res.copas_normal);
        res.uplift = Math.round((accion - base) * 10) / 10;
        res.uplift_pct = base > 0 ? Math.round((accion / base - 1) * 100) : null;
      }
      if (!res._canal && esUuid(f.tipo_id)) {
        const tp = (await hub('ejecuciones_tipos?id=eq.' + f.tipo_id + '&select=canal'))[0];
        if (tp && tp.canal) res._canal = String(tp.canal).toLowerCase();
      }
      res.accion_cargada = new Date().toISOString();
      const r = await sb('ejecuciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ resultado: res }) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar. Probá de nuevo.' });
      return json(200, { ok: true, resultado: res });
    }

    // ============ Validar (Trade) ============
    if (b.accion === 'validar') {
      if (!esValida) return json(403, { error: 'Solo Trade valida las ejecuciones.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la ejecución.' });
      const nuevo = String(b.estado || '');
      if (!['aprobada', 'rechazada', 'rehacer'].includes(nuevo)) return json(400, { error: 'Estado inválido.' });
      const coment = texto(b.comentario, 500);
      if ((nuevo === 'rehacer' || nuevo === 'rechazada') && !coment) return json(400, { error: 'Escribí el motivo para que quien la cargó sepa qué corregir.' });
      const f = (await hub('ejecuciones?id=eq.' + b.id + '&select=*'))[0];
      if (!f || f.estado === 'eliminada') return json(404, { error: 'Esa ejecución ya no está. Actualizá la lista.' });
      const patch = { estado: nuevo, validado_por: perfil.nombre || user.email, validado_at: new Date().toISOString(), validacion_comentario: coment };
      const r = await sb('ejecuciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      // Avisar a quien la cargó. El KAF no suma puntos: se le dice cuál es y de qué cliente.
      if (f.usuario_id) {
        const deKaf = f.fuente === 'kaf', cual = (f.tipo_nombre || '') + (f.cliente_nombre ? ' · ' + f.cliente_nombre : '');
        const txt = deKaf ? ((nuevo === 'rehacer' ? 'Rehacé: ' : nuevo === 'rechazada' ? 'No aprobada: ' : '') + cual + (coment ? ' · ' + coment : '')) : nuevo === 'aprobada' ? ('¡Sumaste ' + (f.puntos || 0) + ' pts! ' + (f.tipo_nombre || '')) : nuevo === 'rehacer' ? ('Rehacé: ' + (f.tipo_nombre || '') + (coment ? ' · ' + coment : '')) : ('No aprobada: ' + (f.tipo_nombre || '') + (coment ? ' · ' + coment : ''));
        await notificar(f.usuario_id, { icono: nuevo === 'aprobada' ? '🏆' : '📷', titulo: nuevo === 'aprobada' ? 'Ejecución aprobada' : (nuevo === 'rehacer' ? 'Rehacé la ejecución' : 'Ejecución no aprobada'), detalle: txt, link: '/manual-vendedores/ejecuciones.html' });
      }
      return json(200, { ok: true });
    }

    // ============ Eliminar una aprobada (Trade, 31/12/2026) ============
    // Pedido de Juan Pablo: le cargan la misma dos o tres veces. No se borra la fila ni las fotos (una
    // presentación ya generada las puede estar usando): pasa a 'eliminada', deja de verse y de sumar.
    if (b.accion === 'eliminar') {
      if (!esValida) return json(403, { error: 'Solo Trade puede eliminar ejecuciones aprobadas.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la ejecución.' });
      const f = (await hub('ejecuciones?id=eq.' + b.id + '&select=*'))[0];
      if (!f || f.estado === 'eliminada') return json(404, { error: 'Esa ejecución ya no está. Actualizá la lista.' });
      if (f.estado !== 'aprobada') return json(400, { error: 'Esa ejecución ya no está aprobada. Actualizá la lista.' });
      const antes = 'Estaba aprobada' + (f.validado_por ? ' por ' + f.validado_por : '') + (f.validado_at ? ' (' + String(f.validado_at).slice(0, 10) + ')' : '') + (f.validacion_comentario ? ': ' + f.validacion_comentario : '');
      const r = await sb('ejecuciones?id=eq.' + b.id + '&estado=eq.aprobada', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ estado: 'eliminada', validado_por: perfil.nombre || user.email, validado_at: new Date().toISOString(), validacion_comentario: texto(antes, 500) }) });
      if (!r.ok) return json(502, { error: 'No se pudo eliminar. Probá de nuevo.' });
      if (!((await r.json()) || []).length) return json(409, { error: 'Esa ejecución cambió recién. Actualizá la lista.' });
      if (f.usuario_id) await notificar(f.usuario_id, { icono: '📷', titulo: 'Trade eliminó una ejecución', detalle: (f.tipo_nombre || 'Ejecución') + (f.cliente_nombre ? ' · ' + f.cliente_nombre : '') + (f.puntos ? ' · se descuentan ' + f.puntos + ' pts' : ''), link: '/manual-vendedores/ejecuciones.html' });
      return json(200, { ok: true });
    }

    // ============ Borrar (quien la cargó, si sigue pendiente) ============
    if (b.accion === 'borrar') {
      if (!esUuid(b.id)) return json(400, { error: 'Falta la ejecución.' });
      const f = (await hub('ejecuciones?id=eq.' + b.id + '&select=*'))[0];
      if (!f || f.usuario_id !== user.id) return json(403, { error: 'Solo quien la cargó la puede borrar.' });
      if (f.estado === 'aprobada') return json(400, { error: 'Ya está aprobada: no se puede borrar.' });
      if (f.estado === 'eliminada') return json(404, { error: 'Esa ejecución ya no está.' });
      await sb('ejecuciones?id=eq.' + b.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      if ((f.fotos || []).length) await st('object/' + BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: f.fotos }) }).catch(() => {});
      return json(200, { ok: true });
    }

    // ============ Catálogo: guardar tipo (admin) ============
    if (b.accion === 'tipo_guardar') {
      if (!esCatalogo) return json(403, { error: 'No autorizado.' });
      const fila = {
        proveedor: texto(b.proveedor, 120) || 'Campari', nombre: texto(b.nombre, 200), descripcion: texto(b.descripcion, 300),
        puntos: intOf(b.puntos, 0), icono: texto(b.icono, 8), orden: intOf(b.orden, 0), activo: b.activo !== false,
        manual_objetivo: texto(b.manual_objetivo, 400), manual_si: arrTxt(b.manual_si, 200, 12), manual_no: arrTxt(b.manual_no, 200, 12),
        foto_si: texto(b.foto_si, 500), foto_no: texto(b.foto_no, 500),
      };
      // canal (on/off/ambos), marca y categoría se agregaron después: solo se tocan si vienen.
      if (b.canal !== undefined) fila.canal = texto(b.canal, 10) || 'ambos';
      if (b.marca !== undefined) fila.marca = texto(b.marca, 60) || null;
      if (b.categoria !== undefined) fila.categoria = texto(b.categoria, 60);
      if (!fila.nombre) return json(400, { error: 'Poné el nombre de la ejecución.' });
      let r;
      if (esUuid(b.id)) r = await sb('ejecuciones_tipos?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
      else r = await sb('ejecuciones_tipos', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      return json(200, { ok: true, tipo: (await r.json())[0] });
    }
    if (b.accion === 'tipo_borrar') {
      if (!esCatalogo) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta el tipo.' });
      await sb('ejecuciones_tipos?id=eq.' + b.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return json(200, { ok: true });
    }

    // ============ Config: valor del punto (admin) ============
    if (b.accion === 'config') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      const patch = { valor_punto: numOf(b.valor_punto, 100), nota: texto(b.nota, 200), updated_at: new Date().toISOString() };
      const r = await sb('ejecuciones_config?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      return json(200, { ok: true });
    }

    // ============ Generar presentación del mes (admin) ============
    if (b.accion === 'pres_generar') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      const prov = texto(b.proveedor, 120) || 'Campari';
      const hoy = new Date(Date.now() - 3 * 3600000);
      let periodo = String(b.periodo || '');
      if (!/^\d{4}-\d{2}$/.test(periodo)) periodo = hoy.toISOString().slice(0, 7);
      const [yy, mm] = periodo.split('-').map(Number);
      const desde = periodo + '-01';
      const hasta = (mm === 12 ? (yy + 1) + '-01-01' : yy + '-' + String(mm + 1).padStart(2, '0') + '-01');
      const filas = await hub('ejecuciones?proveedor=eq.' + encodeURIComponent(prov) + '&estado=eq.aprobada&created_at=gte.' + desde + '&created_at=lt.' + hasta + '&select=tipo_nombre,cliente_nombre,vendedor_nombre,fuente,comentario,resultado,fotos,created_at&order=created_at.asc&limit=2000');
      const datos = (Array.isArray(filas) ? filas : []).map(f => ({
        tipo_nombre: f.tipo_nombre, cliente_nombre: f.cliente_nombre, vendedor_nombre: f.vendedor_nombre,
        // Lo que carga el vendedor (producto, cuánto vende, cuánto vendió) lo ve Trade, no el proveedor
        // (16/12/2026): en el deck van solo los datos del KAF; los demás los completa el equipo.
        fuente: f.fuente, comentario: f.comentario, resultado: f.fuente === 'vendedor' ? null : f.resultado, fotos: f.fotos || [], created_at: f.created_at,
      }));
      const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
      const titulo = texto(b.titulo, 160) || ('Ejecuciones ' + MES[mm - 1] + ' ' + yy);
      const fila = { proveedor: prov, periodo, titulo, total: datos.length, generado_por: perfil.nombre || user.email, generado_por_id: user.id, datos };
      const ins = await sb('presentaciones', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
      if (!ins.ok) return json(502, { error: 'No se pudo generar la presentación.' });
      const g = (await ins.json())[0] || fila;
      return json(200, { ok: true, presentacion: { id: g.id, titulo: g.titulo, total: g.total } });
    }
    // ============ Editar una presentación a mano (admin) ============
    // Recibe id + datos (array). Reemplaza el contenido: sirve para corregir
    // nombres, puntos de venta, números y para reordenar o borrar ejecuciones.
    if (b.accion === 'pres_editar') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la presentación.' });
      if (!Array.isArray(b.datos)) return json(400, { error: 'Faltan las ejecuciones.' });
      const limpiarRes = (r) => {
        if (!r || typeof r !== 'object') return null;
        const out = {}; let hay = false;
        for (const p of PREGUNTAS) {
          let v = r[p.k];
          if (v == null || v === '') continue;
          if (p.tipo === 'num') { v = Number(v); if (!Number.isFinite(v)) continue; }
          else v = String(v).trim().slice(0, p.max || 200);
          out[p.k] = v; hay = true;
        }
        if (out.copas_normal != null && out.copas_accion != null) {
          const base = Number(out.copas_normal), act = Number(out.copas_accion);
          out.uplift = Math.round((act - base) * 10) / 10;   // admite medias botellas (1 → 2,5 = +1,5)
          out.uplift_pct = base > 0 ? Math.round((act / base - 1) * 100) : null;
        }
        const canal = String(r._canal || '').toLowerCase();
        if (canal === 'on' || canal === 'off') out._canal = canal;
        // Unidad de venta elegida a mano (copas, tragos, botellas, combos, etc.).
        const uni = texto(r.unidad, 20);
        if (uni) { out.unidad = uni; hay = true; }
        if (r._marca) { out._marca = texto(r._marca, 40); hay = true; }
        // por = 'mes' si los números son promedio mensual (informe de acciones / ERP); el deck dice "/mes" en vez de "/sem"
        if (r.por === 'mes' || r.por === 'sem') out.por = r.por;
        if (r._fuente) out._fuente = texto(r._fuente, 20);
        if (r._prelim === true) out._prelim = true;
        if (r._auto === true) out._auto = true;
        return hay ? out : null;
      };
      const datos = b.datos.slice(0, 2000).map(it => {
        it = it || {};
        const fotos = (Array.isArray(it.fotos) ? it.fotos : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, MAX_MEDIOS_PRES);
        return {
          tipo_nombre: texto(it.tipo_nombre, 200), cliente_nombre: texto(it.cliente_nombre, 200),
          cliente_codigo: texto(it.cliente_codigo, 30),
          vendedor_nombre: texto(it.vendedor_nombre, 120), fuente: texto(it.fuente, 20) || 'kaf',
          comentario: texto(it.comentario, 500), resultado: limpiarRes(it.resultado), fotos,
          created_at: it.created_at || new Date().toISOString(),
        };
      });
      const patch = { datos, total: datos.length };
      if (b.titulo !== undefined) patch.titulo = texto(b.titulo, 160);
      const r = await sb('presentaciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      return json(200, { ok: true, total: datos.length });
    }
    // ============ Subir fotos/videos a una ejecución de la presentación (admin) ============
    // Devuelve un link firmado para que el navegador suba el archivo DIRECTO al storage
    // (así un video de hasta 50 MB no pasa por la función, que tiene límite de 6 MB).
    // El editor después guarda el path en fotos[] de la ejecución con pres_editar.
    if (b.accion === 'pres_subir_url') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la presentación.' });
      const ext = TIPOS_PRES[String(b.tipo || '').toLowerCase()];
      if (!ext) return json(400, { error: 'Ese archivo no es una foto (jpg, png, webp) ni un video (mp4, mov, webm).' });
      const p = PREF + 'pres/' + b.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      const r = await st('object/upload/sign/' + BUCKET + '/' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = r.ok ? await r.json().catch(() => ({})) : {};
      if (!d.url) return json(502, { error: 'No se pudo preparar la subida. Probá de nuevo.' });
      return json(200, { ok: true, path: p, url: HUB_URL + '/storage/v1' + d.url });
    }
    // ============ Autollenar presentación con el ERP (admin) ============
    // Engancha cada punto de venta (nombre libre) con su cliente del ERP y trae
    // las botellas de la familia Campari (Aperol/Campari/Skyy) de ANTES del Q4
    // (jul–sep, promedio mensual) vs el Q4 (oct–nov), para no cargar a mano.
    if (b.accion === 'pres_autofill') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la presentación.' });
      const p = (await hub('presentaciones?id=eq.' + b.id + '&select=*'))[0];
      if (!p) return json(404, { error: 'No encontré la presentación.' });
      const items = Array.isArray(p.datos) ? p.datos : [];

      const manRpc = async (fn, body) => {
        const r = await fetch(MAN_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
        return r.ok ? r.json() : [];
      };
      // Clientes del ERP, normalizados para el match por nombre.
      const clientes = await manRpc('clientes_lite', {});
      const cli = (Array.isArray(clientes) ? clientes : []).map(c => ({ cod: String(c.codigo_cliente || ''), nom: String(c.nombre || ''), n: nrm(c.nombre) })).filter(c => c.cod && c.n);
      const baseDe = (nombre) => nrm(nombre).replace(/\d+$/, ''); // saca el número de atrás ("Conga 11" → "conga")
      const matchCliente = (nombre) => {
        const base = baseDe(nombre);
        if (base.length < 3) return { estado: 'sin_cliente', cands: [] };
        const exact = cli.filter(c => c.n === base);
        if (exact.length === 1) return { cod: exact[0].cod, estado: 'ok' };
        if (exact.length > 1) return { estado: 'ambiguo', cands: exact.slice(0, 8) };
        const pref = cli.filter(c => c.n.startsWith(base));
        if (pref.length === 1) return { cod: pref[0].cod, estado: 'ok' };
        if (pref.length > 1) return { estado: 'ambiguo', cands: pref.slice(0, 8) };
        return { estado: 'sin_cliente', cands: [] };
      };
      const marcasDe = (tipo) => {
        const t = nrm(tipo);
        if (t.includes('aperol') || t.includes('spritz')) return ['aperol'];
        if (t.includes('campari')) return ['campari'];
        if (t.includes('skyy') || t.includes('jungle')) return ['skyy'];
        return ['aperol', 'campari', 'skyy']; // familia Campari
      };
      const marcaLabel = (ms) => ms.length === 1 ? ({ aperol: 'Aperol', campari: 'Campari', skyy: 'Skyy' }[ms[0]]) : 'Familia Campari';

      // 1) Resolver cliente de cada ítem (respeta el que ya esté enganchado a mano).
      const report = { total: items.length, completadas: 0, ambiguas: [], sin_cliente: [], sin_ventas: [] };
      items.forEach((it, i) => {
        if (it.cliente_codigo) return;
        const m = matchCliente(it.cliente_nombre || '');
        if (m.estado === 'ok') it.cliente_codigo = m.cod;
        else if (m.estado === 'ambiguo') report.ambiguas.push({ i, nombre: it.cliente_nombre || '', candidatos: m.cands.map(c => ({ codigo: c.cod, nombre: c.nom })) });
        else report.sin_cliente.push({ i, nombre: it.cliente_nombre || '' });
      });

      // 2) Traer ventas de la familia Campari para los clientes enganchados.
      const codes = [...new Set(items.map(it => it.cliente_codigo).filter(Boolean))];
      const BASE = ['2026-07', '2026-08', '2026-09'], Q4 = ['2026-10', '2026-11'];
      const ventas = codes.length ? await manRpc('pres_ventas_marca', { codes, desde: '2026-07-01', hasta: '2026-12-01' }) : [];
      const map = {}; // cod -> marca -> mes -> botellas
      (Array.isArray(ventas) ? ventas : []).forEach(v => {
        const c = String(v.cliente_codigo), mk = String(v.marca), mes = String(v.mes);
        ((map[c] = map[c] || {})[mk] = map[c][mk] || {})[mes] = Number(v.botellas) || 0;
      });
      const suma = (c, marcas, meses) => {
        let s = 0; const mm = map[c] || {};
        marcas.forEach(mk => { const byMes = mm[mk] || {}; meses.forEach(me => { s += byMes[me] || 0; }); });
        return s;
      };

      // 3) Rellenar números de cada ítem con cliente.
      items.forEach(it => {
        if (!it.cliente_codigo) return;
        const marcas = marcasDe(it.tipo_nombre || '');
        const baseTot = suma(it.cliente_codigo, marcas, BASE);
        const q4Tot = suma(it.cliente_codigo, marcas, Q4);
        if (baseTot === 0 && q4Tot === 0) { report.sin_ventas.push({ i: items.indexOf(it), nombre: it.cliente_nombre || '', codigo: it.cliente_codigo }); return; }
        const r = it.resultado && typeof it.resultado === 'object' ? { ...it.resultado } : {};
        r.unidad = 'botellas';
        r.por = 'mes';   // son promedios mensuales
        r.producto = r.producto || marcaLabel(marcas);
        r.copas_normal = Math.round(baseTot / BASE.length); // promedio mensual antes del Q4
        r.copas_accion = Math.round(q4Tot / Q4.length);     // promedio mensual en el Q4
        r.botellas = Math.round(q4Tot);                      // total comprado en el Q4
        const bn = r.copas_normal, ba = r.copas_accion;
        r.uplift = Math.round(ba - bn);
        r.uplift_pct = bn > 0 ? Math.round((ba / bn - 1) * 100) : null;
        r._auto = true; r._marca = marcaLabel(marcas);
        it.resultado = r;
        report.completadas++;
      });

      const r = await sb('presentaciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ datos: items }) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar el autollenado.' });
      return json(200, { ok: true, report });
    }
    // ============ Link para compartir la presentación por mail (admin) ============
    // pres_link: devuelve el link activo (lo crea si no hay). nuevo:true = link nuevo (el anterior deja de andar).
    // pres_link_quitar: desactiva el link (el que lo tenga ya no la puede ver).
    if (b.accion === 'pres_link' || b.accion === 'pres_link_quitar') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la presentación.' });
      const p = (await hub('presentaciones?id=eq.' + b.id + '&select=id,link_token'))[0];
      if (!p) return json(404, { error: 'No encontré la presentación.' });
      if (b.accion === 'pres_link_quitar') {
        const r = await sb('presentaciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ link_token: null }) });
        if (!r.ok) return json(500, { error: 'No se pudo desactivar el link.' });
        return json(200, { ok: true, token: null });
      }
      if (p.link_token && !b.nuevo) return json(200, { ok: true, token: p.link_token });
      const tok = require('crypto').randomBytes(18).toString('base64url');   // 24 caracteres, imposible de adivinar
      const r = await sb('presentaciones?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ link_token: tok }) });
      if (!r.ok) return json(500, { error: 'No se pudo crear el link.' });
      return json(200, { ok: true, token: tok });
    }
    // ============ Borrar presentación (admin) ============
    if (b.accion === 'pres_borrar') {
      if (!esAdmin) return json(403, { error: 'No autorizado.' });
      if (!esUuid(b.id)) return json(400, { error: 'Falta la presentación.' });
      await sb('presentaciones?id=eq.' + b.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return json(200, { ok: true });
    }

    return json(400, { error: 'Acción inválida.' });
  } catch (e) {
    return json(500, { error: e.message || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('ejecuciones', module.exports.handler); } catch (e) {}
