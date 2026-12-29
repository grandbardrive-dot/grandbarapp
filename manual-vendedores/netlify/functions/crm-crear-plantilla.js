// ============================================================
//  GrandBar Hub · Function · crm-crear-plantilla
//  Crea una plantilla de WhatsApp en nuestra WABA (número propio 639) y la manda
//  a aprobar a Meta. Soporta encabezado Imagen (placa), Texto o ninguno; cuerpo
//  con variable {{1}} (nombre del cliente), pie y botones de respuesta rápida.
//  POST { nombre, categoria, idioma, header_tipo, header_imagen_url, header_texto,
//         body, footer, botones:[] }
//  Env: WA_CRM_TOKEN, WA_CRM_WABA_ID, WA_CRM_APP_ID.
// ============================================================
const { json, quienEres } = require('./_crm');
const WABA = () => process.env.WA_CRM_WABA_ID || '';
const APP = () => process.env.WA_CRM_APP_ID || '';
const TOKEN = () => process.env.WA_CRM_TOKEN || '';

const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9_ ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);

// Sube una imagen de ejemplo a Meta (Resumable Upload) y devuelve el "handle"
// que pide la plantilla para el encabezado de tipo IMAGE.
async function subirImagen(urlImg) {
  const resp = await fetch(urlImg);
  if (!resp.ok) throw new Error('No pude leer la imagen de esa URL (HTTP ' + resp.status + ').');
  let ct = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  if (!/^image\//.test(ct)) ct = 'image/jpeg';
  const buf = Buffer.from(await resp.arrayBuffer());
  if (!buf.length) throw new Error('La imagen vino vacía.');

  const u = new URL('https://graph.facebook.com/v21.0/' + APP() + '/uploads');
  u.searchParams.set('file_name', 'placa.' + (ct.includes('png') ? 'png' : 'jpg'));
  u.searchParams.set('file_length', String(buf.length));
  u.searchParams.set('file_type', ct);
  u.searchParams.set('access_token', TOKEN());
  const s = await fetch(u, { method: 'POST' });
  const sj = await s.json().catch(() => ({}));
  if (!s.ok || !sj.id) throw new Error('No pude iniciar la subida de la imagen: ' + ((sj.error && sj.error.message) || ('HTTP ' + s.status)));

  const up = await fetch('https://graph.facebook.com/v21.0/' + sj.id, {
    method: 'POST', headers: { Authorization: 'OAuth ' + TOKEN(), file_offset: '0', 'Content-Type': ct }, body: buf });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok || !uj.h) throw new Error('No pude subir la imagen a Meta: ' + ((uj.error && uj.error.message) || ('HTTP ' + up.status)));
  return uj.h;
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'POST' && event.httpMethod !== 'DELETE') return json(405, { error: 'Method not allowed' });
    const q = await quienEres(event); if (q.error) return q.error;
    if (!TOKEN()) return json(500, { error: 'Falta WA_CRM_TOKEN en Netlify (CRM).' });
    if (!WABA()) return json(500, { error: 'Falta WA_CRM_WABA_ID en Netlify (CRM).' });
    if (!APP()) return json(500, { error: 'Falta WA_CRM_APP_ID en Netlify (CRM).' });

    // Borrar una plantilla: DELETE ?nombre=<name>
    if (event.httpMethod === 'DELETE') {
      const nom = slug((event.queryStringParameters || {}).nombre || '');
      if (!nom) return json(400, { error: 'Falta el nombre de la plantilla a borrar.' });
      const du = 'https://graph.facebook.com/v21.0/' + WABA() + '/message_templates?name=' + encodeURIComponent(nom);
      const dr = await fetch(du, { method: 'DELETE', headers: { Authorization: 'Bearer ' + TOKEN() } });
      const dj = await dr.json().catch(() => ({}));
      if (!dr.ok || dj.error) return json(502, { error: (dj.error && (dj.error.error_user_msg || dj.error.message)) || 'No se pudo borrar' });
      return json(200, { ok: true, borrada: nom });
    }

    let b; try { b = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON inválido' }); }

    const nombre = slug(b.nombre);
    if (nombre.length < 3) return json(400, { error: 'Poné un nombre de al menos 3 letras.' });
    const categoria = String(b.categoria || 'MARKETING').toUpperCase() === 'UTILITY' ? 'UTILITY' : 'MARKETING';
    const idioma = String(b.idioma || 'es');
    const body = String(b.body || '').trim();
    if (!body) return json(400, { error: 'El cuerpo del mensaje no puede estar vacío.' });
    if (body.length > 1024) return json(400, { error: 'El mensaje es muy largo (máximo 1024 caracteres).' });
    const footer = String(b.footer || '').trim();
    const headerTipo = String(b.header_tipo || 'NONE').toUpperCase();
    const botones = Array.isArray(b.botones) ? b.botones.map(t => String(t || '').trim()).filter(Boolean).slice(0, 3) : [];

    const components = [];

    if (headerTipo === 'IMAGE') {
      if (!b.header_imagen_url) return json(400, { error: 'Subí/pegá la URL de una imagen de ejemplo para la placa.' });
      const handle = await subirImagen(String(b.header_imagen_url).trim());
      components.push({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [handle] } });
    } else if (headerTipo === 'TEXT') {
      const ht = String(b.header_texto || '').trim();
      if (ht) {
        const comp = { type: 'HEADER', format: 'TEXT', text: ht.slice(0, 60) };
        if ((ht.match(/\{\{\s*\d+\s*\}\}/g) || []).length > 0) comp.example = { header_text: ['Juan'] };
        components.push(comp);
      }
    }

    // Meta no permite una variable {{n}} al principio ni al final del cuerpo.
    if (/^\s*\{\{\s*\d+\s*\}\}/.test(body))
      return json(400, { error: 'El nombre del cliente no puede ir al principio del mensaje. Poné una palabra antes, por ejemplo: «Hola {{1}}, …».' });
    if (/\{\{\s*\d+\s*\}\}\s*$/.test(body))
      return json(400, { error: 'El nombre del cliente no puede ir al final del mensaje. Poné una palabra después, por ejemplo: «… un abrazo, {{1}}!».' });

    // Cuerpo + ejemplos para cada variable {{n}}.
    const nvars = (body.match(/\{\{\s*\d+\s*\}\}/g) || []).length;
    const bodyComp = { type: 'BODY', text: body };
    if (nvars > 0) {
      const ej = []; for (let i = 1; i <= nvars; i++) ej.push(i === 1 ? 'Juan' : 'ejemplo');
      bodyComp.example = { body_text: [ej] };
    }
    components.push(bodyComp);

    if (footer) components.push({ type: 'FOOTER', text: footer.slice(0, 60) });
    if (botones.length) components.push({ type: 'BUTTONS', buttons: botones.map(t => ({ type: 'QUICK_REPLY', text: t.slice(0, 25) })) });

    const payload = { name: nombre, language: idioma, category: categoria, components };
    const r = await fetch('https://graph.facebook.com/v21.0/' + WABA() + '/message_templates', {
      method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const e = j.error || {};
      // Meta explica el motivo real en error_user_msg (p.ej. "Ya existe contenido en Spanish…").
      const msg = e.error_user_msg
        ? ((e.error_user_title ? e.error_user_title + ': ' : '') + e.error_user_msg)
        : (e.message || 'Meta rechazó la plantilla');
      return json(502, { error: msg, detalle: e });
    }

    return json(200, { ok: true, id: j.id, nombre, estado: j.status || 'PENDING' });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('crm-crear-plantilla', module.exports.handler); } catch (e) {}
