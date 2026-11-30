// ============================================================
//  GrandBar Hub · Function · acuerdos-campari  (30/11/2026)
//   Acuerdos Campari de un cliente para la visita del manual (Spirits > Planes
//   Campari > Acuerdos). Antes salían de una planilla de Google publicada; desde
//   el 30/11 salen del Excel "RESUMEN ACUERDOS" que manda Comercial, cargado en la
//   tabla campari_acuerdos (base del Portal, sin políticas: solo se lee desde acá).
//   Cuando llega un Excel nuevo se reemplaza la tabla entera.
//
//   GET ?cliente=<codigo_cliente>  →  { ok, periodo, acuerdos: [{ producto, condicion, minimo, tope }] }
//   Pide sesión del Portal (cualquier usuario activo menos proveedores).
//   Env: HUB_SERVICE_ROLE
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'GET') return json(405, { error: 'Método no permitido' });
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const hub = async path => {
      const r = await fetch(HUB_URL + '/rest/v1/' + path, { headers: { apikey: srole, Authorization: 'Bearer ' + srole } });
      return r.ok ? r.json() : [];
    };
    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,activo'))[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    if (String(perfil.rol || '').toLowerCase() === 'proveedor') return json(403, { error: 'No autorizado.' });

    const cod = String((event.queryStringParameters || {}).cliente || '').trim();
    if (!/^\d{1,10}$/.test(cod)) return json(400, { error: 'Falta el código de cliente.' });
    // El Excel trae los códigos con ceros adelante (como CUBO); se busca de las dos formas.
    const sinCeros = cod.replace(/^0+/, '') || '0';
    const variantes = [...new Set([cod, sinCeros, sinCeros.padStart(5, '0')])];
    const filas = await hub('campari_acuerdos?cliente_codigo=in.(' + variantes.map(encodeURIComponent).join(',') + ')'
      + '&select=producto,condicion,minimo,tope,orden,periodo&order=orden');
    const lista = Array.isArray(filas) ? filas : [];
    return json(200, {
      ok: true,
      periodo: (lista[0] && lista[0].periodo) || null,
      acuerdos: lista.map(f => ({ producto: f.producto, condicion: f.condicion, minimo: f.minimo, tope: f.tope })),
    });
  } catch (e) {
    return json(500, { error: 'Error: ' + (e && e.message || e) });
  }
};
