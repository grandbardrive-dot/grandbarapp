// ============================================================
//  GrandBar Hub · Function · crm-registrar
//  Registra el número del CRM (639) en la Cloud API de Meta (paso único que
//  destraba el "Account not registered / #133010"). Usa el token del servidor
//  y el PIN de verificación en dos pasos (WA_CRM_PIN). Pensado para correr una
//  sola vez, cuando el número recién se verifica en una WABA nueva.
//  POST (con sesión del Portal) → { ok, resp }
//  Env: WA_CRM_TOKEN, WA_CRM_WABA_ID/WA_CRM_PHONE_ID, WA_CRM_PIN.
// ============================================================
const { json, quienEres, waPhoneId } = require('./_crm');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  const q = await quienEres(event);
  if (q.error) return q.error;   // sin permiso → no hace nada

  const WA_TOKEN = process.env.WA_CRM_TOKEN;
  const PHONE_ID = await waPhoneId();
  const PIN = String(process.env.WA_CRM_PIN || '').replace(/\D/g, '');
  if (!WA_TOKEN || !PHONE_ID) return json(500, { error: 'Faltan WA_CRM_TOKEN / phone id (no se pudo resolver el número del CRM)' });
  if (PIN.length !== 6) return json(500, { error: 'Falta WA_CRM_PIN (6 dígitos) en el entorno' });

  const r = await fetch('https://graph.facebook.com/v21.0/' + PHONE_ID + '/register', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', pin: PIN })
  });
  const j = await r.json().catch(() => ({}));
  return json(r.status, { ok: r.ok, resp: j });
};
