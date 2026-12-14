// ============================================================
//  GrandBar Hub · Function · crm-plantillas
//  Lista las plantillas de WhatsApp APROBADAS de nuestra WABA (Meta Cloud API),
//  para elegirlas en el envío masivo del CRM propio. Dice si el encabezado es
//  IMAGEN (placa) y cuántas variables tiene el cuerpo.
//  GET (sesión del Portal, roles comercial/marketing/dirección).
//  Env: WA_CRM_TOKEN, WA_CRM_WABA_ID (WABA del número propio 639).
// ============================================================
const { json, quienEres } = require('./_crm');
const WABA_ID = () => process.env.WA_CRM_WABA_ID || '';

exports.handler = async (event) => {
  try {
    const q = await quienEres(event);
    if (q.error) return q.error;
    const WA_TOKEN = process.env.WA_CRM_TOKEN;
    if (!WA_TOKEN) return json(500, { error: 'Falta WA_CRM_TOKEN en Netlify (CRM).' });
    if (!WABA_ID()) return json(500, { error: 'Falta WA_CRM_WABA_ID en Netlify (CRM).' });

    const todas = String((event.queryStringParameters || {}).todas || '') === '1';
    const url = 'https://graph.facebook.com/v21.0/' + WABA_ID() + '/message_templates?limit=200&fields=id,name,language,status,category,components';
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + WA_TOKEN } });
    const j = await r.json();
    if (!r.ok) return json(502, { error: (j.error && j.error.message) || 'Error leyendo plantillas', detalle: j.error || j });

    const lista = (Array.isArray(j.data) ? j.data : []).filter(t => todas || String(t.status).toUpperCase() === 'APPROVED').map(t => {
      const comps = Array.isArray(t.components) ? t.components : [];
      const header = comps.find(c => String(c.type).toUpperCase() === 'HEADER') || null;
      const body = comps.find(c => String(c.type).toUpperCase() === 'BODY') || null;
      const btns = comps.find(c => String(c.type).toUpperCase() === 'BUTTONS') || null;
      const headerFmt = header ? String(header.format || 'TEXT').toUpperCase() : 'NONE';
      const bodyText = body ? String(body.text || '') : '';
      const nvars = (bodyText.match(/\{\{\s*\d+\s*\}\}/g) || []).length;
      const headerVars = header && header.format === 'TEXT' ? ((String(header.text || '').match(/\{\{\s*\d+\s*\}\}/g) || []).length) : 0;
      return {
        id: t.id, name: t.name, idioma: t.language, categoria: t.category,
        status: String(t.status || '').toUpperCase(),
        header: headerFmt,            // NONE | TEXT | IMAGE | VIDEO | DOCUMENT
        header_vars: headerVars,
        body: bodyText, body_vars: nvars,
        botones: btns ? (btns.buttons || []).map(b => b.text || b.type) : [],
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    return json(200, { ok: true, total: lista.length, plantillas: lista });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('crm-plantillas', module.exports.handler); } catch (e) {}
