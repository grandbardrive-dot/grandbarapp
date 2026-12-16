// ============================================================
//  GrandBar Hub · Function PROGRAMADA · procesos-verificar-cron  (16/12/2026)
//  Agente de Procesos: verificación automática contra el ERP. Corre 2 veces al
//  día (ver netlify.toml), después de cada ventana de facturación, y solo DISPARA
//  procesos-verificar-background (el trabajo con el ERP no entra en los 30 s de
//  una función programada).
// ============================================================
exports.handler = async () => {
  const base = process.env.URL || 'https://portalgrandbar.com';
  try {
    const r = await fetch(`${base}/.netlify/functions/procesos-verificar-background`, { method: 'POST' }); // background → 202 al instante
    console.log('procesos-verificar-cron: disparada la background →', r.status);
    return { statusCode: 200, body: JSON.stringify({ ok: true, background: r.status }) };
  } catch (e) {
    console.log('procesos-verificar-cron error:', (e && e.message) || e);
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

module.exports.handler = require('./_errores').conErrores('procesos-verificar-cron', module.exports.handler);
