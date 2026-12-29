// ============================================================
//  Helper compartido de "El asistente que aprende" (entrevistador).
//  Lo usan entrevistador y entrevistador-background. El "_" evita que
//  Netlify lo publique como endpoint.
//
//  Las tablas entrevistador_* y procesos_descubiertos estan cerradas
//  (RLS sin reglas): se leen y escriben aca con la llave de servicio,
//  siempre filtrando por la persona, que sale de su token y nunca de lo
//  que mande el navegador.
//  Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';

// SARA habla con TODA persona de GrandBar que tenga sesion y este activa.
// Lista VACIA ([]) = habilitada para TODOS (abierta a toda la empresa, 22/12/2026).
// Para volver a acotar la prueba, poner aca los id de usuario permitidos, p.ej.:
//   '51707452-a550-4147-a6fc-8a5668b742fd' (Luciana), '0627218c-cb7a-4d88-bb5c-4090cf11d28e' (Nahuel)
const SARA_ALLOW = [];
// Lo que Sara (la que aprende) recopila lo ve SOLO Direccion:
const ROLES_DIRECCION = ['direccion', 'duenio', 'desarrollo', 'admin'];
// Roles que NO ven la Sara que aprende: proveedores (externos) y Direccion
// (los de Direccion ven la "Sara ejecutiva" consultiva, no la que aprende).
const SARA_DENY_ROL = ['proveedor'].concat(ROLES_DIRECCION);
const habilitada = (yo) => !!yo && yo.activo
  && !SARA_DENY_ROL.includes(yo.rol)
  && (SARA_ALLOW.length === 0 || SARA_ALLOW.includes(yo.id));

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

// ── Lo que viene aprendiendo del trabajo de la persona ──────
async function conocimientoDe(usuarioId) {
  return leer('entrevistador_conocimiento?usuario_id=eq.' + encodeURIComponent(usuarioId)
    + '&activa=eq.true&select=id,texto,tema,created_at&order=created_at.asc&limit=400')
    .then(l => l.filter(x => String(x.texto || '').trim().length >= 8));   // hay algunos guardados vacios ("x")
}
async function perfilDe(usuarioId) {
  return (await leer('entrevistador_perfil?usuario_id=eq.' + encodeURIComponent(usuarioId) + '&select=*'))[0] || null;
}

// Fecha de hoy en Argentina (la del servidor es UTC).
function hoyAR() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function hoyLargoAR() {
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
}

// La nota que recibe el asistente al arrancar la charla, al cambiar el dia, o
// cuando hay que saludar. Va como mensaje de sistema en medio de la charla
// (no toca el system de arriba ni nada de lo ya dicho).
function notaDeSistema(nombre, { perfil, conocimiento, puesto }, { avisarFecha, saludar }) {
  const partes = ['Quien te habla es ' + nombre + ' (asi figura en el Portal; si no sabes como prefiere que le digas, preguntale).'];
  if (avisarFecha) partes.push('Hoy es ' + hoyLargoAR() + ' (' + hoyAR() + ').');
  if (puesto) partes.push(puesto);

  // Lo que ya sabes de su trabajo (asi no volves a preguntar lo mismo).
  const saben = [];
  if (perfil && perfil.resumen) saben.push('En una frase, su trabajo: ' + perfil.resumen);
  const resp = perfil && Array.isArray(perfil.responsabilidades) ? perfil.responsabilidades : [];
  if (resp.length) saben.push('De lo que se ocupa: ' + resp.join('; ') + '.');
  const herr = perfil && Array.isArray(perfil.herramientas) ? perfil.herramientas : [];
  if (herr.length) saben.push('Sistemas/herramientas que usa: ' + herr.join(', ') + '.');
  const cono = Array.isArray(conocimiento) ? conocimiento : [];
  if (cono.length) saben.push('Otras cosas que aprendiste de su trabajo:\n' + cono.map((l, i) => (i + 1) + '. ' + l.texto).join('\n'));
  if (saben.length) {
    partes.push('Esto es lo que ya sabes de ' + nombre + ' y su trabajo (NO se lo vuelvas a preguntar; esta lista reemplaza cualquier lista anterior de esta conversacion):\n' + saben.join('\n'));
  } else {
    partes.push('Todavia no sabes nada del trabajo de ' + nombre + '.');
  }

  if (saludar) {
    partes.push('AHORA: saludala vos, calida y breve, y arranca la charla. Si mas arriba quedaron preguntas de la persona sin contestar, o contestaste algo de clientes, productos o ventas sin consultarlo, o le dijiste que no podias ver algo que ahora si podes consultar, resolvelo ANTES que nada en este mismo mensaje: consulta y dale el dato real. Si no quedo nada pendiente: Si todavia no sabes casi nada de su trabajo, presentate en una o dos frases como Sara y pregunta de que se ocupa. Si ya sabes bastante, segui por donde quedaron o pregunta algo nuevo para completar lo que falta: como es su dia tipico, cada cuanto hace cada cosa, con que sistema, que es lo que mas tiempo le lleva, que la traba, que revisa todos los dias, o que le gustaria que alguien le recuerde o le controle. Hace UNA pregunta por vez, de forma natural, y dejala contar todo lo que quiera: no hay apuro ni limite de preguntas, es una charla.');
  }
  return partes.join('\n\n');
}

const resumenCharla = c => ({ id: c.id, estado: c.estado, updated_at: c.updated_at, created_at: c.created_at });

module.exports = {
  HUB_URL, HUB_ANON, ROLES_DIRECCION, SARA_ALLOW, habilitada,
  json, sb, leer, quienEs, conocimientoDe, perfilDe, hoyAR, hoyLargoAR, notaDeSistema, resumenCharla,
};
