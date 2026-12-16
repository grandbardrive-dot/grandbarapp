// SONDA TEMPORAL v2 · monitor de pedidos de Córdoba Software. BORRAR al terminar.
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const { loginTodas } = require('./sync-ventas');
async function aikon(url, body, ms = 20000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal }); const x = await r.text(); try { return JSON.parse(x); } catch { return { _raw: x.slice(0, 300) }; } }
  catch (e) { return { _error: (e && e.message) || String(e) }; } finally { clearTimeout(t); }
}
exports.handler = async () => {
  const srole = process.env.HUB_SERVICE_ROLE;
  const guardar = async data => { try { await fetch(HUB_URL + '/rest/v1/procesos_probe', { method: 'POST', headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ data }) }); } catch (e) {} };
  try {
    const ctx = (await loginTodas())[0];
    const d = new Date(); const ddmm = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
    // 1) tablas candidatas (monitor de pedidos) con error COMPLETO
    const TABLAS = ['PEDIDOS','MONITORPEDIDOS','MONITORDEPEDIDOS','PEDIDOSPENDIENTES','PENDIENTES','WEBPEDIDO','WEBPEDIDOS','PEDIDOWEB','NOTAVENTA','NOTASVENTA','NOTADEVENTA','VENTAPEDIDO','PEDIDOVENTA','SOLICITUDES','DOCUMENTOS','DOCUMENTO','PRESUPUESTOS','PRESUPUESTO'];
    const tablas = {};
    for (const t of TABLAS) { const r = await aikon(ctx.urlCuenta + '/IS3/DtTabla', { cuenta: ctx.cuenta, token: ctx.token, tabla: t }, 12000); const lista = Array.isArray(r.lista) ? r.lista : (Array.isArray(r.retorno) ? r.retorno : (Array.isArray(r) ? r : null)); tablas[t] = Array.isArray(lista) ? { ok: true, filas: lista.length, columnas: lista[0] ? Object.keys(lista[0]) : [] } : { ok: false, nota: JSON.stringify(r).slice(0, 300) }; }
    // 2) ¿existen métodos IS3 de pedidos?
    const metodos = {};
    for (const m of ['ListarPedidos','ListarPedidosPendientes','ListarNotasPedido','MonitorPedidos','ListarPreventas']) {
      const r = await aikon(ctx.urlCuenta + '/IS3/' + m, { cuenta: ctx.cuenta, token: ctx.token, FechaDesde: ddmm, FechaHasta: ddmm }, 12000);
      metodos[m] = JSON.stringify(r).slice(0, 260);
    }
    await guardar({ empresa: ctx.empresa, tablas, metodos });
    return { statusCode: 200, body: JSON.stringify({ ok: true }) };
  } catch (e) { await guardar({ error: (e && e.message) || String(e) }); return { statusCode: 500, body: 'err' }; }
};
