// ============================================================
//  GrandBar Hub · Function · tu-anio-envios  (2/12/2026)
//  "Tu año con GrandBar": lista de clientes con su link privado para mandarlo
//  por WhatsApp desde tu-anio-envios.html.
//   - GET  ?anio=2026 → clientes del usuario (vendedor: su cartera vigente;
//                       supervisores, Dirección, Comercial, Desarrollo: todos),
//                       con token, teléfono (cuentas_cubo) y si ya se mandó / se vio.
//   - POST {accion:'enviado', anio, codigo} → marca enviado_at / enviado_por.
//  Los tokens NO son públicos: wrapped_clientes no tiene políticas RLS y se lee
//  acá con service role. La página pública solo ve un cliente por token.
//  Env: HUB_SERVICE_ROLE (opcional), MANUAL_SERVICE_ROLE, COBRANZAS_SERVICE_ROLE
// ============================================================
const { traerTodo } = require('./_paginar');

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const VER_TODO = ['admin', 'direccion', 'desarrollo', 'diseno', 'marketing', 'compras'];

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const sinCeros = c => String(c == null ? '' : c).trim().replace(/^0+/, '');

exports.handler = async (event) => {
  const manKey = process.env.MANUAL_SERVICE_ROLE;
  if (!manKey) return json(500, { error: 'Falta MANUAL_SERVICE_ROLE' });
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json(401, { error: 'Sin sesión' });

  // Usuario del Hub
  const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
  if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
  const user = await uRes.json();
  const hubKey = process.env.HUB_SERVICE_ROLE;
  const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,codigo_vendedor,es_supervisor',
    { headers: { apikey: hubKey || HUB_ANON, Authorization: 'Bearer ' + (hubKey || token) } });
  const perfil = ((await pRes.json().catch(() => [])) || [])[0] || {};
  const rol = String(perfil.rol || '').toLowerCase();
  const verTodo = !!perfil.es_supervisor || VER_TODO.includes(rol);
  const miCodigo = sinCeros(perfil.codigo_vendedor);
  if (!verTodo && !miCodigo) return json(403, { error: 'Tu usuario no tiene código de vendedor asignado.' });

  const man = (path, opts = {}) => fetch(MAN_URL + '/rest/v1/' + path, { ...opts,
    headers: { apikey: manKey, Authorization: 'Bearer ' + manKey, 'Content-Type': 'application/json', ...(opts.headers || {}) } });

  let body = {};
  if (event.httpMethod === 'POST') { try { body = JSON.parse(event.body || '{}'); } catch (e) {} }
  const anio = parseInt((event.queryStringParameters || {}).anio || body.anio, 10) || new Date().getFullYear();

  // ---- Marcar como enviado ----
  if (event.httpMethod === 'POST') {
    if (body.accion !== 'enviado' || !body.codigo) return json(400, { error: 'Acción inválida' });
    const cod = sinCeros(body.codigo);
    let filtro = 'wrapped_clientes?anio=eq.' + anio + '&codigo=eq.' + encodeURIComponent(cod);
    if (!verTodo) filtro += '&vendedor_codigo=eq.' + encodeURIComponent(miCodigo);   // un vendedor solo marca los suyos
    const up = await man(filtro, { method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ enviado_at: new Date().toISOString(), enviado_por: perfil.nombre || user.email }) });
    const filas = await up.json().catch(() => []);
    if (!up.ok || !Array.isArray(filas) || !filas.length) return json(404, { error: 'No encontré ese cliente en tu cartera.' });
    return json(200, { ok: true, enviado_at: filas[0].enviado_at });
  }

  // ---- Lista ----
  let path = 'wrapped_clientes?anio=eq.' + anio +
    '&select=codigo,token,nombre,tipo,vendedor_codigo,vendedor_nombre,vistas,primera_vista,ultima_vista,enviado_at,enviado_por,' +
    'botellas:datos->botellas,compras:datos->dias_compra,botellas_prev:datos->botellas_prev,hasta:datos->>hasta,codigo_cubo:datos->cliente->>codigo' +
    '&order=codigo.asc';
  if (!verTodo) path += '&vendedor_codigo=eq.' + encodeURIComponent(miCodigo);
  const filas = await traerTodo(man, path);

  // Teléfonos: cuentas_cubo de Cobranzas (sincronizado del ERP cada hora)
  const tel = {};
  const cobKey = process.env.COBRANZAS_SERVICE_ROLE;
  if (cobKey && filas.length) {
    const cob = (p, opts = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...opts, headers: { apikey: cobKey, Authorization: 'Bearer ' + cobKey, ...(opts.headers || {}) } });
    const cc = await traerTodo(cob, 'cuentas_cubo?select=codigo,telefono&telefono=not.is.null');
    cc.forEach(c => { const k = sinCeros(c.codigo); if (k && c.telefono && !tel[k]) tel[k] = String(c.telefono).trim(); });
  }

  // Vendedores para el filtro (solo si ve todo)
  const vendedores = {};
  filas.forEach(f => { if (f.vendedor_codigo) vendedores[f.vendedor_codigo] = f.vendedor_nombre || f.vendedor_codigo; });

  return json(200, {
    anio, verTodo, yo: { nombre: perfil.nombre || user.email, codigo: miCodigo },
    hasta: (filas[0] && filas[0].hasta) || null,
    vendedores: verTodo ? Object.entries(vendedores).map(([codigo, nombre]) => ({ codigo, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre)) : [],
    clientes: filas.map(f => ({
      codigo: f.codigo, codigo_cubo: f.codigo_cubo, token: f.token, nombre: f.nombre, tipo: f.tipo,
      vendedor_codigo: f.vendedor_codigo, vendedor: f.vendedor_nombre,
      botellas: Number(f.botellas) || 0, compras: Number(f.compras) || 0, nuevo: !(Number(f.botellas_prev) > 0),
      vistas: f.vistas || 0, ultima_vista: f.ultima_vista, enviado_at: f.enviado_at, enviado_por: f.enviado_por,
      telefono: tel[f.codigo] || '',
    })),
  });
};

// Estado del sistema: los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('tu-anio-envios', module.exports.handler);
