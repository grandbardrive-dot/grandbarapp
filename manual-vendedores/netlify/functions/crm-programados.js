// ============================================================
//  GrandBar Hub · Function · crm-programados
//  Lista los envíos programados del CRM y permite cancelarlos.
//  GET  (sesión Portal)            → { programados:[...] }
//  POST (sesión Portal) ?cancelar=<id> → marca 'cancelado' (si seguía 'programado')
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================
const { COB_URL, json, quienEres } = require('./_crm');

exports.handler = async (event) => {
  const q = await quienEres(event);
  if (q.error) return q.error;
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE' });
  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(o.headers || {}) } });

  const cancelar = event.queryStringParameters && event.queryStringParameters.cancelar;
  if (cancelar) {
    const r = await cob('crm_programados?id=eq.' + encodeURIComponent(cancelar) + '&estado=eq.programado', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'cancelado' }) });
    if (!r.ok) return json(500, { error: 'No se pudo cancelar' });
    return json(200, { ok: true });
  }

  const r = await cob('crm_programados?select=id,programar_para,nombre,plantilla,total,estado,creado_por,created_at&order=programar_para.asc');
  const rows = await r.json().catch(() => []);
  return json(200, { programados: Array.isArray(rows) ? rows : [] });
};
