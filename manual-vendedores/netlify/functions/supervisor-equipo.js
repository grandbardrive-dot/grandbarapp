// ============================================================
//  GrandBar Hub · Function · supervisor-equipo
//   Devuelve, para el SUPERVISOR logueado, los datos de TODO su
//   equipo (vendedores de su región + canal):
//     - resumen por vendedor (# clientes, saldo, deuda vencida, tareas hoy)
//     - totales del equipo
//     - ?clientes=1        → lista completa de clientes del equipo
//     - ?vendedor=CODIGO   → clientes de ese vendedor (drill-in)
//     - ?cliente=CODIGO    → ficha de la cuenta de un cliente del equipo, la misma que ve
//                            Dirección en Cobranzas › Clientes › Ver (09/12/2026)
//   Fuente de clientes/saldo: cuentas_cubo (Cobranzas, service role).
//   Env: COBRANZAS_SERVICE_ROLE, HUB_SERVICE_ROLE
// ============================================================

const { regionDe } = require('./_equipo.js');
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_ANON = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const { traerTodo } = require('./_paginar.js');
const { corteVigentes, filtroVigentes } = require('./_cuentas-vigentes');
// Deuda del equipo: la misma cuenta que Dirección (Cobranzas › Clientes › Por supervisor), 07/12/2026.
const { armarPorSupervisor } = require('./_deuda-supervisores');
const { excluidos, esExcluido } = require('./_vendedores-excluidos');
const { fichaCliente } = require('./_ficha-cliente');

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const qvals = arr => arr.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',');
const num = v => { const n = Number(v); return isNaN(n) ? 0 : n; };
const normCod = x => (String(x == null ? '' : x).trim().replace(/^0+/, '') || '0');

// Cartera REAL de cada vendedor = clientes del Manual que están activos (misma
// definición que ve el vendedor: manda clientes_estado por código; si no figura,
// vale la columna activo de la tabla). Devuelve:
//   allowed          → Set de códigos activos de todo el equipo
//   vendorsWithManual→ Set de códigos de vendedor que tienen clientes en el Manual
//   countByVendor    → { codigoVendedor: cantidad de clientes activos }
async function carteraManual(codigos, vigentes) {
  const man = (p, o) => fetch(MAN_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON }, (o && o.headers) || {}) });
  const out = { allowed: new Set(), vendorsWithManual: new Set(), countByVendor: {}, est: {}, col: {} };
  try {
    const vends = await (await man('vendedores?codigo=in.(' + qvals(codigos) + ')&select=id,codigo')).json();
    if (!Array.isArray(vends) || !vends.length) return out;
    const codOf = {}; vends.forEach(v => { codOf[v.id] = String(v.codigo); });
    const ids = vends.map(v => '"' + v.id + '"').join(',');
    // Las dos pasan las mil filas: van paginadas sí o sí (un "limit" alto no sirve).
    const [cli, est] = await Promise.all([
      traerTodo(man, 'clientes?vendedor_id=in.(' + ids + ')&select=codigo_cliente,vendedor_id,activo&order=codigo_cliente.asc'),
      traerTodo(man, 'clientes_estado?select=codigo,activo&order=codigo.asc'),
    ]);
    const estMap = {}; (Array.isArray(est) ? est : []).forEach(r => { estMap[normCod(r.codigo)] = r.activo; });
    out.est = estMap;
    (Array.isArray(cli) ? cli : []).forEach(c => {
      const vcod = codOf[c.vendedor_id]; if (!vcod) return;
      out.vendorsWithManual.add(vcod);
      const k = normCod(c.codigo_cliente);
      out.col[k] = c.activo;
      const activo = (k in estMap) ? estMap[k] : (c.activo !== false);
      // Cuenta solo las que siguen activas en CUBO (19/11/2026): así da lo mismo que la pestaña
      // Clientes del vendedor (clientes-hub filtra igual). Si no se pudo saber, cuenta todas, como antes.
      if (activo) { out.allowed.add(k); if (!vigentes || vigentes.has(k)) out.countByVendor[vcod] = (out.countByVendor[vcod] || 0) + 1; }
    });
  } catch (e) {}
  return out;
}

exports.handler = async (event) => {
  try {
    const cobService = process.env.COBRANZAS_SERVICE_ROLE;
    const hubService = process.env.HUB_SERVICE_ROLE;
    if (!cobService) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión' });

    // Validar token Hub + traer perfil del supervisor
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,canal,region,codigo_vendedor,es_supervisor', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = (await pRes.json())[0] || {};
    if (!perfil.es_supervisor) return json(403, { error: 'Solo para supervisores.' });

    // Aceptan opciones (las usa traerTodo para pedir de a mil filas).
    const hub = (path, o) => fetch(HUB_URL + '/rest/v1/' + path, { headers: Object.assign({ apikey: hubService || HUB_ANON, Authorization: 'Bearer ' + (hubService || token) }, (o && o.headers) || {}) });
    const cob = (path, o) => fetch(COB_URL + '/rest/v1/' + path, { headers: Object.assign({ apikey: cobService, Authorization: 'Bearer ' + cobService }, (o && o.headers) || {}) });

    // Equipo: vendedores de la misma región + canal (o 'ambos')
    // Vendedores excluidos (25/11/2026, archivo de SHARE): no van en la lista (_vendedores-excluidos.js).
    const EX = await excluidos();
    const eqRes = await hub('usuarios?rol=eq.ventas&select=nombre,codigo_vendedor,canal,region');
    const pc = String(perfil.canal || '').toLowerCase(), preg = regionDe(perfil);
    const enEquipo = u => {
      if (preg && regionDe(u) !== preg) return false;
      const uc = String(u.canal || '').toLowerCase();
      return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
    };
    const vendedoresHub = (await eqRes.json()) || [];
    const equipo = vendedoresHub.filter(u => !esExcluido(EX, u.codigo_vendedor)).filter(enEquipo).filter(u => u.codigo_vendedor);

    // Ficha de un cliente (09/12/2026, pedido del usuario: "que los supervisores puedan tocar en sus
    // clientes con deuda y les salga el detalle, tal cual le sale a Fernando"). Misma lectura que
    // Dirección (_ficha-cliente.js). Solo clientes de su equipo: el vendedor de la cuenta tiene que
    // ser de su región y canal. Cuentan también los excluidos, porque la deuda del equipo los incluye
    // (en Cobranzas nadie está excluido). Es para mirar: no se bloquea ni se escribe desde acá.
    const qc = (event.queryStringParameters || {}).cliente;
    if (qc) {
      const leerCob = async p => { const r = await cob(p); return r.ok ? await r.json() : []; };
      const deEquipo = new Set(vendedoresHub.filter(enEquipo).map(u => normCod(u.codigo_vendedor)).filter(c => c !== '0'));
      const cta = await leerCob('cuentas_cubo?select=vendedor&codigo=eq.' + encodeURIComponent(qc));
      if (!cta.length) return json(404, { error: 'No encontré la cuenta ' + qc + '.' });
      if (!deEquipo.has(normCod(cta[0].vendedor))) return json(403, { error: 'Ese cliente no es de tu equipo.' });
      const d = await fichaCliente(leerCob, qc);
      const f = d.ficha;
      return json(200, { ...d, ficha: f ? { estado: f.estado, comercio: f.comercio, nombre: f.nombre, whatsapp: f.whatsapp } : null });
    }
    const codigos = equipo.map(v => String(v.codigo_vendedor));
    const nombreDeCod = {}; equipo.forEach(v => { nombreDeCod[String(v.codigo_vendedor)] = v.nombre; });

    if (!codigos.length) return json(200, { nombre: perfil.nombre, canal: perfil.canal, region: perfil.region, equipo: [], totales: { vendedores: 0, clientes: 0, saldo: 0, vencida: 0 }, clientes: [] });

    // Clientes de todo el equipo desde cuentas_cubo.
    // PAGINADO: un equipo pasa las mil filas fácil y la base corta ahí sin avisar.
    // Cuando se cortaba, la deuda del supervisor daba menos que la del vendedor
    // (Exequiel: 29 mil acá contra 34 mil en su panel).
    let clientes = await traerTodo(cob, 'cuentas_cubo?vendedor=in.(' + qvals(codigos) + ')&select=codigo,nombre,saldo,vencida,telefono,vendedor,actualizado&order=codigo.asc');
    if (!Array.isArray(clientes)) clientes = [];
    // Fecha real del último sync con el ERP (Aikon) — la más reciente del cubo.
    let actualizado = null;
    for (const c of clientes) { if (c.actualizado && (!actualizado || c.actualizado > actualizado)) actualizado = c.actualizado; }
    // La deuda vencida no puede superar el saldo neto: una nota de crédito / anticipo
    // baja la deuda aunque el cubo viejo la dejara inflada. (Corrige la vista al toque.)
    clientes = clientes.map(c => ({ ...c, vencida: Math.max(0, num(c.vencida)) })); // vencida = facturas vencidas menos el saldo a favor (07/12/2026)

    // Los clientes OCULTOS no van, ni en las listas ni en la plata, aunque deban: "si tienen
    // deuda no importa, los pueden ocultar igual; la deuda es tarea de Administración, fuera de
    // las apps" (dueño, 15/10/2026). Es la misma regla que la pantalla de deuda del vendedor
    // (cuentas-vendedor), así los dos paneles dan los mismos números. Oculto = clientes_estado
    // por código; si no figura, la columna activo del Manual. Un cliente que el ERP tiene a
    // nombre del vendedor y no está en el Manual se cuenta (no está oculto).
    // El número de clientes sigue siendo el de la cartera del Manual ("Mi cartera").
    // Cuentas vigentes en CUBO (las que vinieron en la última corrida), para contar la cartera igual que el vendedor.
    let vigentes = null;
    try {
      const corte = await corteVigentes(cob);
      const tc = corte ? new Date(corte).getTime() : null;
      if (tc) vigentes = new Set(clientes.filter(c => !c.actualizado || new Date(c.actualizado).getTime() >= tc).map(c => normCod(c.codigo)));
    } catch (e) {}
    const cartera = await carteraManual(codigos, vigentes);
    const oculto = c => {
      const k = normCod(c.codigo);
      return (k in cartera.est) ? cartera.est[k] === false : cartera.col[k] === false;
    };
    const crudos = clientes;
    clientes = clientes.filter(c => !oculto(c));

    // DEUDA = la misma que ve Dirección (Fernando, Sebastián, Agostina) en Cobranzas › Clientes ›
    // Por supervisor, para este equipo (07/12/2026, pedido del usuario: "que sean los mismos datos").
    // Sale de _deuda-supervisores.js: cuentas vigentes en CUBO, sin sacar clientes ocultos ni
    // vendedores excluidos (en Cobranzas nadie está excluido). Los clientes que no deben siguen la
    // regla de antes (los ocultos no van). Si no se pudo armar, queda la cuenta anterior.
    const qp = event.queryStringParameters || {};
    let deuda = null;
    if (hubService) {
      try {
        const VIG = await filtroVigentes(cob);
        const { bloques } = await armarPorSupervisor({ hubKey: hubService, leerTodo: p => traerTodo(cob, p), VIG, Z: null });
        deuda = bloques.find(b => b.id === 'sup-' + String(perfil.codigo_vendedor || '').trim()) || null;
      } catch (e) { deuda = null; }
    }
    if (deuda) {
      const crudo = {}; crudos.forEach(c => { crudo[normCod(c.codigo)] = c; });
      clientes = clientes.filter(c => !(num(c.saldo) > 0 || num(c.vencida) > 0))
        .concat(deuda.clientes.map(d => ({ ...(crudo[normCod(d.codigo)] || {}), codigo: d.codigo, nombre: d.nombre, saldo: d.saldo, vencida: d.vencida, vendedor: d.vendedor_cod })));
    }
    // La lista "Deuda del equipo", igual que el desplegable del supervisor en el panel de Dirección.
    if (qp.deuda) return json(200, deuda ? { total: deuda.total, clientes: deuda.clientes } : { error: 'No se pudo armar la deuda del equipo.' });

    // ¿drill-in de un vendedor puntual?
    if (qp.vendedor) {
      const cod = String(qp.vendedor);
      let lista = clientes.filter(c => String(c.vendedor) === cod);
      lista = await enriquecerGeo(lista, hubService);
      return json(200, { vendedor: cod, nombre: nombreDeCod[cod] || cod, clientes: lista });
    }

    // Agregados por vendedor
    const agg = {};
    codigos.forEach(cod => { agg[cod] = { codigo: cod, nombre: nombreDeCod[cod] || cod, clientes: 0, saldo: 0, vencida: 0 }; });
    clientes.forEach(c => { const a = agg[String(c.vendedor)]; if (a) { a.clientes++; a.saldo += num(c.saldo); a.vencida += num(c.vencida); } });
    // El número de clientes lo manda la cartera del Manual (lo que ve el vendedor).
    codigos.forEach(cod => { if (cartera.vendorsWithManual.has(cod)) agg[cod].clientes = cartera.countByVendor[cod] || 0; });

    // Tareas completadas hoy por vendedor (señal de cumplimiento)
    let compHoy = {};
    if (hubService) {
      const hoy = new Date().toISOString().slice(0, 10);
      const compRes = await hub('tareas_completadas?fecha=eq.' + hoy + '&vendedor=in.(' + qvals(codigos) + ')&select=vendedor');
      (await compRes.json().catch(() => []) || []).forEach(x => { compHoy[String(x.vendedor)] = (compHoy[String(x.vendedor)] || 0) + 1; });
    }
    // Ventas y cobros del día para las tarjetas (27/11/2026). Si algo no se pudo leer, va null
    // (la pantalla muestra "—"), nunca un cero inventado.
    const vc = await ventasYCobros(codigos, cob);
    const de = (m, cod) => (m ? (m[cod3(cod)] || 0) : null);
    const equipoOut = codigos.map(cod => ({
      ...agg[cod], tareas_hoy: compHoy[cod] || 0,
      venta_hoy: de(vc.hoy, cod), venta_ant: de(vc.ant, cod), ccc_mes: de(vc.ccc, cod), cobrado_hoy: de(vc.cobrado, cod),
    })).sort((a, b) => (b.venta_hoy || 0) - (a.venta_hoy || 0) || (b.venta_ant || 0) - (a.venta_ant || 0));
    const totales = equipoOut.reduce((t, v) => ({ vendedores: t.vendedores + 1, clientes: t.clientes + v.clientes, saldo: t.saldo + v.saldo, vencida: t.vencida + v.vencida }), { vendedores: 0, clientes: 0, saldo: 0, vencida: 0 });
    // Saldo y vencida del equipo: el total de Dirección (incluye vendedores que no tienen tarjeta acá).
    if (deuda) { totales.saldo = deuda.total.saldo; totales.vencida = deuda.total.vencida; }

    let listaClientes = [];
    if (qp.clientes) {
      listaClientes = await enriquecerGeo(clientes.map(c => ({ ...c, vendedor_nombre: nombreDeCod[String(c.vendedor)] || c.vendedor })), hubService);
    }

    return json(200, { nombre: perfil.nombre, canal: perfil.canal, region: perfil.region, equipo: equipoOut, totales, clientes: listaClientes, actualizado,
      hoy: vc.fechaHoy, fecha_ant: vc.fechaAnt, ventas_actualizadas: vc.ventasActualizadas, cobros_actualizados: vc.cobrosActualizados });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// ── Tarjetas del equipo (27/11/2026, diseño "tarjetas-vendedores.html" del usuario) ──
//   venta_hoy   = lo facturado HOY con IVA, impuesto interno y percepciones (RPC ventas_vendedor_mes,
//                 la misma cuenta que el Inicio; CUBO baja el día de hoy cada 20 minutos)
//   venta_ant   = lo mismo para el último día con facturación antes de hoy ("ayer", o el viernes si es lunes)
//   ccc_mes     = clientes con compra del mes (RPC ccc_por_vendedor: el criterio del Inicio y del Reporte diario)
//   cobrado_hoy = recibos del ERP de hoy por vendedor (recibos_erp, base de Cobranzas, sin anulados).
//                 Salen cuando Administración procesa el cobro en CUBO (recibos-erp-cron cada 15 min).
// Todo con el código de 3 dígitos ("007"), que es como vienen ventas_cliente y recibos_erp.
const cod3 = c => { const s = String(c == null ? '' : c).trim(); return /^\d+$/.test(s) ? s.padStart(3, '0') : s; };
async function ventasYCobros(codigos, cob) {
  const out = { hoy: null, ant: null, ccc: null, cobrado: null, fechaHoy: null, fechaAnt: null, ventasActualizadas: null, cobrosActualizados: null };
  const cods = [...new Set(codigos.map(cod3))];
  const fechaHoy = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);   // hora de Argentina
  out.fechaHoy = fechaHoy;
  const man = (p, o) => fetch(MAN_URL + '/rest/v1/' + p, Object.assign({}, o, { headers: Object.assign({ apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON, 'Content-Type': 'application/json' }, (o && o.headers) || {}) }));
  const rpc = async (fn, body) => { const r = await man('rpc/' + fn, { method: 'POST', body: JSON.stringify(body) }); if (!r.ok) throw new Error(fn + ' ' + r.status); return r.json(); };
  const sumaPor = filas => { const m = {}; (filas || []).forEach(f => { const k = cod3(f.vendedor); m[k] = (m[k] || 0) + num(f.total); }); return m; };

  await Promise.all([
    // Hoy y el último día con facturación.
    (async () => {
      try {
        const [filasHoy, ult] = await Promise.all([
          rpc('ventas_vendedor_mes', { p_desde: fechaHoy, p_hasta: fechaHoy, p_vendedores: cods }),
          man('ventas_cliente?fecha=lt.' + fechaHoy + '&select=fecha&order=fecha.desc&limit=1').then(r => (r.ok ? r.json() : [])),
        ]);
        out.hoy = sumaPor(filasHoy);
        const fa = Array.isArray(ult) && ult[0] && ult[0].fecha;
        if (fa) { out.fechaAnt = fa; out.ant = sumaPor(await rpc('ventas_vendedor_mes', { p_desde: fa, p_hasta: fa, p_vendedores: cods })); }
      } catch (e) {}
    })(),
    (async () => {
      try {
        const filas = await rpc('ccc_por_vendedor', { p_desde: fechaHoy.slice(0, 8) + '01', p_hasta: fechaHoy });
        const m = {}; (filas || []).forEach(f => { m[cod3(f.vendedor)] = num(f.ccc); }); out.ccc = m;
      } catch (e) {}
    })(),
    // Cuándo se bajó el día de hoy (el sync parcial de hoy no deja fila en ventas_sync_log).
    (async () => {
      try {
        const r = await man('ventas_articulos?fecha=eq.' + fechaHoy + '&select=actualizado&order=actualizado.desc.nullslast&limit=1');
        const x = r.ok ? await r.json() : []; out.ventasActualizadas = (x[0] && x[0].actualizado) || null;
      } catch (e) {}
    })(),
    (async () => {
      try {
        const filas = await traerTodo(cob, 'recibos_erp?fecha=eq.' + fechaHoy + '&or=(anulado.is.null,anulado.is.false)&vendedor=in.(' + qvals(cods) + ')&select=vendedor,total&order=numero.asc');
        const m = {}; (filas || []).forEach(f => { const k = cod3(f.vendedor); m[k] = (m[k] || 0) + num(f.total); }); out.cobrado = m;
        const rs = await cob('recibos_series?select=actualizado&order=actualizado.desc.nullslast&limit=1');
        const x = rs.ok ? await rs.json() : []; out.cobrosActualizados = (x[0] && x[0].actualizado) || null;
      } catch (e) {}
    })(),
  ]);
  return out;
}

// Agrega dirección/localidad/coords desde clientes_geo (Hub) por código numérico
async function enriquecerGeo(lista, hubService) {
  if (!hubService || !lista.length) return lista;
  const nums = [...new Set(lista.map(c => parseInt(c.codigo, 10)).filter(n => !isNaN(n)))];
  const geoMap = {};
  for (let i = 0; i < nums.length; i += 300) {
    const lote = nums.slice(i, i + 300);
    const gRes = await fetch(HUB_URL + '/rest/v1/clientes_geo?select=codigo,direccion,localidad,lat,lng&codigo=in.(' + lote.join(',') + ')', { headers: { apikey: hubService, Authorization: 'Bearer ' + hubService } });
    const gArr = await gRes.json().catch(() => []);
    if (Array.isArray(gArr)) for (const g of gArr) geoMap[g.codigo] = g;
  }
  return lista.map(c => { const g = geoMap[parseInt(c.codigo, 10)]; return g ? { ...c, direccion: g.direccion, localidad: g.localidad, lat: g.lat, lng: g.lng } : c; });
}

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('supervisor-equipo', module.exports.handler);
