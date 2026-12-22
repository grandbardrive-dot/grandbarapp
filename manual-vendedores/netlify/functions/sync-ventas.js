// ============================================================
//  GrandBar · Netlify Function · sync-ventas  (normal, con time-box)
//  Baja las VENTAS por artículo desde Córdoba Software (Aikon/Sinergis
//  IS3) y las agrega por SKU + día en Supabase (ventas_articulos).
//
//  Como no hay funciones background en este plan, procesa DÍA POR DÍA
//  con un presupuesto de ~20s por invocación y devuelve un cursor
//  (siguiente_desde) para continuar. Cada día es idempotente.
//
//  Flujo por día:
//    1) ListarComprobantes(FechaDesde=FechaHasta=día) → cabeceras
//    2) ObtenerComprobante(...) por comprobante → renglones (SKU, cant, importe)
//    3) neto (facturas +, NC −) por (sku, día) → reemplaza el día
//
//  Uso:
//    /sync-ventas                                  → AYER
//    /sync-ventas?desde=01/08/2026&hasta=07/08/2026 → procesa lo que entre en ~20s
//    (repetí con ?desde=<siguiente_desde>&hasta=... para continuar)
//  EMPRESA 3333 "CUBOS" (17/11/2026, pedido del usuario: "tomar todas las ventas de 3333"):
//  con su token, ListarComprobantes trae los de las dos empresas juntas. Comprobado el
//  17/11 para el 16 y el 13/11: 196 = 45 (9999) + 151 (0001) y 256 = 42 + 214, los mismos
//  comprobantes, ninguno de más. Con una sola empresa no puede repetirse la mezcla de listas
//  que CUBO hacía entre 9999 y 0001 (ver la guarda en sincronizarDia). Para volver a las dos:
//  VENTAS_EMPRESAS=9999,0001 en Netlify.
//  Antes (hasta el 17/11): el ERP tiene DOS empresas y el WebApi lista los comprobantes
//  de la empresa con la que se pidió el token. 9999 = series internas
//  9999/1000 (no fiscal); 0001 = puntos de venta fiscales (0003, 0005…), la
//  mayor parte de la venta. Se leen las dos (diagnóstico 8/10/2026).
//  Cada día procesado deja su fila en ventas_sync_log con detalle "v2 …":
//  así sync-ventas-cron sabe qué días ya están completos.
//  Env: AIKON_* (+ VENTAS_EMPRESAS opcional, default "3333"),
//  opcional MANUAL_ANON_KEY, SYNC_SECRET.
// ============================================================

const SB_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const SB_KEY = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const sb = (path, opts = {}) => fetch(SB_URL + '/rest/v1/' + path, {
  ...opts,
  headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) },
});

async function aikon(url, body, ms = 40000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await r.text();
    try { return JSON.parse(text); } catch { return { _raw: text.slice(0, 300) }; }
  } catch (e) { return { _error: (e && e.message) || String(e) }; }
  finally { clearTimeout(t); }
}

const dd = (n) => String(n).padStart(2, '0');
const fmtFecha = (d) => dd(d.getUTCDate()) + '/' + dd(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
const parseFecha = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : null; };
const ddmmToISO = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
function netDateToISO(s) { const m = String(s || '').match(/\/Date\((\d+)/); if (!m) return null; return new Date(Number(m[1]) - 3 * 3600 * 1000).toISOString().slice(0, 10); }
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const val = (o, ...keys) => { for (const k of keys) { if (o && o[k] != null && String(o[k]).trim() !== '') return o[k]; } return null; };

const EMPRESAS = (process.env.VENTAS_EMPRESAS || '3333')
  .split(',').map((e) => e.trim()).filter((e, i, a) => e && a.indexOf(e) === i);

async function login(empresa) {
  const cuenta = process.env.AIKON_CUENTA;
  if (!cuenta || !empresa) throw new Error('Faltan AIKON_CUENTA / empresa.');
  const managerUrl = process.env.AIKON_MANAGER_URL || 'http://aikonmanager.com/Manager/api/CuentaURL';
  const j1 = await aikon(managerUrl, { Cuenta: cuenta, CuentaPwd: process.env.AIKON_CUENTA_PWD });
  const urlCuenta = String(j1.retorno || '').replace(/\/+$/, '');
  if (!urlCuenta) throw new Error('CuentaURL no devolvió URL: ' + JSON.stringify(j1).slice(0, 160));
  const j2 = await aikon(urlCuenta + '/IS3/ObtenerToken', { cuenta, usuario: process.env.AIKON_USUARIO || 'CS', 'contraseña': process.env.AIKON_PASS || '', empresa });
  const token = j2.token && j2.token.Codigo;
  if (!token) throw new Error(`ObtenerToken (empresa ${empresa}) falló: ` + JSON.stringify(j2).slice(0, 160));
  return { urlCuenta, cuenta, token, empresa };
}
const loginTodas = () => Promise.all(EMPRESAS.map(login));

async function enTandas(items, tam, fn) {
  for (let i = 0; i < items.length; i += tam) await Promise.all(items.slice(i, i + tam).map(fn));
}

// Vendedor de la factura: código de 3 dígitos ("044") y nombre, del comprobante o de la cabecera.
// Sin código: '?' (así ventas_cliente.vendedor = '' queda solo para los días que falta volver a bajar).
const escalar = (v) => (v != null && typeof v !== 'object' && String(v).trim() !== '' ? String(v).trim() : null);
function vendedorDe(comp, cab) {
  const de = (...ks) => { for (const o of [comp, cab]) for (const k of ks) { const v = escalar(o && o[k]); if (v) return v; } return null; };
  const cod = de('VendedorCodigo', 'CodigoVendedor', 'Vendedor', 'VendedorId');
  const nombre = de('VendedorNombre', 'NombreVendedor');
  return { codigo: cod ? (/^\d+$/.test(cod) ? cod.padStart(3, '0') : cod) : '?', nombre };
}

// Candado por día (21/12/2026). El 14/12 dos descargas del mismo día grabaron a la vez: una borraba
// lo que la otra iba grabando de a 500 renglones, y el 13, 21 y 24/10/2026 quedaron incompletos en
// ventas_cliente. Ahora, antes de reemplazar un día, se toma su candado (ventas_sync_candado, RPC
// ventas_dia_tomar). Si lo tiene otra descarga, esta espera a que termine (opts.esperaMs, 2 min por
// defecto); si sigue ocupado, el día no se toca y se reintenta en la próxima corrida. El candado vence
// solo a los CANDADO_SEG, por si una corrida se corta sin soltarlo.
const CANDADO_SEG = 180;
async function rpcManual(fn, args) {
  const r = await sb('rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });
  if (!r.ok) throw new Error(fn + ' ' + r.status + ': ' + (await r.text()).slice(0, 120));
  return r.json();
}
async function tomarDia(fISO, dueno, esperaMs) {
  const limite = Date.now() + esperaMs;
  for (;;) {
    if ((await rpcManual('ventas_dia_tomar', { p_fecha: fISO, p_dueno: dueno, p_seg: CANDADO_SEG })) === true) return;
    if (Date.now() >= limite) {
      const e = new Error(`${fISO}: otra descarga está grabando este día; no se toca y se reintenta en la próxima corrida.`);
      e.ocupado = true;
      throw e;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}
// Reemplazo del día en una sola operación (22/12/2026, RPC ventas_dia_reemplazar, ver
// ventas-dia-reemplazar.sql). Antes se borraba el día y se grababa de a 500 renglones en pedidos
// separados: el 22/12 a las 12:06 la base cortó el segundo paso (3 s por consulta, con un Comparativo
// pesado corriendo a la vez) y el 21/12 quedó sin ventas por cliente para todos los vendedores hasta
// la corrida siguiente. Ahora, si algo falla, se deshace todo y quedan los números que ya estaban.
// Si la base está ocupada (corte por tiempo, bloqueo o sin respuesta) se reintenta una vez.
async function reemplazarDia(fISO, articulos, clientes) {
  const body = JSON.stringify({ p_fecha: fISO, p_articulos: articulos, p_clientes: clientes });
  for (let intento = 1; ; intento++) {
    let status = 0, texto = '';
    try {
      const r = await sb('rpc/ventas_dia_reemplazar', { method: 'POST', body });
      if (r.ok) return;
      status = r.status; texto = await r.text();
    } catch (e) { texto = (e && e.message) || String(e); }
    const pasajero = !status || status >= 502 || /57014|40P01|55P03/.test(texto);
    if (!pasajero || intento >= 2) throw new Error('GRABAR día ' + fISO + ' (quedan los datos anteriores): ' + texto.slice(0, 160));
    await new Promise((r) => setTimeout(r, 4000));
  }
}
const soltarDia = (fISO, dueno) => rpcManual('ventas_dia_soltar', { p_fecha: fISO, p_dueno: dueno }).catch(() => false); // si falla, vence solo

// opts.parcial (14/10/2026): el día de HOY, que se vuelve a bajar en cada corrida para el
// panel de Dirección. No deja fila "v2" en ventas_sync_log: mañana se baja completo como "ayer".
async function sincronizarDia(ctxs, fechaStr, opts = {}) {
  const agg = new Map();
  const aggCli = new Map();   // cliente|sku|fecha|vendedor -> { u: unidades, imp: venta neta, cst: costo neto, per: percepciones, vn: nombre del vendedor } (11T / 6 meses / ventas por vendedor)
  let renglones = 0, totalUtiles = 0, camposVend = null;
  const percDia = { iva: 0, iibb: 0 };
  const porEmpresa = {};
  // Primero las listas de las dos empresas (17/11/2026). CUBO a veces devuelve, con el token de
  // una empresa, la lista de la otra: el 16/11 se bajó bien (9999:44 0001:148) y, en otras corridas
  // del mismo día, 148/148 (duplicado) o 44/44 (sin la 0001), y las ventas cambiaban cada 20 minutos.
  // Ya había pasado en 43 días entre 2025 y 2026 (03/11). Si las dos empresas traen exactamente los
  // mismos comprobantes, el día NO se reemplaza: queda lo que había y la próxima corrida reintenta.
  const listas = [];
  for (const ctx of ctxs) {
    const { urlCuenta, cuenta, token } = ctx;
    const jc = await aikon(urlCuenta + '/IS3/ListarComprobantes', { cuenta, token, FechaDesde: fechaStr, FechaHasta: fechaStr }, 40000);
    // Sin lista = error del ERP (un día sin ventas devuelve lista: []). No seguir:
    // si no, se borraría el día con datos buenos.
    if (!Array.isArray(jc.lista) && !Array.isArray(jc)) throw new Error(`ListarComprobantes (empresa ${ctx.empresa}) ${fechaStr}: ` + JSON.stringify(jc).slice(0, 160));
    listas.push(Array.isArray(jc.lista) ? jc.lista : jc);
  }
  if (listas.length > 1) {
    const firma = (l) => l.map((c) => [c.Codigo, c.Sucursal, c.Numero, c.Tipo].join('|')).sort().join(',');
    const f0 = firma(listas[0]);
    if (listas[0].length && listas.every((l) => firma(l) === f0)) {
      const e = new Error(`${fechaStr}: CUBO devolvió los mismos ${listas[0].length} comprobantes para las empresas ${ctxs.map((c) => c.empresa).join(' y ')}; no se reemplaza el día, se reintenta en la próxima corrida.`);
      e.mezcla = true;
      throw e;
    }
  }
  for (const [ix, ctx] of ctxs.entries()) {
  const { urlCuenta, cuenta, token } = ctx;
  const comps = listas[ix];
  const utiles = comps.filter((c) => /^(FA|NC)/i.test(String(c.Codigo || '')) && !c.FechaAnulacion);
  porEmpresa[ctx.empresa] = utiles.length;
  totalUtiles += utiles.length;

  let fallidos = 0;
  await enTandas(utiles, 20, async (c) => {
    const j = await aikon(urlCuenta + '/IS3/ObtenerComprobante', { cuenta, token, Codigo: c.Codigo, Sucursal: c.Sucursal, Numero: c.Numero, Tipo: c.Tipo }, 15000);
    const comp = j.Comprobante || j.comprobante || {};
    const det = comp.Detalle || comp.detalle || [];
    if (!Array.isArray(det) || !det.length) { if (j._error || j._raw || j.estado === 'ERROR') fallidos++; return; }
    const fISO = netDateToISO(c.FechaEmision) || ddmmToISO(fechaStr);
    const signo = /^NC/i.test(String(c.Codigo || '')) ? -1 : 1;
    const clienteCod = String(c.ClienteCodigo == null ? '' : c.ClienteCodigo).trim();
    // Vendedor de la factura (26/10/2026): Dirección filtra por él, como la planilla "Avance
    // Ventas" (no por el de la cartera del cliente).
    const vend = vendedorDe(comp, c);
    if (!camposVend) camposVend = Object.keys(comp).concat(Object.keys(c)).filter((k) => /vend/i.test(k));
    // Percepción de IVA (27/10/2026): viene en la cabecera y se reparte entre los renglones según
    // su neto, como el "Monto" de la planilla "Avance Ventas" (Dirección). La planilla suma SOLO la
    // de IVA: la de IIBB no (comprobado día por día del 8 al 26/10, la diferencia era justo la IIBB).
    // La de IIBB se anota en el log del día, nada más.
    const pIva = Math.abs(num(val(comp, 'TotalPercepIVA'))), pIibb = Math.abs(num(val(comp, 'TotalPercepIIBB')));
    const netoComp = pIva ? det.reduce((s, r) => s + Math.abs(num(val(r, 'TotalNeto', 'ImporteUni', 'Total'))), 0) : 0;
    percDia.iva += pIva * signo; percDia.iibb += pIibb * signo;
    for (const r of det) {
      const sku = String(val(r, 'Articulo', 'ArticuloCodigo') || '').trim();
      if (!sku) continue;
      const cant = num(val(r, 'Cantidad'));
      // Venta neta (sin IVA) del renglón.
      const netoLinea = Math.abs(num(val(r, 'TotalNeto', 'ImporteUni', 'Total')));
      // Impuesto interno del renglón (0 en vinos/champagne). Destilados y cervezas lo traen.
      let impInt = Math.abs(num(val(r, 'TotalImpInt')));
      if (!impInt) impInt = Math.abs(num(val(r, 'ImporteImpIntUnitario')) * cant);
      if (!impInt) impInt = Math.abs(num(val(r, 'ImporteImpuestoInterno')));
      // Alícuota de IVA del artículo (fallback: derivar de TotalIva/neto; sino 21%).
      let iva = num(val(r, 'AlicuotaIvaPorcentaje'));
      if (!iva) { const ti = Math.abs(num(val(r, 'TotalIva'))); iva = netoLinea > 0 ? Math.round((ti / netoLinea) * 100) : 21; }
      const factor = 1 + (iva || 21) / 100;
      const costoNetoLinea = Math.abs(num(val(r, 'ArticuloCostoNeto')) * cant);
      // Costo PLENO = (costo neto + impuesto interno) con IVA. Venta comparada = neto con IVA.
      const costoPlenoLinea = (costoNetoLinea + impInt) * factor;
      if (clienteCod) {
        const ck = clienteCod + '|' + sku + '|' + fISO + '|' + vend.codigo;
        const o = aggCli.get(ck) || { u: 0, imp: 0, cst: 0, per: 0, vn: vend.nombre };
        o.u += cant * signo; o.imp += netoLinea * signo; o.cst += costoNetoLinea * signo;
        if (netoComp > 0) o.per += pIva * (netoLinea / netoComp) * signo;
        aggCli.set(ck, o);
      }

      const key = sku + '|' + fISO;
      const row = agg.get(key) || {
        sku, fecha: fISO, descripcion: val(r, 'Descripcion'), marca: val(r, 'ArticuloMarca'),
        familia: val(r, 'Familia'), familia_nombre: val(r, 'ArticuloFamiliaNombre'), codigo_barras: val(r, 'ArticuloCodigoBarras'),
        unidades: 0, importe: 0, importe_iva: 0, imp_interno: 0, costo: 0, costo_pleno: 0, comprobantes: 0,
      };
      row.unidades += cant * signo;
      row.importe += netoLinea * signo;                 // facturado neto (referencia)
      row.importe_iva += netoLinea * factor * signo;    // facturado con IVA
      row.imp_interno += impInt * signo;                // impuesto interno
      row.costo += costoNetoLinea * signo;              // costo neto (referencia)
      row.costo_pleno += costoPlenoLinea * signo;       // costo neto + IVA + imp. interno
      row.comprobantes += 1;
      if (!row.descripcion) row.descripcion = val(r, 'Descripcion');
      agg.set(key, row);
      renglones++;
    }
  });
  // Si se cayeron muchos ObtenerComprobante, el día quedaría incompleto: mejor fallar y reintentar.
  if (fallidos > Math.max(2, utiles.length * 0.05)) throw new Error(`${fechaStr} empresa ${ctx.empresa}: ${fallidos}/${utiles.length} comprobantes sin leer`);
  }

  const fISO = ddmmToISO(fechaStr);
  const dueno = require('crypto').randomUUID();
  const filas = [...agg.values()].map((r) => ({
    ...r,
    unidades: Math.round(r.unidades * 100) / 100,
    importe: Math.round(r.importe), importe_iva: Math.round(r.importe_iva),
    imp_interno: Math.round(r.imp_interno), costo: Math.round(r.costo), costo_pleno: Math.round(r.costo_pleno),
    actualizado: new Date().toISOString(),
  }));
  // Ventas POR CLIENTE del día (11T / reportes / condición 6 meses). Idempotente por día.
  // Con venta y costo netos (sin IVA) por cliente: así el panel de Dirección suma ventas y
  // margen por vendedor con los mismos números que el total (14/10/2026).
  const filasCli = [...aggCli.entries()].map(([k, o]) => { const p = k.split('|'); return { cliente_codigo: p[0], sku: p[1], fecha: p[2], vendedor: p[3], vendedor_nombre: o.vn, unidades: Math.round(o.u * 100) / 100, importe: Math.round(o.imp), costo: Math.round(o.cst), percep: Math.round(o.per * 100) / 100 }; })
    // También los renglones que quedan en 0 unidades y $0 pero con percepción: una factura anulada
    // con NC y vuelta a hacer deja solo la percepción (1/10/2026: $1,9 M que faltaban contra la planilla).
    .filter((x) => x.unidades !== 0 || x.importe !== 0 || x.percep !== 0);
  await tomarDia(fISO, dueno, opts.esperaMs == null ? 120000 : opts.esperaMs);
  try {
    await reemplazarDia(fISO, filas, filasCli);
  } finally {
    await soltarDia(fISO, dueno);
  }
  // Marca el día como completo (v2 = las dos empresas) para sync-ventas-cron.
  const res = { comprobantes: totalUtiles, renglones, skus: filas.length, clientes: filasCli.length, por_empresa: porEmpresa };
  if (opts.parcial) return res;
  try {
    await sb('ventas_sync_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      desde: fISO, hasta: fISO, comprobantes: totalUtiles, renglones, skus: filas.length, ok: true,
      detalle: `v2 ${Object.entries(porEmpresa).map(([e, n]) => e + ':' + n).join(' ')} vend:${(camposVend || []).join(',') || '-'} perc:iva=${Math.round(percDia.iva)},iibb=${Math.round(percDia.iibb)} percep=iva`,
    }) });
  } catch (e) { /* el log no frena la sync */ }
  return res;
}

exports.handler = async (event) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' };
  const secret = process.env.SYNC_SECRET;
  const q = (event && event.queryStringParameters) || {};
  if (secret && (q.key || '') !== secret) return { statusCode: 401, headers, body: JSON.stringify({ error: 'No autorizado. Falta ?key=' }) };

  const ayer = new Date(Date.now() - 24 * 3600 * 1000);
  const desde = parseFecha(q.desde) || new Date(Date.UTC(ayer.getUTCFullYear(), ayer.getUTCMonth(), ayer.getUTCDate(), 12));
  const hasta = parseFecha(q.hasta) || desde;

  const start = Date.now();
  const BUDGET = Number(process.env.VENTAS_BUDGET_MS || 20000);
  let ctxs, dias = [], comprTot = 0, renglTot = 0, skusTot = 0, ok = true, err = null;
  try {
    ctxs = await loginTodas();
    let cur = new Date(desde.getTime());
    while (cur.getTime() <= hasta.getTime()) {
      if (dias.length && Date.now() - start > BUDGET) break; // procesamos al menos 1 día
      const f = fmtFecha(cur);
      const r = await sincronizarDia(ctxs, f, { esperaMs: 5000 }); // función normal (~26 s): no puede esperar mucho
      dias.push({ fecha: f, ...r });
      comprTot += r.comprobantes; renglTot += r.renglones; skusTot += r.skus;
      cur = new Date(cur.getTime() + 24 * 3600 * 1000);
    }
    var resto = cur.getTime() <= hasta.getTime();
    var siguiente = resto ? fmtFecha(cur) : null;
  } catch (e) { ok = false; err = (e && e.message) || String(e); }

  // Log de la corrida (solo errores: cada día completo ya dejó su fila "v2").
  if (!ok) try {
    await sb('ventas_sync_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      desde: ddmmToISO(fmtFecha(desde)), hasta: ddmmToISO(fmtFecha(hasta)),
      comprobantes: comprTot, renglones: renglTot, skus: skusTot, ok,
      detalle: (err ? 'ERROR: ' + err : `días ${dias.length}` + (resto ? `, sigue en ${siguiente}` : ', completo')).slice(0, 900),
    }) });
  } catch (e) { /* ignore */ }

  return { statusCode: ok ? 200 : 500, headers, body: JSON.stringify({
    ok, error: err,
    procesadas: dias.length, comprobantes: comprTot, renglones: renglTot, skus: skusTot,
    resto: !!resto, siguiente_desde: siguiente || null,
    nota: resto ? `Faltan días. Volvé a abrir con ?desde=${siguiente}&hasta=${q.hasta || fmtFecha(hasta)}` : 'Rango completo.',
    dias,
  }, null, 2) };
};

module.exports.sincronizarDia = sincronizarDia;
module.exports.loginTodas = loginTodas;
module.exports.fmtFecha = fmtFecha;
module.exports.tomarDia = tomarDia;
module.exports.soltarDia = soltarDia;
module.exports.reemplazarDia = reemplazarDia;

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('sync-ventas', module.exports.handler);
