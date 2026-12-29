// ============================================================
//  GrandBar Hub · Function · entrevistador  (El asistente que aprende, 22/12/2026)
//
//  Una burbuja de ayuda que aparece en todos los portales. Conversa con
//  cada persona de GrandBar, le da una mano y, charlando, va entendiendo
//  su trabajo. Lo que recopila lo ve SOLO Direccion (entrevistador-dir).
//
//  Esta function hace lo rapido (estado, saludo del dia, recibir el
//  mensaje, y la vista de Direccion). Pensar la respuesta lo hace
//  entrevistador-background y la pantalla consulta cada un par de segundos.
//
//    GET  ?que=estado                hay que saludar hoy? estado de la charla
//    GET  ?que=charla                la charla propia, como la ve la persona
//    GET  ?que=direccion             (Direccion) perfil de cada persona
//    GET  ?que=persona&usuario=      (Direccion) el detalle de una persona
//    POST {accion:'saludo'}          dispara el saludo proactivo del dia
//         {accion:'enviar', texto}
//         {accion:'reintentar'}
//
//  Env: HUB_SERVICE_ROLE (y las de entrevistador-background)
// ============================================================

const E = require('./_entrevistador');
const DATOS = require('./_sara-datos');
const { json, sb, leer } = E;

const MAX_TEXTO  = 4000;
const MAX_CHARLA = 600000;         // caracteres del historial: mas que esto, se reinicia (el perfil da continuidad)
const TRABADA_MS = 4 * 60 * 1000;
const SENTINELA  = '[[saludo-del-dia]]';

const limpio = (s, max) => String(s == null ? '' : s).replace(/\r\n/g, '\n').trim().slice(0, max);
// Se cuenta desde la ultima señal de vida: mientras consulta datos, updated_at se va moviendo.
const trabada = c => ['pensando', 'trabajando'].includes(c.estado) && (!c.pensando_desde
  || Date.now() - Math.max(new Date(c.pensando_desde).getTime(), new Date(c.updated_at || 0).getTime()) > TRABADA_MS);

// Del historial crudo se arma solo lo que ve la persona: su texto y el del
// asistente. Las notas internas (sentinela, sistema) y lo que toma por dentro
// (guardar_conocimiento, etc.) no se muestran.
function vistaDe(charla) {
  const out = [];
  const empujar = (de, texto) => {
    if (!texto || !String(texto).trim()) return;
    const ult = out[out.length - 1];
    if (ult && ult.de === de && de === 'asistente') ult.texto += '\n\n' + texto;
    else out.push({ de, texto: String(texto) });
  };
  for (const m of charla.mensajes || []) {
    if (m.role === 'user') {
      if (typeof m.content === 'string') { if (m.content !== SENTINELA) empujar('yo', m.content); }
      else (m.content || []).forEach(b => { if (b.type === 'text' && b.text !== SENTINELA) empujar('yo', b.text); });
    } else if (m.role === 'assistant') {
      for (const b of (Array.isArray(m.content) ? m.content : [])) {
        if (b.type === 'text') empujar('asistente', b.text);
      }
    }
  }
  return out;
}

exports.handler = async (event) => {
  try {
    if (!process.env.HUB_SERVICE_ROLE) return json(500, { error: 'Falta configurar HUB_SERVICE_ROLE en Netlify.' });
    const yo = await E.quienEs(event);
    if (!yo) return json(401, { error: 'Se vencio la sesion. Volve a entrar al Portal.' });
    if (!yo.activo) return json(403, { error: 'Tu acceso esta desactivado.' });

    const uid = encodeURIComponent(yo.id);
    const esDireccion = E.ROLES_DIRECCION.includes(yo.rol);
    const puedeSara = E.habilitada(yo);   // mientras se prueba: solo la lista SARA_ALLOW

    // La charla de la persona (una sola, se crea la primera vez).
    const miCharla = async () => (await leer('entrevistador_charlas?usuario_id=eq.' + uid + '&select=*'))[0] || null;
    async function asegurarCharla() {
      let c = await miCharla();
      if (c) return c;
      const r = await sb('entrevistador_charlas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ usuario_id: yo.id }) });
      const filas = await r.json().catch(() => []);
      return (Array.isArray(filas) && filas[0]) || (await miCharla());
    }
    const patchCharla = (campos) => sb('entrevistador_charlas?usuario_id=eq.' + uid,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...campos, updated_at: new Date().toISOString() }) });

    // Que puede consultar esta persona, en una linea. Si no se puede armar, se sigue sin eso.
    const puestoDe = () => Promise.race([DATOS.describir(yo).catch(() => ''), new Promise(z => setTimeout(z, 4000, ''))]);

    async function despertar() {
      const base = process.env.URL || 'https://portalgrandbar.com';
      try {
        const r = await fetch(base + '/.netlify/functions/entrevistador-background', {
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

      // Direccion: perfil de cada persona
      if (p.que === 'direccion') {
        if (!esDireccion) return json(403, { error: 'Esto lo ve Direccion.' });
        const [perfiles, charlas, gente, conoc, procs] = await Promise.all([
          leer('entrevistador_perfil?select=*'),
          leer('entrevistador_charlas?select=usuario_id,updated_at,created_at'),
          leer('usuarios?activo=eq.true&select=id,nombre,rol&order=nombre'),
          leer('entrevistador_conocimiento?activa=eq.true&select=usuario_id'),
          leer('procesos_descubiertos?select=usuario_id,estado'),
        ]);
        const perfilDe = Object.fromEntries(perfiles.map(x => [x.usuario_id, x]));
        const charlaDe = Object.fromEntries(charlas.map(x => [x.usuario_id, x]));
        const nConoc = {}; conoc.forEach(x => { nConoc[x.usuario_id] = (nConoc[x.usuario_id] || 0) + 1; });
        const nProc = {}; procs.forEach(x => { nProc[x.usuario_id] = (nProc[x.usuario_id] || 0) + 1; });
        const filas = gente.map(u => {
          const pf = perfilDe[u.id], ch = charlaDe[u.id];
          return {
            usuario_id: u.id, nombre: u.nombre, rol: u.rol,
            resumen: pf ? pf.resumen : null,
            n_conocimiento: nConoc[u.id] || 0,
            n_procesos: nProc[u.id] || 0,
            charlo: ch ? (ch.updated_at || ch.created_at) : null,
          };
        }).sort((a, b) => (b.n_conocimiento + b.n_procesos) - (a.n_conocimiento + a.n_procesos));
        return json(200, { gente: filas });
      }

      // Direccion: detalle de una persona
      if (p.que === 'persona') {
        if (!esDireccion) return json(403, { error: 'Esto lo ve Direccion.' });
        const u = String(p.usuario || '');
        if (!u) return json(400, { error: 'Falta la persona.' });
        const [perfil, conocimiento, procesos, charla, usuario] = await Promise.all([
          E.perfilDe(u),
          E.conocimientoDe(u),
          leer('procesos_descubiertos?usuario_id=eq.' + encodeURIComponent(u) + '&select=*&order=created_at.desc'),
          leer('entrevistador_charlas?usuario_id=eq.' + encodeURIComponent(u) + '&select=*'),
          leer('usuarios?id=eq.' + encodeURIComponent(u) + '&select=nombre,rol'),
        ]);
        return json(200, {
          persona: usuario[0] || null, perfil, conocimiento, procesos,
          charla: charla[0] ? vistaDe(charla[0]) : [],
        });
      }

      // La charla propia
      if (p.que === 'charla') {
        const c = await miCharla();
        if (!c) return json(200, { charla: { estado: 'listo', vista: [], error: null, trabada: false } });
        return json(200, { charla: { estado: c.estado, error: c.error, trabada: trabada(c), vista: vistaDe(c) } });
      }

      // estado (lo que pregunta la burbuja al cargar)
      const c = await miCharla();
      const hoy = E.hoyAR();
      return json(200, {
        yo: { nombre: yo.nombre, rol: yo.rol }, es_direccion: esDireccion,
        habilitada: puedeSara,
        saludar_hoy: puedeSara && (!c || c.saludo_fecha !== hoy),
        estado: c ? c.estado : 'listo',
        trabada: c ? trabada(c) : false,
        hay_mensajes: !!(c && Array.isArray(c.mensajes) && c.mensajes.some(m => m.role === 'assistant')),
      });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Metodo no permitido' });
    let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}
    // Mientras se prueba, charlar con Sara solo lo pueden los de SARA_ALLOW.
    if (!puedeSara) return json(200, { ok: false, habilitada: false });

    // ── Saludo proactivo del dia ──
    if (b.accion === 'saludo') {
      const c = await asegurarCharla();
      if (!c) return json(502, { error: 'No pude empezar.' });
      const hoy = E.hoyAR();
      if (c.saludo_fecha === hoy) return json(200, { ok: true, ya: true });  // ya salude hoy
      if (['pensando', 'trabajando'].includes(c.estado) && !trabada(c)) return json(200, { ok: true, ocupado: true });

      let mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
      if (JSON.stringify(mensajes).length > MAX_CHARLA) mensajes = [];
      while (mensajes.length && mensajes[mensajes.length - 1].role === 'system') mensajes.pop();

      const [perfil, conocimiento, puesto] = await Promise.all([E.perfilDe(yo.id), E.conocimientoDe(yo.id), puestoDe()]);
      mensajes.push({ role: 'user', content: SENTINELA });
      mensajes.push({ role: 'system', content: E.notaDeSistema(yo.nombre, { perfil, conocimiento, puesto }, { avisarFecha: true, saludar: true }) });

      await patchCharla({ mensajes, estado: 'pensando', pensando_desde: new Date().toISOString(), error: null, saludo_fecha: hoy, ultima_fecha: hoy });
      await despertar();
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
      if (['pensando', 'trabajando'].includes(c.estado) && !trabada(c)) return json(409, { error: 'Esperá, todavia estoy respondiendo lo anterior.' });
      const texto = limpio(b.texto, MAX_TEXTO);
      if (!texto) return json(400, { error: 'Escribí algo.' });

      let mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
      let forzar = false;
      if (JSON.stringify(mensajes).length > MAX_CHARLA) { mensajes = []; forzar = true; }
      while (mensajes.length && mensajes[mensajes.length - 1].role === 'system') { mensajes.pop(); forzar = true; }

      mensajes.push({ role: 'user', content: texto });

      const hoy = E.hoyAR();
      const avisarFecha = forzar || c.ultima_fecha !== hoy || !mensajes.some(m => m.role === 'assistant');
      if (avisarFecha) {
        const [perfil, conocimiento, puesto] = await Promise.all([E.perfilDe(yo.id), E.conocimientoDe(yo.id), puestoDe()]);
        mensajes.push({ role: 'system', content: E.notaDeSistema(yo.nombre, { perfil, conocimiento, puesto }, { avisarFecha: true, saludar: false }) });
      }

      await patchCharla({ mensajes, estado: 'pensando', pensando_desde: new Date().toISOString(), error: null, ultima_fecha: hoy });
      await despertar();
      return json(200, { ok: true });
    }

    return json(400, { error: 'Accion desconocida: ' + b.accion });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

module.exports.handler = require('./_errores').conErrores('entrevistador', module.exports.handler);
