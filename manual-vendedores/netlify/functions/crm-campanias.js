// ============================================================
//  GrandBar Hub · Function · crm-campanias
//  Lista las campañas del CRM, o el detalle/avance de una (?id=). Las métricas
//  (entregado/leído/fallido) se cruzan con los estados que guarda el webhook en
//  wa_eventos, por message_id.
//  GET            → últimas campañas
//  GET ?id=UUID   → una campaña: avance + conteos + lista de envíos
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================
const { json, cob, todo, quienEres } = require('./_crm');

// status de Meta → nuestro estado
const MAP = { sent: 'enviado', delivered: 'entregado', read: 'leido', failed: 'error' };
const RANK = { pendiente: 0, enviado: 1, entregado: 2, leido: 3, error: 4 };

exports.handler = async (event) => {
  try {
    const q = await quienEres(event);
    if (q.error) return q.error;
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE en Netlify.' });
    const cobF = cob(service);
    const id = (event.queryStringParameters || {}).id;

    if (!id) {
      const camps = await cobF('crm_campanias?select=id,nombre,plantilla,total,estado,creado_por,created_at&order=created_at.desc&limit=40').then(r => r.json());
      return json(200, { ok: true, campanias: Array.isArray(camps) ? camps : [] });
    }

    const [campArr, envios] = await Promise.all([
      cobF('crm_campanias?id=eq.' + encodeURIComponent(id) + '&select=*').then(r => r.json()),
      todo(cobF, 'crm_envios?campania_id=eq.' + encodeURIComponent(id) + '&select=codigo,nombre,telefono,estado,message_id,error'),
    ]);
    const camp = (Array.isArray(campArr) ? campArr : [])[0];
    if (!camp) return json(404, { error: 'Campaña no encontrada' });

    // Estados reales desde wa_eventos (por message_id), el más avanzado por mensaje.
    const ids = envios.map(e => e.message_id).filter(Boolean);
    const estadoMsg = {};
    for (let i = 0; i < ids.length; i += 150) {
      const lote = ids.slice(i, i + 150);
      const inList = '(' + lote.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',') + ')';
      const evs = await cobF('wa_eventos?tipo=eq.status&message_id=in.' + encodeURIComponent(inList) + '&select=message_id,estado,error_titulo&order=creado_en.asc').then(r => r.json()).catch(() => []);
      (Array.isArray(evs) ? evs : []).forEach(ev => {
        const st = MAP[String(ev.estado || '').toLowerCase()] || null;
        if (!st) return;
        const prev = estadoMsg[ev.message_id];
        if (!prev || RANK[st] > RANK[prev.estado]) estadoMsg[ev.message_id] = { estado: st, error: ev.error_titulo || null };
      });
    }

    const filas = envios.map(e => {
      const real = e.message_id && estadoMsg[e.message_id];
      const estado = real ? real.estado : e.estado;
      return { codigo: e.codigo, nombre: e.nombre, telefono: e.telefono, estado, error: (real && real.error) || e.error || null };
    });

    const cnt = { total: filas.length, pendiente: 0, enviado: 0, entregado: 0, leido: 0, error: 0 };
    filas.forEach(f => { cnt[f.estado] = (cnt[f.estado] || 0) + 1; });

    return json(200, { ok: true, campania: camp, conteos: cnt, envios: filas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('crm-campanias', module.exports.handler); } catch (e) {}
