// ============================================================
//  GrandBar Hub · Function PROGRAMADA · crm-programados-cron
//  Cada minuto mira si hay envíos del CRM cuya hora ya llegó (crm_programados,
//  estado 'programado', programar_para <= ahora) y los dispara: marca 'disparado'
//  (candado optimista, para no mandarlo dos veces) y POSTea el payload a
//  crm-enviar-background con el secreto interno (x-crm-cron). El background hace
//  el envío real y crea la campaña (se ve en "Campañas").
//  Env: COBRANZAS_SERVICE_ROLE, CRM_CRON_SECRET, URL.
// ============================================================
const { COB_URL } = require('./_crm');

exports.handler = async () => {
  const base = process.env.URL || 'https://portalgrandbar.com';
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  const secret = process.env.CRM_CRON_SECRET;
  if (!service || !secret) return { statusCode: 500, body: JSON.stringify({ ok: false, error: 'Faltan COBRANZAS_SERVICE_ROLE / CRM_CRON_SECRET' }) };
  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(o.headers || {}) } });

  const ahora = new Date().toISOString();
  const r = await cob('crm_programados?select=id,payload&estado=eq.programado&programar_para=lte.' + encodeURIComponent(ahora) + '&order=programar_para.asc&limit=20');
  const due = await r.json().catch(() => []);
  let disparadas = 0;
  for (const row of (Array.isArray(due) ? due : [])) {
    // candado: tomo la fila solo si sigue 'programado' (si otra corrida la tomó, devuelve [] )
    const up = await cob('crm_programados?id=eq.' + encodeURIComponent(row.id) + '&estado=eq.programado', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ estado: 'disparado', enviado_at: new Date().toISOString() }) });
    const got = await up.json().catch(() => []);
    if (!Array.isArray(got) || !got.length) continue;
    try {
      await fetch(base + '/.netlify/functions/crm-enviar-background', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-crm-cron': secret }, body: JSON.stringify(row.payload || {}) });
      disparadas++;
    } catch (e) {
      await cob('crm_programados?id=eq.' + encodeURIComponent(row.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'error' }) });
    }
  }
  console.log('crm-programados-cron: disparadas →', disparadas);
  return { statusCode: 200, body: JSON.stringify({ ok: true, disparadas }) };
};

module.exports.handler = require('./_errores').conErrores('crm-programados-cron', module.exports.handler);
