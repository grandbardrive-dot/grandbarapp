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
  return json(200, out);
};
