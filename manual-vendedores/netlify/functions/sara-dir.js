// ============================================================
//  GrandBar Hub · Function · sara-dir  (Sara ejecutiva, 22/12/2026)
//
//  Burbuja consultiva SOLO para Direccion. Responde preguntas de negocio
//  con los numeros reales del panel. Esta function hace lo rapido (estado,
//  recibir la pregunta, reintentar); pensar la respuesta lo hace
//  sara-dir-background y la pantalla consulta cada un par de segundos.
//
//    GET  ?que=estado    puede usarla? estado de la charla
//    GET  ?que=charla    la charla propia (lo que ve la persona)
//    POST {accion:'enviar', texto}
//         {accion:'reintentar'}
//         {accion:'nuevo'}   arranca un tema nuevo (limpia la charla)
//
//  Env: HUB_SERVICE_ROLE (y las de sara-dir-background)
// ============================================================

const S = require('./_sara-dir');
const { json, sb, leer } = S;

const MAX_TEXTO  = 4000;
const MAX_CHARLA = 600000;
const TRABADA_MS = 4 * 60 * 1000;

const limpio = (s, max) => String(s == null ? '' : s).replace(/\r\n/g, '\n').trim().slice(0, max);
const trabada = c => ['pensando', 'trabajando'].includes(c.estado) && (!c.pensando_desde || Date.now() - new Date(c.pensando_desde).getTime() > TRABADA_MS);

// Del historial crudo se arma solo lo que ve la persona: su texto y el de Sara.
function vistaDe(charla) {
  const out = [];
  const empujar = (de, texto) => {
    if (!texto || !String(texto).trim()) return;
    const ult = out[out.length - 1];
    if (ult && ult.de === de && de === 'sara') ult.texto += '\n\n' + texto;
    else out.push({ de, texto: String(texto) });
  };
  for (const m of charla.mensajes || []) {
    if (m.role === 'user') {
      if (typeof m.content === 'string') empujar('yo', m.content);
      else (m.content || []).forEach(b => { if (b.type === 'text') empujar('yo', b.text); });
    } else if (m.role === 'assistant') {
      for (const b of (Array.isArray(m.content) ? m.content : [])) {
        if (b.type === 'text') empujar('sara', b.text);
      }
    }
  }
  return out;
}

exports.handler = async (event) => {
  try {
    if (!process.env.HUB_SERVICE_ROLE) return json(500, { error: 'Falta configurar HUB_SERVICE_ROLE en Netlify.' });
    const yo = await S.quienEs(event);
    if (!yo) return json(401, { error: 'Se vencio la sesion. Volve a entrar al Portal.' });
    if (!yo.activo) return json(403, { error: 'Tu acceso esta desactivado.' });

    const uid = encodeURIComponent(yo.id);
    const puede = S.puedeEjecutiva(yo);

    const miCharla = async () => (await leer('sara_dir_charlas?usuario_id=eq.' + uid + '&select=*'))[0] || null;
    async function asegurarCharla() {
      let c = await miCharla();
      if (c) return c;
      const r = await sb('sara_dir_charlas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ usuario_id: yo.id }) });
      const filas = await r.json().catch(() => []);
      return (Array.isArray(filas) && filas[0]) || (await miCharla());
    }
    const patchCharla = (campos) => sb('sara_dir_charlas?usuario_id=eq.' + uid,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...campos, updated_at: new Date().toISOString() }) });

    async function despertar() {
      const base = process.env.URL || 'https://portalgrandbar.com';
      try {
        const r = await fetch(base + '/.netlify/functions/sara-dir-background', {
          method: 'POST', headers: { Authorization: 'Bearer ' + yo.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ t: Date.now() }),
        });
        if (r.status >= 400) throw new Error('HTTP ' + r.status);
        return true;
      } catch (e) {
        await patchCharla({ estado: 'error', error: 'No pude arrancar (' + (e.message || e) + '). Proba de nuevo.' });
        return false;
      }
    }

    // ══════════ LECTURA ══════════
    if (event.httpMethod === 'GET') {
      const p = event.queryStringParameters || {};

      if (p.que === 'charla') {
        if (!puede) return json(200, { charla: { estado: 'listo', vista: [], error: null, trabada: false } });
        const c = await miCharla();
        if (!c) return json(200, { charla: { estado: 'listo', vista: [], error: null, trabada: false } });
        return json(200, { charla: { estado: c.estado, error: c.error, trabada: trabada(c), vista: vistaDe(c) } });
      }

      // estado (lo que pregunta la burbuja al cargar)
      const c = puede ? await miCharla() : null;
      return json(200, {
        yo: { nombre: yo.nombre, rol: yo.rol },
        habilitada: puede,
        estado: c ? c.estado : 'listo',
        trabada: c ? trabada(c) : false,
        hay_mensajes: !!(c && Array.isArray(c.mensajes) && c.mensajes.some(m => m.role === 'assistant')),
      });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Metodo no permitido' });
    if (!puede) return json(403, { error: 'Sara ejecutiva es para Direccion.' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}

    if (b.accion === 'nuevo') {
      await asegurarCharla();
      await patchCharla({ mensajes: [], estado: 'listo', error: null, pensando_desde: null });
      return json(200, { ok: true });
    }

    const c = await asegurarCharla();
    if (!c) return json(502, { error: 'No pude empezar.' });

    if (b.accion === 'reintentar') {
      const mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
      const ult = mensajes[mensajes.length - 1];
      if (!ult || ult.role === 'assistant') { await patchCharla({ estado: 'listo', error: null }); return json(200, { ok: true }); }
      await patchCharla({ estado: 'pensando', pensando_desde: new Date().toISOString(), error: null });
      await despertar();
      return json(200, { ok: true });
    }

    if (b.accion === 'enviar') {
      if (['pensando', 'trabajando'].includes(c.estado) && !trabada(c)) return json(409, { error: 'Esperá, todavia estoy con lo anterior.' });
      const texto = limpio(b.texto, MAX_TEXTO);
      if (!texto) return json(400, { error: 'Escribí algo.' });

      let mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
      let forzar = false;
      if (JSON.stringify(mensajes).length > MAX_CHARLA) { mensajes = []; forzar = true; }
      while (mensajes.length && mensajes[mensajes.length - 1].role === 'system') { mensajes.pop(); forzar = true; }

      mensajes.push({ role: 'user', content: texto });

      const hoy = S.hoyAR();
      const avisarFecha = forzar || c.ultima_fecha !== hoy || !mensajes.some(m => m.role === 'assistant');
      if (avisarFecha) mensajes.push({ role: 'system', content: S.notaDeSistema(yo.nombre) });

      await patchCharla({ mensajes, estado: 'pensando', pensando_desde: new Date().toISOString(), error: null, ultima_fecha: hoy });
      await despertar();
      return json(200, { ok: true });
    }

    return json(400, { error: 'Accion desconocida: ' + b.accion });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

module.exports.handler = require('./_errores').conErrores('sara-dir', module.exports.handler);
