// ============================================================
//  GrandBar Hub · Function · crm-wa-diag (diagnóstico/arreglo)
//  Revisa y arregla el enganche del CRM con la WABA nueva: mira si la app
//  está suscripta a la WABA, intenta suscribirla, y lee el estado del número.
//  Sirve para destrabar "Application does not have permission for this action"
//  sin regenerar el token. POST (con sesión del Portal) → { ...resultados }
//  Env: WA_CRM_TOKEN, WA_CRM_WABA_ID/WA_CRM_PHONE_ID.
// ============================================================
const { json, quienEres, waPhoneId } = require('./_crm');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  const q = await quienEres(event);
  if (q.error) return q.error;

  const tok = process.env.WA_CRM_TOKEN;
  const waba = process.env.WA_CRM_WABA_ID;
  const phone = await waPhoneId();
  if (!tok || !waba || !phone) return json(500, { error: 'Faltan WA_CRM_TOKEN / WA_CRM_WABA_ID / phone' });

  const g = async (path, method = 'GET') => {
    const r = await fetch('https://graph.facebook.com/v21.0/' + path, { method, headers: { Authorization: 'Bearer ' + tok } });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, j };
  };

  const out = { waba, phone };
  out.subs_before = await g(waba + '/subscribed_apps');
  out.subscribe   = await g(waba + '/subscribed_apps', 'POST');
  out.subs_after  = await g(waba + '/subscribed_apps');
  out.phone_info  = await g(phone + '?fields=id,display_phone_number,verified_name,code_verification_status,quality_rating,platform_type');
  out.phone_health = await g(phone + '?fields=health_status');
  out.waba_info   = await g(waba + '?fields=id,name,account_review_status,business_verification_status,currency,health_status');

  // asignar al usuario del sistema el permiso MESSAGING sobre la WABA (destraba 2593181)
  const qp = event.queryStringParameters || {};
  if (qp.assign === '1') {
    const su = qp.su || '61597350882184';
    const tasks = encodeURIComponent('["MANAGE","MESSAGING"]');
    const ar = await fetch('https://graph.facebook.com/v21.0/' + waba + '/assigned_users?user=' + su + '&tasks=' + tasks, { method: 'POST', headers: { Authorization: 'Bearer ' + tok } });
    out.assign = { status: ar.status, j: await ar.json().catch(() => ({})) };
    out.who = await g('me?fields=id,name');
  }

  // debug_token: qué scopes y app tiene el token
  try {
    const dr = await fetch('https://graph.facebook.com/v21.0/debug_token?input_token=' + encodeURIComponent(tok) + '&access_token=' + encodeURIComponent(tok));
    out.debug_token = await dr.json().catch(() => ({}));
  } catch (e) { out.debug_token = { err: String(e) }; }

  // envío crudo de prueba para ver el error COMPLETO (code/subcode)
  const to = (event.queryStringParameters && event.queryStringParameters.to) || '';
  if (to) {
    const payload = { messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'template', template: { name: 'prueba_crm_pipi', language: { code: 'es_AR' }, components: [] } };
    const sr = await fetch('https://graph.facebook.com/v21.0/' + phone + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    out.test_send = { status: sr.status, j: await sr.json().catch(() => ({})) };
  }

  return json(200, out);
};
