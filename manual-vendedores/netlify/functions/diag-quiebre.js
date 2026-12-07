// ============================================================
//  SONDA TEMPORAL · buscar la tabla del "Quiebre de Stock del día" en el ERP.
//  Prueba nombres de tabla candidatos con DtTabla (quiebre / pedidos pendientes /
//  faltantes) y, para cada una que exista, devuelve columnas + 2 filas de muestra
//  para entender su forma. Gated por token de un solo uso (?k=). BORRAR al terminar.
// ============================================================
const TOKEN = 'tok_7009dca64b363c2aa5550325';

async function aikon(url, body, ms = 30000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    const x = await r.text(); try { return { ok: r.ok, j: JSON.parse(x) }; } catch { return { ok: r.ok, raw: x.slice(0, 200) }; }
  } catch (e) { return { ok: false, err: (e && e.message) || String(e) }; } finally { clearTimeout(t); }
}
async function login() {
  const cuenta = process.env.AIKON_CUENTA;
  const j1 = await aikon(process.env.AIKON_MANAGER_URL || 'http://aikonmanager.com/Manager/api/CuentaURL', { Cuenta: cuenta, CuentaPwd: process.env.AIKON_CUENTA_PWD });
  const urlCuenta = String((j1.j && j1.j.retorno) || '').replace(/\/+$/, '');
  const j2 = await aikon(urlCuenta + '/IS3/ObtenerToken', { cuenta, usuario: process.env.AIKON_USUARIO || 'CS', 'contraseña': process.env.AIKON_PASS || '', empresa: process.env.AIKON_EMPRESA });
  return { urlCuenta, cuenta, token: j2.j && j2.j.token && j2.j.token.Codigo };
}
function listaDe(j) {
  if (!j) return null;
  if (Array.isArray(j)) return j;
  const l = j.lista || j.tabla || j.Tabla || j.retorno || j.registros || j.data;
  return Array.isArray(l) ? l : null;
}
exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const q = (event && event.queryStringParameters) || {};
  if (q.k !== TOKEN) return { statusCode: 403, headers, body: '{"error":"token"}' };
  try {
    const { urlCuenta, cuenta, token } = await login();
    if (!token) return { statusCode: 502, headers, body: JSON.stringify({ error: 'sin token ERP', urlCuenta }) };

    // Una tabla puntual (?tabla=XXX) → columnas + 2 muestras.
    if (q.tabla) {
      const r = await aikon(urlCuenta + '/IS3/DtTabla', { cuenta, token, tabla: q.tabla }, 60000);
      const l = listaDe(r.j);
      return { statusCode: 200, headers, body: JSON.stringify({ tabla: q.tabla, existe: !!l, filas: l ? l.length : 0, columnas: l && l[0] ? Object.keys(l[0]) : [], muestra: l ? l.slice(0, 2) : (r.raw || r.j) }, null, 2) };
    }

    const tablas = ['QUIEBRE', 'QUIEBRES', 'QUIEBRESTOCK', 'QUIEBREDESTOCK', 'QUIEBRE_STOCK', 'QUIEBRESTK',
      'FALTANTE', 'FALTANTES', 'FALTANTESTOCK', 'BACKORDER',
      'PEDIDO', 'PEDIDOS', 'PEDIDOSCAB', 'NOTAPEDIDO', 'NOTASPEDIDO', 'PEDIDODET', 'PEDIDODETALLE', 'DETALLEPEDIDO', 'PEDIDORENGLON', 'NOTAPEDIDODET',
      'PENDIENTE', 'PENDIENTES', 'PENDIENTEFACTURAR', 'PENDIENTESFACTURAR', 'PEDIDOPENDIENTE', 'PEDIDOSPENDIENTES',
      'COMPROBANTEPENDIENTE', 'RESERVA', 'RESERVAS'];
    const out = {};
    for (const t of tablas) {
      const r = await aikon(urlCuenta + '/IS3/DtTabla', { cuenta, token, tabla: t }, 20000);
      const l = listaDe(r.j);
      if (l) out[t] = { filas: l.length, columnas: l[0] ? Object.keys(l[0]) : [] };
      else { const s = JSON.stringify(r.j || r.raw || r.err || '').slice(0, 120); if (!/no se ha encontrado|no existe|not found/i.test(s)) out[t] = { nota: s }; }
    }
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, encontradas: out }, null, 2) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: (e && e.message) || String(e) }) };
  }
};
