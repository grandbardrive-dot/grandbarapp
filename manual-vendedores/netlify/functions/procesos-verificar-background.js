// ============================================================
//  GrandBar Hub · Function (background) · procesos-verificar-background  (16/12/2026)
//   La dispara procesos-verificar-cron (ver netlify.toml). El trabajo con el ERP
//   no entra en los 30 s de una función programada, por eso va en background.
//  ----------------------------------------------------------
//   Verificación automática de tareas del Agente de Procesos contra el ERP.
//   Hoy cubre la tarea de FACTURACIÓN (puesto facturación / Andrea):
//     el ERP no expone "pedidos pendientes", pero sí las facturas. Si hoy
//     hubo comprobantes FA emitidos (en las dos empresas) → la tarea con
//     fuente 'erp_facturacion' se marca sola (verificado_por='sistema').
//   NO pisa lo que la persona ya cargó a mano (solo inserta si falta la fila).
//   Programada 2 veces al día (después de cada ventana de facturación).
//   Env: HUB_SERVICE_ROLE + credenciales AIKON (las mismas del sync de ventas).
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const ROL_PUESTO = { facturacion: 'facturacion' };

const { loginTodas } = require('./sync-ventas');

async function aikon(url, body, ms = 40000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    const x = await r.text(); try { return JSON.parse(x); } catch { return { _raw: x.slice(0, 200) }; }
  } catch (e) { return { _error: (e && e.message) || String(e) }; } finally { clearTimeout(t); }
}

function hoyAR() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = k => p.find(x => x.type === k).value;
  const y = g('year'), m = g('month'), d = g('day');
  return { iso: `${y}-${m}-${d}`, ddmm: `${d}/${m}/${y}` };
}

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Falta HUB_SERVICE_ROLE' }) };
    const sb = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({ apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json' }, o.headers || {}) }));
    const get = async p => { const r = await sb(p); return r.ok ? r.json() : []; };

    const { iso, ddmm } = hoyAR();

    // ---- 1) ERP: comprobantes emitidos hoy (las dos empresas) ----
    //   FA* = facturas · NC* = notas de crédito. Contamos ambos de una sola pasada.
    let fa = 0, nc = 0, erpOk = false, erpNota = ''; const porEmpresaFA = [], porEmpresaNC = [];
    try {
      const ctxs = await loginTodas();
      for (const ctx of ctxs) {
        const jc = await aikon(ctx.urlCuenta + '/IS3/ListarComprobantes', { cuenta: ctx.cuenta, token: ctx.token, FechaDesde: ddmm, FechaHasta: ddmm });
        const lista = Array.isArray(jc.lista) ? jc.lista : (Array.isArray(jc) ? jc : null);
        if (!Array.isArray(lista)) { erpNota = 'ListarComprobantes no devolvió lista (' + JSON.stringify(jc).slice(0, 120) + ')'; continue; }
        const vivos = lista.filter(c => !c.FechaAnulacion);
        const nFa = vivos.filter(c => /^FA/i.test(String(c.Codigo || ''))).length;
        const nNc = vivos.filter(c => /^NC/i.test(String(c.Codigo || ''))).length;
        fa += nFa; nc += nNc;
        porEmpresaFA.push('empresa ' + ctx.empresa + ': ' + nFa);
        porEmpresaNC.push('empresa ' + ctx.empresa + ': ' + nNc);
      }
      erpOk = true;
    } catch (e) { erpNota = 'ERP: ' + ((e && e.message) || String(e)); }

    if (!erpOk) return { statusCode: 502, headers, body: JSON.stringify({ ok: false, fecha: iso, error: erpNota }) };

    // Hora del chequeo (ART) para dejar constancia en la justificación.
    const horaChequeo = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Mendoza', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    const detFactura = 'El ERP registró ' + fa + (fa === 1 ? ' factura' : ' facturas') + ' emitida' + (fa === 1 ? '' : 's') + ' hoy (' + porEmpresaFA.join(' · ') + '). Chequeado a las ' + horaChequeo + ' hs.';
    // NC: tarea reactiva. El ERP solo expone NC emitidas (no "pendientes"), así que:
    //   hubo NC  → hecha, con el detalle de cuántas.
    //   sin NC   → hecha igual: no había nada que emitir (no tiene sentido colgarla pendiente).
    const detNC = nc > 0
      ? ('El ERP registró ' + nc + (nc === 1 ? ' nota de crédito emitida' : ' notas de crédito emitidas') + ' hoy (' + porEmpresaNC.join(' · ') + '). Chequeado a las ' + horaChequeo + ' hs.')
      : ('No hubo notas de crédito para emitir hoy (el ERP no registró ninguna). Chequeado a las ' + horaChequeo + ' hs.');
    const condiciones = {
      erp_facturacion: { ok: fa > 0, detalle: detFactura },
      erp_nc: { ok: true, detalle: detNC },
    };

    // ---- 2) Marcar las tareas 'auto' cuyo ERP ya dio OK (sin pisar lo cargado) ----
    const tareas = await get('procesos_tareas?verificacion=eq.auto&activa=eq.true&select=id,puesto,clave,fuente');
    let marcadas = 0; const detalle = [];
    for (const t of (Array.isArray(tareas) ? tareas : [])) {
      const cond = condiciones[t.fuente];
      if (!cond || cond.ok !== true) continue;                // esta fuente no la verificamos (o no se cumplió)
      const roles = Object.keys(ROL_PUESTO).filter(r => ROL_PUESTO[r] === t.puesto);
      if (!roles.length) continue;
      const gente = await get('usuarios?rol=in.(' + roles.map(encodeURIComponent).join(',') + ')&activo=neq.false&select=id');
      for (const u of (Array.isArray(gente) ? gente : [])) {
        const ya = await get('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(u.id) + '&tarea_id=eq.' + t.id + '&fecha=eq.' + iso + '&select=id,verificado_por,detalle');
        const fila = (Array.isArray(ya) && ya.length) ? ya[0] : null;
        if (fila) {
          // Nunca pisamos una marca manual. Si la puso el sistema, refrescamos el detalle
          // (para que una corrida más tardía refleje lo último del ERP, ej. NC emitidas a la tarde).
          if (fila.verificado_por === 'sistema' && fila.detalle !== cond.detalle) {
            const r = await sb('procesos_cumplimiento?id=eq.' + fila.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ detalle: cond.detalle, updated_at: new Date().toISOString() }) });
            if (r.ok) { marcadas++; detalle.push(t.clave + '↻' + u.id.slice(0, 8)); }
          }
          continue;
        }
        const row = { usuario_id: u.id, puesto: t.puesto, tarea_id: t.id, clave: t.clave, fecha: iso, estado: 'hecha', verificado_por: 'sistema', detalle: cond.detalle, hecho_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        const r = await sb('procesos_cumplimiento', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
        if (r.ok) { marcadas++; detalle.push(t.clave + '→' + u.id.slice(0, 8)); }
      }
    }

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, fecha: iso, facturas_hoy: fa, nc_hoy: nc, marcadas, detalle }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: (e && e.message) || String(e) }) };
  }
};

try { module.exports.handler = require('./_errores').conErrores('procesos-verificar-background', module.exports.handler); } catch (e) {}
