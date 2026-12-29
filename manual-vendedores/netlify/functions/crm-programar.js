// ============================================================
//  GrandBar Hub · Function · crm-programar
//  Guarda un envío del CRM para que salga a una fecha/hora futura.
//  La lista de destinatarios queda congelada tal cual al momento de programar.
//  El cron crm-programados-cron lo dispara cuando llega la hora.
//  POST (sesión del Portal) { programar_para:<ISO>, payload:{...el mismo body de crm-enviar-background...} }
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================
const { COB_URL, json, quienEres } = require('./_crm');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  const q = await quienEres(event);
  if (q.error) return q.error;
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE' });

  let b; try { b = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON inválido' }); }
  const cuando = b.programar_para;
  const payload = b.payload || {};
  if (!cuando || !payload.plantilla || !Array.isArray(payload.destinatarios) || !payload.destinatarios.length)
    return json(400, { error: 'Falta programar_para, plantilla o destinatarios' });
  const when = new Date(cuando);
  if (isNaN(when.getTime())) return json(400, { error: 'Fecha inválida' });
  if (when.getTime() < Date.now() + 30000) return json(400, { error: 'La fecha tiene que ser a futuro' });

  payload.creado_por = q.nombre;   // para que crm-enviar-background sepa quién la programó

  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(o.headers || {}) } });
  const row = {
    id: payload.campania_id, programar_para: when.toISOString(),
    nombre: payload.nombre || payload.plantilla, plantilla: payload.plantilla,
    total: payload.destinatarios.length, payload, estado: 'programado', creado_por: q.nombre
  };
  const r = await cob('crm_programados', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!r.ok) return json(500, { error: 'No se pudo programar: ' + (await r.text()).slice(0, 200) });
  return json(200, { ok: true });
};
