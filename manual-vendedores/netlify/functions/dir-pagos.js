// ============================================================
//  GrandBar Hub · Function · dir-pagos  (Panel de Dirección, 17/12/2026)
//  Pedido de Fernando: ver EN TIEMPO REAL los pagos que van entrando de los clientes,
//  antes de que Mónica los impute en el ERP (en CUBO la imputación es a mano, así que
//  recién ahí aparecen en el ERP; esto muestra el paso anterior).
//  Fuente: tabla `comprobantes` del Portal/Cobranzas (qpaoyfubyaloyhepatlm), tipo=cliente.
//  Circuito del comprobante: el cliente lo sube → 'pendiente' (lo tiene el vendedor) →
//  el vendedor lo pasa → 'procesado' (lo tiene tesorería / Mónica) → aceptado/rechazado.
//    · EN CAMINO  = pendiente + procesado  (plata informada que todavía NO está imputada).
//    · CONFIRMADOS HOY = aceptado/revisado con revisado_at de hoy (ya pasó tesorería).
//  SOLO MIRA: no acepta ni modifica nada (eso lo opera tesorería en cobranzas-tesoreria).
//  Roles: Dirección (direccion/admin/duenio) + Sebastián (mira dirección). No es confidencial
//  de caja como gastos, pero se mantiene en el panel de Dirección.
//  Env: COBRANZAS_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const DIR_ROLES = ['direccion', 'admin', 'duenio'];

const { traerTodo } = require('./_paginar');
const { miraDireccion } = require('./_ver-direccion');

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const qids = arr => arr.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',');

// Inicio del día de hoy en hora argentina (UTC-3), como ISO UTC.
function inicioHoyAR() {
  const ahora = new Date();
  const ar = new Date(ahora.getTime() - 3 * 3600 * 1000);   // corre a hora AR
  const fecha = ar.toISOString().slice(0, 10);              // yyyy-mm-dd AR
  return fecha + 'T03:00:00.000Z';                          // medianoche AR = 03:00 UTC
}

const ESTADO_LBL = {
  pendiente: 'Con el vendedor',
  procesado: 'Con tesorería',
  aceptado:  'Confirmado',
  revisado:  'Confirmado',
};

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

    const cob = (path, opts = {}) => fetch(COB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(opts.headers || {}) } });

    const campos = 'id,cliente_id,concepto,monto,fecha_pago,estado,procesado_por,procesado_at,revisado_por,revisado_at,created_at,archivo_url,archivos,total_facturas';
    const hoyISO = inicioHoyAR();

    // En camino: todo lo que el cliente informó y todavía no pasó tesorería (sin imputar).
    const enCaminoRaw = await traerTodo(cob, 'comprobantes?tipo=eq.cliente&estado=in.(pendiente,procesado)&select=' + campos + '&order=created_at.desc', 5000);
    // Confirmados hoy: ya pasaron tesorería hoy (para ver el movimiento del día completo).
    const confRes = await cob('comprobantes?tipo=eq.cliente&estado=in.(aceptado,revisado)&revisado_at=gte.' + encodeURIComponent(hoyISO) + '&select=' + campos + '&order=revisado_at.desc&limit=500');
    const confRaw = confRes.ok ? ((await confRes.json()) || []) : [];

    const todos = [...(Array.isArray(enCaminoRaw) ? enCaminoRaw : []), ...confRaw];

    // Nombre del cliente + vendedor asignado (de cuentas_cubo, el dato oficial del sistema).
    const clienteIds = [...new Set(todos.map(c => c.cliente_id).filter(Boolean))];
    const cl = clienteIds.length ? (await (await cob('clientes?id=in.(' + qids(clienteIds) + ')&select=id,nombre,comercio,codigo_cubo')).json()) : [];
    const cmap = {}; (Array.isArray(cl) ? cl : []).forEach(c => { cmap[c.id] = c; });
    const codigos = [...new Set(Object.values(cmap).map(c => c.codigo_cubo).filter(Boolean))];
    const vc = codigos.length ? (await (await cob('cuentas_cubo?codigo=in.(' + qids(codigos) + ')&select=codigo,vendedor')).json()) : [];
    const vmap = {}; (Array.isArray(vc) ? vc : []).forEach(x => { vmap[x.codigo] = x.vendedor; });

    const fila = c => {
      const cli = cmap[c.cliente_id] || {};
      const monto = c.monto != null && c.monto !== '' ? Number(c.monto) : null;
      return {
        id: c.id,
        cliente: cli.comercio || cli.nombre || '—',
        codigo: cli.codigo_cubo || null,
        vendedor: (cli.codigo_cubo && vmap[cli.codigo_cubo]) || c.procesado_por || null,
        monto,
        concepto: c.concepto || null,
        estado: c.estado,
        estado_lbl: ESTADO_LBL[c.estado] || c.estado,
        entro: c.created_at,
        confirmado: c.revisado_at || null,
        comprobante_url: c.archivo_url || null,
        archivos: (Array.isArray(c.archivos) && c.archivos.length) ? c.archivos : (c.archivo_url ? [c.archivo_url] : []),
      };
    };

    const en_camino = (Array.isArray(enCaminoRaw) ? enCaminoRaw : []).map(fila);
    const confirmados_hoy = confRaw.map(fila);

    const sum = arr => arr.reduce((a, x) => a + (x.monto || 0), 0);
    const totales = {
      en_camino_n: en_camino.length,
      en_camino_monto: sum(en_camino),
      con_vendedor_n: en_camino.filter(x => x.estado === 'pendiente').length,
      con_tesoreria_n: en_camino.filter(x => x.estado === 'procesado').length,
      sin_monto_n: en_camino.filter(x => x.monto == null).length,
      confirmados_hoy_n: confirmados_hoy.length,
      confirmados_hoy_monto: sum(confirmados_hoy),
    };

    return json(200, { en_camino, confirmados_hoy, totales, hoy: hoyISO, ahora: new Date().toISOString() });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

module.exports.handler = require('./_errores').conErrores('dir-pagos', module.exports.handler);
