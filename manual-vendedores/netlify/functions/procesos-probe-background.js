// ============================================================
//  GrandBar Hub · Function (background) · procesos-probe-background  (16/12/2026)
//  SONDA TEMPORAL: averigua si el ERP expone una tabla de PEDIDOS (lo pendiente
//  de facturar) via DtTabla. Reusa el login del sync de ventas. Guarda el
//  resultado (tablas que existen + columnas + 1 muestra) en procesos_probe (HUB).
//  BORRAR cuando terminemos de analizar.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const { loginTodas } = require('./sync-ventas');

async function aikon(url, body, ms = 25000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    const x = await r.text(); try { return JSON.parse(x); } catch { return { _raw: x.slice(0, 160) }; }
  } catch (e) { return { _error: (e && e.message) || String(e) }; } finally { clearTimeout(t); }
}

exports.handler = async () => {
  const srole = process.env.HUB_SERVICE_ROLE;
  const guardar = async data => { try { await fetch(HUB_URL + '/rest/v1/procesos_probe', { method: 'POST', headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ data }) }); } catch (e) {} };
  try {
    const ctxs = await loginTodas();
    const ctx = ctxs[0];
    const TABLAS = ['PEDIDOS', 'PEDIDO', 'NOTAPEDIDO', 'NOTASPEDIDO', 'NOTASDEPEDIDO', 'PEDIDOSCAB', 'PEDIDOCABECERA', 'PREVENTA', 'PREVENTAS', 'RESERVAS', 'REMITOS', 'REMITO', 'ORDENES', 'ORDENVENTA'];
    const out = {};
    for (const tabla of TABLAS) {
      const r = await aikon(ctx.urlCuenta + '/IS3/DtTabla', { cuenta: ctx.cuenta, token: ctx.token, tabla }, 18000);
      const lista = Array.isArray(r.lista) ? r.lista : (Array.isArray(r.retorno) ? r.retorno : (Array.isArray(r) ? r : null));
      if (Array.isArray(lista)) out[tabla] = { existe: true, filas: lista.length, columnas: lista[0] ? Object.keys(lista[0]) : [], muestra: lista[0] || null };
      else out[tabla] = { existe: false, nota: (r._raw || r._error || JSON.stringify(r).slice(0, 120)) };
    }
    // ¿Los pedidos son un "comprobante" con otro código? Miramos los prefijos de ayer y hoy.
    const prefijos = {}; const fechas = [];
    const d = new Date(); for (let i = 0; i < 2; i++) { const x = new Date(d.getTime() - i * 86400000); fechas.push(`${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`); }
    for (const f of fechas) {
      const jc = await aikon(ctx.urlCuenta + '/IS3/ListarComprobantes', { cuenta: ctx.cuenta, token: ctx.token, FechaDesde: f, FechaHasta: f }, 25000);
      const lista = Array.isArray(jc.lista) ? jc.lista : (Array.isArray(jc) ? jc : []);
      for (const c of lista) { const cod = String(c.Codigo || '').toUpperCase().replace(/[0-9].*$/, '').slice(0, 4) || '?'; prefijos[cod] = (prefijos[cod] || 0) + 1; }
    }
    await guardar({ empresa: ctx.empresa, tablas: out, prefijos_comprobantes: prefijos, fechas });
    return { statusCode: 200, body: JSON.stringify({ ok: true }) };
  } catch (e) {
    await guardar({ error: (e && e.message) || String(e) });
    return { statusCode: 500, body: JSON.stringify({ error: (e && e.message) || String(e) }) };
  }
};
