// ============================================================
//  GrandBar Hub · Helper compartido del CRM propio (WhatsApp)
//  Auth por sesión del Portal + accesos a las 3 bases + utilidades.
//  El "_" evita que Netlify lo publique como función.
// ============================================================
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const ROLES_CRM = ['marketing', 'direccion', 'admin', 'duenio', 'desarrollo', 'diseno', 'compras', 'administracion'];

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const soloDig = v => String(v == null ? '' : v).replace(/\D/g, '');
const normCod = v => String(v == null ? '' : v).replace(/\D/g, '').replace(/^0+/, '') || '0';

// Trae todas las filas paginando (PostgREST corta en 1000).
async function todo(fetchFn, path) {
  const out = []; const PAG = 1000;
  for (let off = 0; off < 400000; off += PAG) {
    const r = await fetchFn(path + (path.includes('?') ? '&' : '?') + 'limit=' + PAG + '&offset=' + off);
    if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 180));
    const lote = await r.json();
    out.push(...(Array.isArray(lote) ? lote : []));
    if (!Array.isArray(lote) || lote.length < PAG) break;
  }
  return out;
}

function cob(service) { return (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, ...(o.headers || {}) } }); }
function man() { return (p, o = {}) => fetch(MAN_URL + '/rest/v1/' + p, { ...o, headers: { apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY(), ...(o.headers || {}) } }); }

// ID del número de WhatsApp del CRM (número propio 639, SEPARADO de cobranzas).
// Si está WA_CRM_PHONE_ID lo usa; si no, lo descubre solo desde la WABA
// (WA_CRM_WABA_ID) y lo cachea. Así alcanza con cargar WA_CRM_TOKEN +
// WA_CRM_WABA_ID en Netlify, sin buscar el ID del número a mano.
let _phoneIdCache = null;
async function waPhoneId() {
  if (process.env.WA_CRM_PHONE_ID) return process.env.WA_CRM_PHONE_ID;
  if (_phoneIdCache) return _phoneIdCache;
  const waba = process.env.WA_CRM_WABA_ID, tok = process.env.WA_CRM_TOKEN;
  if (!waba || !tok) return null;
  try {
    const r = await fetch('https://graph.facebook.com/v21.0/' + waba + '/phone_numbers?fields=id,display_phone_number&limit=25', { headers: { Authorization: 'Bearer ' + tok } });
    const j = await r.json().catch(() => ({}));
    const arr = j && Array.isArray(j.data) ? j.data : [];
    if (arr[0] && arr[0].id) { _phoneIdCache = arr[0].id; return _phoneIdCache; }
  } catch (e) {}
  return null;
}

// Verifica la sesión del Portal y el rol. Devuelve {nombre,rol} o {error:<respuesta>}.
async function quienEres(event) {
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return { error: json(401, { error: 'Sin sesión.' }) };
  const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
  if (!uRes.ok) return { error: json(401, { error: 'Se venció la sesión. Volvé a entrar al Portal.' }) };
  const user = await uRes.json();
  const perfil = ((await (await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,nombre', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } })).json()) || [])[0] || {};
  const rol = String(perfil.rol || '').toLowerCase();
  if (!ROLES_CRM.includes(rol)) return { error: json(403, { error: 'El CRM es del área comercial, marketing y dirección.' }) };
  return { nombre: perfil.nombre || user.email, rol };
}

module.exports = { HUB_URL, HUB_ANON, COB_URL, MAN_URL, MAN_KEY, ROLES_CRM, json, soloDig, normCod, todo, cob, man, quienEres, waPhoneId };
