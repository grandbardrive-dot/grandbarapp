// ============================================================
//  GrandBar Hub · Function · procesos-alertas  (16/12/2026)
//   Las alertas de "Rita", el Agente de Procesos. La dispara procesos-alertas-cron
//   cada 20 min en horario laboral (ver netlify.toml). Avisa (push + campanita) a
//   cada persona:
//     · RECORDATORIO  cuando llega la hora de una tarea y sigue pendiente.
//     · VENCIDA       cuando pasó la hora +30 min y no la hizo.
//     · ESCALADO      a la jefa (rol administración) al final del día si quedan
//                     tareas de la persona sin hacer.
//   No repite: cada aviso se registra en procesos_alertas (único por persona+clave+día).
//   Solo tareas diarias que dependen de la persona (las 'auto' las verifica el ERP).
//   Env: HUB_SERVICE_ROLE.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const ROL_PUESTO = { facturacion: 'facturacion' };
const JEFES = ['administracion'];      // reciben el escalado (Brenda)
const GRACIA_MIN = 30;                 // minutos después de la hora para considerarla vencida
const HORA_ESCALADO = 18 * 60;         // 18:00 ART: escala lo que quedó sin hacer

const { pushA } = require('./_notificar');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
function ahoraAR() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = k => p.find(x => x.type === k).value;
  return { iso: `${g('year')}-${g('month')}-${g('day')}`, min: (+g('hour')) * 60 + (+g('minute')) };
}
const hm2min = s => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; };

exports.handler = async () => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const sb = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({ apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json' }, o.headers || {}) }));
    const get = async p => { const r = await sb(p); return r.ok ? r.json() : []; };

    const { iso, min } = ahoraAR();

    // Marca un aviso como enviado (atómico); devuelve true solo la 1ª vez.
    const nuevo = async (usuario_id, clave) => {
      const r = await sb('procesos_alertas', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ usuario_id, clave, fecha: iso }) });
      if (!r.ok) return false; const l = await r.json(); return Array.isArray(l) && l.length > 0;
    };
    const avisar = async (uid, icono, titulo, detalle, link) => {
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: uid, icono, titulo, detalle, link }) }); } catch (e) {}
      try { await pushA(sb, uid, { title: icono + ' ' + titulo, body: detalle, url: '/' + link }); } catch (e) {}
    };

    const jefes = await get('usuarios?rol=in.(' + JEFES.map(encodeURIComponent).join(',') + ')&activo=neq.false&select=id');
    const jefesIds = (Array.isArray(jefes) ? jefes : []).map(j => j.id);

    let recordatorios = 0, vencidas = 0, escalados = 0;

    for (const puesto of Object.values(ROL_PUESTO).filter((v, i, a) => a.indexOf(v) === i)) {
      const roles = Object.keys(ROL_PUESTO).filter(r => ROL_PUESTO[r] === puesto);
      const tareas = await get('procesos_tareas?puesto=eq.' + encodeURIComponent(puesto) + '&activa=eq.true&frecuencia=eq.diaria&verificacion=neq.auto&select=id,clave,nombre,horarios');
      const gente = await get('usuarios?rol=in.(' + roles.map(encodeURIComponent).join(',') + ')&activo=neq.false&select=id,nombre');
      if (!Array.isArray(tareas) || !tareas.length || !Array.isArray(gente) || !gente.length) continue;

      for (const u of gente) {
        const cumpl = await get('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(u.id) + '&fecha=eq.' + iso + '&estado=eq.hecha&select=tarea_id');
        const hechas = new Set((Array.isArray(cumpl) ? cumpl : []).map(c => c.tarea_id));
        let pendientesPersona = 0;

        for (const t of tareas) {
          if (hechas.has(t.id)) continue;
          pendientesPersona++;
          const hs = (Array.isArray(t.horarios) ? t.horarios : []).map(hm2min).filter(x => x != null).sort((a, b) => a - b);
          for (const h of hs) {
            if (min >= h && min < h + GRACIA_MIN) {
              if (await nuevo(u.id, 'rec|' + t.id + '|' + h)) { await avisar(u.id, '⏰', 'Es hora de: ' + t.nombre, 'Cuando la termines, cargala en Mi día.', 'mi-dia.html'); recordatorios++; }
            } else if (min >= h + GRACIA_MIN) {
              if (await nuevo(u.id, 'venc|' + t.id + '|' + h)) { await avisar(u.id, '🔴', 'Se te venció: ' + t.nombre, 'Resolvela y cargala. El día no cierra hasta que esté.', 'mi-dia.html'); vencidas++; }
            }
          }
        }

        // Escalado a la jefa al final del día
        if (min >= HORA_ESCALADO && pendientesPersona > 0) {
          if (await nuevo(u.id, 'escal')) {
            const det = (u.nombre || 'Una persona') + ' terminó el día con ' + pendientesPersona + (pendientesPersona === 1 ? ' tarea sin hacer' : ' tareas sin hacer') + '.';
            for (const jid of jefesIds) await avisar(jid, '🚨', 'Procesos sin cerrar · ' + (u.nombre || ''), det, 'panel-procesos.html');
            escalados++;
          }
        }
      }
    }

    return json(200, { ok: true, fecha: iso, min, recordatorios, vencidas, escalados });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('procesos-alertas', module.exports.handler); } catch (e) {}
