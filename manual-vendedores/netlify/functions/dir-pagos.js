// ============================================================
//  GrandBar Hub · Function · dir-pagos  (Panel de Dirección, 17/12/2026)
//  Pedido de Fernando: ver EN TIEMPO REAL los pagos que van entrando de los clientes,
//  antes de que Mónica los impute en el ERP (en CUBO la imputación es a mano, así que
//  recién ahí aparecen en el ERP).
//
//  OJO (17/12): el portal lo usa ~5% de los clientes, así que NO alcanza con la tabla
//  `comprobantes`. La plata real entra por la RENDICIÓN de los vendedores:
//  tabla `planilla_cobranzas` del Portal/Cobranzas (qpaoyfubyaloyhepatlm). Ahí el vendedor
//  carga lo que cobró (efectivo, cheques, transferencias, e-cheq, tarjeta, retenciones) y
//  engancha el comprobante (de WhatsApp o del portal). Mónica después genera el recibo en
//  el ERP y marca la fila como procesada.
//    · EN CAMINO = planilla_cobranzas con procesado != true  (cobrado, sin imputar en el ERP).
//    · CONFIRMADOS HOY = procesado = true y procesado_at de hoy (ya con recibo en el ERP).
//    · SIN ASIGNAR = comprobantes que llegaron por WhatsApp y la IA todavía no pudo asignar
//      a ningún cliente (comprobantes_vendedor, estado 'sin_asignar').
//  SOLO MIRA: no modifica nada (rinde el vendedor, imputa tesorería).
//  Roles: Dirección (direccion/admin/duenio) + Sebastián (mira dirección).
//  Historial: últimos 3 recibos del cliente (RPC ultimos_pagos_codigos sobre recibos_erp).
//  Nombre del vendedor: usuarios del Hub (HUB_SERVICE_ROLE).
//  Env: COBRANZAS_SERVICE_ROLE, HUB_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const DIR_ROLES = ['direccion', 'admin', 'duenio'];

const { traerTodo } = require('./_paginar');
const { miraDireccion } = require('./_ver-direccion');

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

// Inicio del día de hoy en hora argentina (UTC-3), como ISO UTC.
function inicioHoyAR() {
  const ar = new Date(Date.now() - 3 * 3600 * 1000);
  return ar.toISOString().slice(0, 10) + 'T03:00:00.000Z';   // medianoche AR = 03:00 UTC
}

const num = v => (v == null || v === '') ? 0 : (Number(v) || 0);

// Qué medios de pago trae la fila (los que tienen importe).
const MEDIOS = [
  ['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['cheques', 'Cheque'],
  ['echeq', 'e-Cheq'], ['tarjeta', 'Tarjeta'], ['retenciones', 'Retención'],
];

exports.handler = async (event) => {
  try {
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE' });

    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión.' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión.' });
    const user = await uRes.json();
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,activo', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await pRes.json()) || [])[0] || {};
    if (perfil.activo === false || (!DIR_ROLES.includes(String(perfil.rol || '').toLowerCase()) && !miraDireccion(user.email))) {
      return json(403, { error: 'Solo Dirección.' });
    }

    const cob = (path, opts = {}) => fetch(COB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: service, Authorization: 'Bearer ' + service, ...(opts.headers || {}) } });

    // Historial completo de UN cliente (para el detalle por carpetas de mes).
    const q = event.queryStringParameters || {};
    if (q.historial) {
      const cod = String(q.historial);
      const hr = await cob('recibos_erp?cliente=eq.' + encodeURIComponent(cod) + '&anulado=not.eq.true&select=fecha,hora,total,numero,serie,sucursal,cliente_nombre,vendedor&order=fecha.desc,hora.desc&limit=800');
      if (!hr.ok) return json(502, { error: 'No se pudieron leer los recibos.' });
      const rows = (await hr.json()) || [];
      return json(200, {
        codigo: cod,
        cliente: (rows[0] && rows[0].cliente_nombre) || null,
        pagos: rows.map(x => ({
          fecha: x.fecha, hora: x.hora, total: num(x.total),
          recibo: [x.sucursal, x.numero].filter(v => v != null && v !== '').join('-') || null,
        })),
      });
    }

    const hoyISO = inicioHoyAR();
    const campos = 'id,fecha_rendicion,fecha_pago,vendedor,razon_social,codigo,factura,importe,efectivo,cheques,transferencia,echeq,tarjeta,retenciones,comprobante_url,procesado,procesado_at,recibo_erp,created_at';

    // En camino: rendido por el vendedor, Mónica todavía no lo imputó en el ERP.
    const enCaminoRaw = await traerTodo(cob, 'planilla_cobranzas?procesado=not.eq.true&select=' + campos + '&order=created_at.desc,id', 5000, true);
    // Confirmados hoy: ya procesados hoy (con recibo en el ERP).
    const confRes = await cob('planilla_cobranzas?procesado=eq.true&procesado_at=gte.' + encodeURIComponent(hoyISO) + '&select=' + campos + '&order=procesado_at.desc&limit=500');
    if (!confRes.ok) throw new Error('No se pudieron leer los cobros confirmados.');
    const confRaw = (await confRes.json()) || [];
    // Comprobantes de WhatsApp que la IA no pudo asignar a ningún cliente.
    const saRes = await cob('comprobantes_vendedor?estado=eq.sin_asignar&select=id,vendedor,monto,pagador,banco,nro_operacion,url,recibido_at&order=recibido_at.desc&limit=200');
    if (!saRes.ok) throw new Error('No se pudieron leer los comprobantes sin asignar.');
    const saRaw = (await saRes.json()) || [];

    // Con recibo de CUBO ya no está "entrando", aunque Tesorería no haya tildado la fila: es la misma
    // regla de la ficha del cliente (28/12/2026; antes 59 de 84 cobros se contaban de más).
    const conRecibo = r => Array.isArray(r.recibo_erp) ? r.recibo_erp.length > 0 : !!r.recibo_erp;
    const yaEnErp = enCaminoRaw.filter(conRecibo);
    const enArr = enCaminoRaw.filter(r => !conRecibo(r));
    // Lo cobrado es la suma de los medios de pago; "importe" es el de la factura, que puede ser otro.
    const cobrado = r => MEDIOS.reduce((a, [k]) => a + num(r[k]), 0) || num(r.importe);

    // Nombre de cada vendedor (código -> nombre), desde el Hub.
    const vmap = {};
    const hsrole = process.env.HUB_SERVICE_ROLE;
    if (hsrole) {
      const vRes = await fetch(HUB_URL + '/rest/v1/usuarios?select=codigo_vendedor,nombre&codigo_vendedor=not.is.null', { headers: { apikey: hsrole, Authorization: 'Bearer ' + hsrole } });
      if (vRes.ok) (await vRes.json() || []).forEach(u => { if (u.codigo_vendedor) vmap[String(u.codigo_vendedor)] = u.nombre; });
    }

    // Últimos 3 pagos de cada cliente (recibos del ERP), por código.
    const codigos = [...new Set([...enArr, ...confRaw].map(r => r.codigo).filter(Boolean).map(String))];
    const histMap = {};
    if (codigos.length) {
      const hRes = await cob('rpc/ultimos_pagos_codigos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cods: codigos }) });
      if (hRes.ok) (await hRes.json() || []).forEach(p => {
        const k = String(p.codigo); (histMap[k] = histMap[k] || []).push({ fecha: p.fecha, total: num(p.total) });
      });
    }

    const fila = r => {
      const medios = MEDIOS.filter(([k]) => num(r[k]) > 0).map(([, lbl]) => lbl);
      const cod = r.codigo ? String(r.codigo) : null;
      return {
        id: r.id,
        cliente: (r.razon_social || '—').trim(),
        codigo: cod,
        vendedor: r.vendedor || null,
        vendedor_nombre: (r.vendedor && vmap[String(r.vendedor)]) || null,
        importe: cobrado(r),
        medio: medios.length === 0 ? '—' : (medios.length === 1 ? medios[0] : 'Mixto'),
        medios,
        factura: r.factura || null,
        fecha_pago: r.fecha_pago || null,
        entro: r.created_at,
        procesado_at: r.procesado_at || null,
        recibo_erp: r.recibo_erp || null,
        comprobante_url: r.comprobante_url || null,
        ultimos_pagos: (cod && histMap[cod]) ? histMap[cod].slice(0, 3) : [],
      };
    };

    const en_camino = enArr.map(fila);
    const confirmados_hoy = confRaw.map(fila);
    const sin_asignar = saRaw.map(r => ({
      id: r.id, vendedor: r.vendedor || null, importe: num(r.monto),
      pagador: r.pagador || null, banco: r.banco || null, nro_operacion: r.nro_operacion || null,
      comprobante_url: r.url || null, entro: r.recibido_at,
    }));

    const sum = arr => arr.reduce((a, x) => a + (x.importe || 0), 0);
    const porMedio = {};
    MEDIOS.forEach(([k, lbl]) => {
      const t = enArr.reduce((a, r) => a + num(r[k]), 0);
      if (t > 0) porMedio[lbl] = t;
    });

    const deHoy = [...enCaminoRaw, ...confRaw].filter(r => r.created_at && new Date(r.created_at) >= new Date(hoyISO));
    const totales = {
      hoy_n: deHoy.length,
      hoy_monto: deHoy.reduce((a, r) => a + cobrado(r), 0),
      ya_en_erp_n: yaEnErp.length,
      en_camino_n: en_camino.length,
      en_camino_monto: sum(en_camino),
      por_medio: porMedio,
      confirmados_hoy_n: confirmados_hoy.length,
      confirmados_hoy_monto: sum(confirmados_hoy),
      sin_asignar_n: sin_asignar.length,
      sin_asignar_monto: sum(sin_asignar),
    };

    return json(200, { en_camino, confirmados_hoy, sin_asignar, totales, hoy: hoyISO, ahora: new Date().toISOString() });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

module.exports.handler = require('./_errores').conErrores('dir-pagos', module.exports.handler);
