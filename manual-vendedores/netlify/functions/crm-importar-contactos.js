// ============================================================
//  TEMPORAL · importa la base de contactos del CRM (del Excel maestro) a la
//  tabla crm_contactos (cobranzas). Un solo uso, gated por token. BORRAR luego.
//  GET ?k=<token>  → vacía crm_contactos y carga el seed.
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================
const TOKEN = 'tok_dd380a2651e095de80d7';
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
let seed = [];
try { seed = require('./crm_contactos_seed.json'); } catch (e) {}

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const q = event.queryStringParameters || {};
  if (q.k !== TOKEN) return { statusCode: 403, headers, body: '{"error":"token"}' };
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  if (!service) return { statusCode: 500, headers, body: '{"error":"falta COBRANZAS_SERVICE_ROLE"}' };
  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(o.headers || {}) } });
  try {
    // vaciar
    await cob('crm_contactos?id=gt.0', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    let ins = 0;
    for (let i = 0; i < seed.length; i += 500) {
      const r = await cob('crm_contactos', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(seed.slice(i, i + 500)) });
      if (!r.ok) return { statusCode: 502, headers, body: JSON.stringify({ error: 'insert ' + r.status, detalle: (await r.text()).slice(0, 300), insertados: ins }) };
      ins += Math.min(500, seed.length - i);
    }
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, seed: seed.length, insertados: ins }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: (e && e.message) || String(e) }) };
  }
};
