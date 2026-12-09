// ============================================================
//  GrandBar Hub · Function · vista-fija (09/12/2026)
//  Link de SOLO VISTA con los datos congelados, para mostrarle una pantalla a alguien
//  que no tiene usuario del Portal (primera: Notas de crédito, para un encargado de
//  administración de procesos). Sin sesión: la clave larga del link es el permiso.
//
//  Cada link es una fila de vistas_fijas (base del Hub, cerrada: solo esta función la
//  lee, con HUB_SERVICE_ROLE). La fila se crea a mano (SQL) con tipo, filtros y vence.
//  La primera vez que se abre se arma la lista y se guarda en `datos`; desde ahí siempre
//  devuelve esa misma foto, aunque la base cambie. Vencido o inexistente: 404.
//  Solo lee: no hay forma de cambiar nada desde acá.
// ============================================================
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const { armarNotasCredito } = require('./_notas-credito-datos');

const NO = 'Este link ya no está disponible.';
const json = (s, b) => ({
  statusCode: s,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' },
  body: JSON.stringify(b),
});

// Arma la foto según el tipo de vista. filtros.desde / filtros.hasta (AAAA-MM-DD) opcionales.
async function armar(tipo, filtros) {
  if (tipo === 'notas_credito') {
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) throw new Error('Falta COBRANZAS_SERVICE_ROLE en Netlify.');
    const f = filtros || {};
    const notas = (await armarNotasCredito({ service })).filter(n => {
      const d = String(n.fecha || '').slice(0, 10);
      if (f.desde && d < f.desde) return false;
      if (f.hasta && d > f.hasta) return false;
      return true;
    });
    return { notas };
  }
  return null;
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod && event.httpMethod !== 'GET') return json(405, { error: 'Este link es solo para ver.' });
    const t = String((event.queryStringParameters || {}).t || '').trim().toLowerCase();
    if (!/^[a-f0-9]{48,64}$/.test(t)) return json(404, { error: NO });

    const key = process.env.HUB_SERVICE_ROLE;
    if (!key) return json(500, { error: 'Falta HUB_SERVICE_ROLE en Netlify.' });
    const hub = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, {
      ...o, headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(o.headers || {}) },
    });
    const leer = async () => {
      const r = await hub('vistas_fijas?token=eq.' + t + '&select=tipo,titulo,filtros,datos,congelado,vence');
      if (!r.ok) throw new Error('Hub ' + r.status + ': ' + (await r.text()).slice(0, 180));
      return (await r.json())[0] || null;
    };

    let v = await leer();
    if (!v || !v.vence || new Date(v.vence) <= new Date()) return json(404, { error: NO });

    if (!v.datos) {
      // Primera vez: se arma y se congela. Si otro lo congeló al mismo tiempo, vale el suyo.
      const datos = await armar(v.tipo, v.filtros);
      if (!datos) return json(404, { error: NO });
      const u = await hub('vistas_fijas?token=eq.' + t + '&datos=is.null', {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ datos, congelado: new Date().toISOString() }),
      });
      if (!u.ok) throw new Error('No pude guardar la foto: ' + u.status + ' ' + (await u.text()).slice(0, 180));
      v = await leer();
      if (!v || !v.datos) throw new Error('No pude leer la foto recién guardada.');
    }

    return json(200, { ok: true, tipo: v.tipo, titulo: v.titulo || null, congelado: v.congelado, vence: v.vence, ...v.datos });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('vista-fija', module.exports.handler); } catch (e) {}
