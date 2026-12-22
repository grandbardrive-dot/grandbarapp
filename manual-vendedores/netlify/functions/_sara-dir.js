// ============================================================
//  Helper compartido de "Sara ejecutiva" (sara-dir).
//  Lo usan sara-dir y sara-dir-background. El "_" evita que Netlify
//  lo publique como endpoint.
//
//  Sara ejecutiva = asistente consultiva SOLO para Direccion. Responde
//  preguntas de negocio (ventas, cobranzas, objetivos, caja...) con los
//  MISMOS numeros que ve el panel de Direccion: cada consulta la hace con
//  EL TOKEN de la persona contra las functions dir-* / cobranzas-panel /
//  comparativo / etc., asi respeta permisos y los numeros coinciden.
//
//  La tabla sara_dir_charlas esta cerrada (RLS sin reglas): se lee/escribe
//  aca con la llave de servicio, siempre filtrando por la persona (sacada
//  de su token, nunca del navegador).
//  Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';

// Quienes ven y usan a Sara ejecutiva (Direccion). Fernando = admin.
const ROLES_EJEC = ['direccion', 'admin', 'duenio', 'desarrollo'];
const puedeEjecutiva = (yo) => !!yo && yo.activo && ROLES_EJEC.includes(yo.rol);

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

const sb = (path, opts = {}) => {
  const srole = process.env.HUB_SERVICE_ROLE;
  return fetch(HUB_URL + '/rest/v1/' + path, {
    ...opts,
    headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
};
const leer = async (path) => { const r = await sb(path); const j = await r.json().catch(() => []); return Array.isArray(j) ? j : []; };

// Quien pregunta, con su token del Portal. null si no hay sesion valida.
async function quienEs(event) {
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
  if (!uRes.ok) return null;
  const user = await uRes.json();
  const perfil = (await leer('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,rol,activo'))[0] || {};
  return {
    token, id: String(user.id), email: user.email,
    nombre: perfil.nombre || user.email,
    rol: String(perfil.rol || '').toLowerCase(),
    activo: perfil.activo !== false,
  };
}

// Fecha de hoy en Argentina (la del servidor es UTC).
function hoyAR() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function hoyLargoAR() {
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
}

// Nota de sistema al arrancar la charla o al cambiar el dia: quien habla y hoy.
function notaDeSistema(nombre) {
  return 'Quien te habla es ' + nombre + ', de la Direccion de GrandBar. Hoy es ' + hoyLargoAR()
    + '. El mes en curso es ' + hoyAR().slice(0, 7) + '. Usa esta fecha para "hoy", "esta semana", "este mes" y "el anio pasado".';
}

module.exports = {
  HUB_URL, HUB_ANON, ROLES_EJEC, puedeEjecutiva,
  json, sb, leer, quienEs, hoyAR, hoyLargoAR, notaDeSistema,
};
