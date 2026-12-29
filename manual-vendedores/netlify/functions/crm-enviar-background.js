// ============================================================
//  GrandBar Hub · Function (background) · crm-enviar-background
//  Envío masivo del CRM propio: manda una plantilla de WhatsApp (con placa o
//  sin ella) a toda la lista de destinatarios, por la API oficial de Meta, y va
//  guardando el resultado en crm_envios (para ver el avance y las métricas).
//  Background = no corta aunque sean cientos. La UI dispara y hace polling de
//  crm-campanias?id=.
//  POST { campania_id, nombre, plantilla, idioma, header, imagen_url,
//         header_params[], body_params[], destinatarios:[{codigo,nombre,telefono,vendedor,tipo}],
//         segmento }
//  body_params admite el token {nombre} → se reemplaza por el nombre de cada cliente.
//  Env: WA_CRM_TOKEN, WA_CRM_WABA_ID (número propio 639), COBRANZAS_SERVICE_ROLE.
// ============================================================
const { COB_URL, soloDig, quienEres, waPhoneId } = require('./_crm');

const dormir = ms => new Promise(r => setTimeout(r, ms));

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  // Disparo interno del cron de programados: header x-crm-cron con el secreto → sin sesión de Portal.
  const cronSecret = process.env.CRM_CRON_SECRET;
  const cronHdr = event.headers['x-crm-cron'] || event.headers['X-Crm-Cron'] || '';
  let creadoPor;
  if (cronSecret && cronHdr && cronHdr === cronSecret) {
    let bb; try { bb = JSON.parse(event.body || '{}'); } catch {}
    creadoPor = (bb && bb.creado_por) || 'Programado';
  } else {
    const q = await quienEres(event);
    if (q.error) return q.error;   // sin permiso → no hace nada
    creadoPor = q.nombre;
  }
  const WA_TOKEN = process.env.WA_CRM_TOKEN;
  const PHONE_ID = await waPhoneId();   // WA_CRM_PHONE_ID, o se descubre desde WA_CRM_WABA_ID
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  if (!WA_TOKEN || !PHONE_ID) return { statusCode: 500, body: 'Faltan WA_CRM_TOKEN / WA_CRM_WABA_ID (no se pudo resolver el número del CRM)' };
  if (!service) return { statusCode: 500, body: 'Falta COBRANZAS_SERVICE_ROLE' };

  let b; try { b = JSON.parse(event.body || '{}'); } catch { return { statusCode: 400, body: 'JSON inválido' }; }
  const campId = b.campania_id;
  const plantilla = b.plantilla, idioma = b.idioma || 'es';
  const dest = Array.isArray(b.destinatarios) ? b.destinatarios : [];
  if (!campId || !plantilla || !dest.length) return { statusCode: 400, body: 'Falta campania_id, plantilla o destinatarios' };

  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(o.headers || {}) } });

  // 1) Crear la campaña + filas pendientes (dedup por teléfono).
  const vistos = new Set();
  const limpios = dest.filter(d => { const t = soloDig(d.telefono); if (t.length < 8 || vistos.has(t)) return false; vistos.add(t); d.telefono = t; return true; });

  await cob('crm_campanias', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: campId, nombre: b.nombre || plantilla, plantilla, idioma, imagen_url: b.imagen_url || null, params: { header: b.header_params || [], body: b.body_params || [] }, segmento: b.segmento || null, total: limpios.length, creado_por: creadoPor, estado: 'enviando' }) });

  for (let i = 0; i < limpios.length; i += 500) {
    const chunk = limpios.slice(i, i + 500).map(d => ({ campania_id: campId, codigo: d.codigo || null, nombre: d.nombre || null, telefono: d.telefono, estado: 'pendiente' }));
    await cob('crm_envios', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(chunk) });
  }

  // 2) Armar y mandar la plantilla a cada uno.
  const header = String(b.header || 'NONE').toUpperCase();
  const headerParams = Array.isArray(b.header_params) ? b.header_params : [];
  const bodyParams = Array.isArray(b.body_params) ? b.body_params : [];
  const subst = (t, nombre) => String(t == null ? '' : t).replace(/\{nombre\}/gi, nombre || 'Cliente');

  for (const d of limpios) {
    const components = [];
    if (header === 'IMAGE' && b.imagen_url) components.push({ type: 'header', parameters: [{ type: 'image', image: { link: b.imagen_url } }] });
    else if (header === 'TEXT' && headerParams.length) components.push({ type: 'header', parameters: headerParams.map(t => ({ type: 'text', text: subst(t, d.nombre) })) });
    if (bodyParams.length) components.push({ type: 'body', parameters: bodyParams.map(t => ({ type: 'text', text: subst(t, d.nombre) })) });

    const payload = { messaging_product: 'whatsapp', to: d.telefono, type: 'template', template: { name: plantilla, language: { code: idioma }, components } };
    let estado = 'enviado', message_id = null, errTxt = null;
    try {
      const r = await fetch('https://graph.facebook.com/v21.0/' + PHONE_ID + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.messages && j.messages[0]) { message_id = j.messages[0].id; }
      else { estado = 'error'; errTxt = (j.error && (j.error.message || j.error.error_data && j.error.error_data.details)) || ('HTTP ' + r.status); }
    } catch (e) { estado = 'error'; errTxt = (e && e.message) || String(e); }

    await cob('crm_envios?campania_id=eq.' + campId + '&telefono=eq.' + encodeURIComponent(d.telefono), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado, message_id, error: errTxt }) });
    await dormir(120);   // ~8/seg, prudente para no pegarle al rate limit
  }

  await cob('crm_campanias?id=eq.' + campId, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'terminada' }) });
  return { statusCode: 200, body: 'ok' };
};
