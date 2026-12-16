// ============================================================
//  GrandBar Hub · Function PROGRAMADA · procesos-alertas-cron  (16/12/2026)
//  Agente de Procesos: dispara las alertas de "Rita". Corre cada 20 min en
//  horario laboral (ver netlify.toml) y solo llama a procesos-alertas (el worker,
//  que sí se puede invocar por URL y devuelve el resumen).
// ============================================================
exports.handler = async () => {
  const base = process.env.URL || 'https://portalgrandbar.com';
  try {
    const r = await fetch(`${base}/.netlify/functions/procesos-alertas`, { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    console.log('procesos-alertas-cron →', r.status, JSON.stringify(j));
    return { statusCode: 200, body: JSON.stringify({ ok: true, worker: r.status, resumen: j }) };
  } catch (e) {
    console.log('procesos-alertas-cron error:', (e && e.message) || e);
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: (e && e.message) || String(e) }) };
  }
};

module.exports.handler = require('./_errores').conErrores('procesos-alertas-cron', module.exports.handler);
