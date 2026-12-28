// ============================================================
//  GrandBar Hub · Function · reporte-diario  (18/11/2026)
//  "Reporte diario" (reporte-diario.html), como la planilla que armaba Administración:
//  todos los vendedores, por equipo, en el mes en curso. Está en el panel de supervisores
//  (Mi equipo) y en el de Fernando (dir-reporte.html, embebido).
//
//   · Equipos y orden = "Presupuesto Ventas.xlsx" (las filas en MAYÚSCULAS son los
//     subtotales de cada equipo). Solo entran los vendedores de esa planilla.
//   · Unidades por rubro y clientes con compra = RPC reporte_diario_mes (base del Manual,
//     ventas_cliente, que baja de CUBO cada 20 minutos): 01 vinos, 02 espirituosas,
//     07 sin alcohol, 05 cervezas, 04 cafés. Con compra = todo cliente que aparece en sus
//     ventas del mes con algún renglón con unidades (una nota de crédito sola no cuenta, 30/11/2026).
//   · Pesos = lo mismo que "Ventas acumuladas" del Inicio (ventas_vendedor_mes).
//   · Objetivos: vinos y spirits de Presupuesto Ventas; clientes de "Objetivo CCC.xlsx".
//   · Clientes activos = cuentas_cubo vigentes (base de Cobranzas) por vendedor.
//  Quién lo ve (18/11/2026, pedido del usuario: "solo en panel de supervisores y Fernando"):
//  supervisores y Dirección, más Desarrollo y Diseño, que mantienen el sistema. Los
//  vendedores y la tienda no: reciben 403.
//  19/11/2026 (pedido del usuario): también Juan Pablo Sepúlveda (Trade, rol torneo,
//  trade-reporte.html), Luciana (compras, admin-reporte-diario.html) y, del equipo de
//  Administración, solo Kathy (por su mail, REP_MAILS; equipo-panel.html#reporte).
//  El subtotal "Distribución" deja afuera a Mayorista Mendoza (014) y Mayorista San Luis
//  (008), como la planilla de Administración: lo arma la pantalla con `distribucion`.
//  Historial (01/12/2026, pedido del usuario: "seleccionar hasta dos meses atrás"): ?mes=AAAA-MM
//  con el mes en curso o uno de los tres anteriores (septiembre sumado el mismo 01/12). Las ventas de un mes pasado se recalculan de
//  CUBO (mes completo); los objetivos y los activos salen de lo guardado ese mes
//  (_reporte-guardado.js). Un mes sin nada guardado sale sin objetivos ni activos.
//  02/12/2026: los activos de un mes cerrado salen del cierre que guarda reporte-diario-guardar
//  la última noche del mes; si no hay, de su hoja en "Clientes activos.xlsx" (Sebastián, SHARE,
//  septiembre a noviembre); si tampoco, de lo guardado. El mes en curso, de CUBO.
//  Env: COBRANZAS_SERVICE_ROLE (sin ella, los activos quedan en blanco) y HUB_SERVICE_ROLE (historial).
// ============================================================
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY  = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const HIST = require('./_reporte-guardado');   // historial: objetivos y activos de cada mes (01/12/2026)
const { miraDireccion } = require('./_ver-direccion');   // Sebastián: panel de Dirección solo para mirar (01/12/2026)
const OBJ = require('./_objetivos-vendedores');
const { cod3, norm } = OBJ;
// Vendedores excluidos (25/11/2026): si alguno del archivo "Vendedores Excluidos.xlsx" (SHARE)
// figura en Presupuesto Ventas, no sale en el reporte ni suma en los subtotales.
const { excluidos, esExcluido } = require('./_vendedores-excluidos');

const PUEDEN = ['admin', 'direccion', 'duenio', 'desarrollo', 'diseno', 'torneo', 'compras'];   // + es_supervisor
const REP_MAILS = ['kolivares@grandbar.com.ar'];   // Kathy (contadora), rol equipo_admin
// Bajar la lista de clientes activos de un mes cerrado (?lista=1, 02/12/2026). El usuario eligió
// "Fernando, Sebastián y los supervisores": Fernando tiene el rol admin (es el único), Sebastián
// entra por mail (miraDireccion) y los supervisores por es_supervisor. Los demás que ven el
// reporte (Trade, Luciana, Kathy, Desarrollo/Diseño) no.
const PUEDEN_LISTA = ['admin', 'direccion', 'duenio'];
const FUERA_DE_DISTRIBUCION = ['014', '008'];   // Mayorista Mendoza y Mayorista San Luis
const NOMBRE_EQUIPO = { 'EQUIPO SL': 'EQUIPO SAN LUIS', 'MAYORISTA MDZ': 'MAYORISTA MENDOZA', 'MAYORISTA SL': 'MAYORISTA SAN LUIS' };

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

exports.handler = async (event) => {
  try {
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión.' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión.' });
    const user = await uRes.json();
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,codigo_vendedor,es_supervisor', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await pRes.json()) || [])[0] || {};
    const rol = String(perfil.rol || '').toLowerCase();
    const mail = String(user.email || '').trim().toLowerCase();
    if (!perfil.es_supervisor && !PUEDEN.includes(rol) && !REP_MAILS.includes(mail) && !miraDireccion(mail)) return json(403, { error: 'El reporte diario es para supervisores y Dirección.' });

    // Mes en curso (en hora de Argentina) o uno de los tres anteriores (?mes=AAAA-MM).
    const hoyAR = HIST.hoyAR();
    const mesActual = hoyAR.slice(0, 7);
    const meses = HIST.mesesDisponibles(mesActual);
    const qs = event.queryStringParameters || {};
    const mes = qs.mes ? String(qs.mes).trim() : mesActual;
    if (!meses.includes(mes)) return json(400, { error: 'Se puede ver el mes en curso y los ' + HIST.MESES_ATRAS + ' anteriores.' });
    const enCurso = mes === mesActual;
    const desde = mes + '-01';
    const hasta = enCurso ? hoyAR : HIST.ultimoDia(mes);

    const puedeLista = !!perfil.es_supervisor || PUEDEN_LISTA.includes(rol) || miraDireccion(mail);
    const man = (p, o) => fetch(MAN_URL + '/rest/v1/' + p, Object.assign({}, o || {}, { headers: Object.assign({ apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY }, (o && o.headers) || {}) }));

    // ?lista=1: la lista de clientes activos del mes, para bajarla en Excel.
    if (qs.lista) {
      if (!puedeLista) return json(403, { error: 'La lista de clientes activos es para Dirección y supervisores.' });
      if (enCurso) return json(400, { error: 'La lista de clientes activos queda guardada al cerrar el mes.' });
      const l = await listaActivos(mes, man);
      return l ? json(200, l) : json(404, { error: 'No hay lista de clientes activos de ese mes.' });
    }

    const service = process.env.COBRANZAS_SERVICE_ROLE;
    const cob = (p, o) => fetch(COB_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: service, Authorization: 'Bearer ' + service }, (o && o.headers) || {}) });
    const avisos = [];

    // Objetivos del mes: primero la hoja de ese mes en la planilla (Objetivo CCC tiene una hoja
    // por mes desde el 01/12/2026); si la planilla no lo tiene, lo guardado ese mes.
    // Mes pasado: los activos salen de lo guardado ese mes.
    const guardado = enCurso ? null : await HIST.leerMes(mes).catch(e => { avisos.push('No se pudo leer el historial: ' + e.message); return null; });
    let presuDelArchivo = false, cccDelArchivo = false, conObjBotellas = true, conObjCCC = true, errObjCCC = false, activosDelArchivo = false;

    const [vendedores, presupuesto, objCCC, ventas, activos] = await Promise.all([
      man('vendedores?select=codigo,nombre').then(r => r.ok ? r.json() : []).catch(() => []),
      (async () => {
        const delMes = await OBJ.leerPresupuestoMes(mes);
        if (delMes) { presuDelArchivo = true; return delMes; }
        if (guardado && Array.isArray(guardado.presupuesto) && guardado.presupuesto.length) return guardado.presupuesto;
        // Sin objetivos de ese mes: la planilla vigente solo para los equipos y el orden.
        conObjBotellas = false;
        return (await OBJ.leerPresupuesto()).map(x => Object.assign({}, x, { vinos: null, spirits: null }));
      })().catch(e => ({ error: (e && e.message) || String(e) })),
      (async () => {
        const delMes = await OBJ.leerObjetivoCCC(mes);
        if (delMes) { cccDelArchivo = true; return delMes; }
        if (guardado && guardado.obj_ccc && Object.keys(guardado.obj_ccc).length) return guardado.obj_ccc;
        conObjCCC = false;
        return {};
      })().catch(() => { conObjCCC = false; errObjCCC = true; avisos.push('No se pudo leer "Objetivo CCC": los objetivos de clientes quedan en blanco.'); return {}; }),
      man('rpc/reporte_diario_mes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_desde: desde, p_hasta: hasta }) })
        .then(async r => { if (!r.ok) throw new Error('ventas ' + r.status); return r.json(); }),
      !enCurso ? (async () => {
        // Mes cerrado: primero el cierre que guardamos (la última noche del mes,
        // reporte-diario-guardar, desde diciembre de 2026); si no hay, la hoja de ese mes en
        // "Clientes activos.xlsx" (Sebastián, septiembre a noviembre); si no, lo guardado.
        if (guardado && guardado.activos && Object.keys(guardado.activos).length && guardado.activos_al === HIST.ultimoDia(mes)) return guardado.activos;
        const delMes = await OBJ.leerActivosMes(mes).catch(e => { avisos.push('No se pudo leer "Clientes activos": ' + e.message); return null; });
        if (delMes && Object.keys(delMes).length) { activosDelArchivo = true; return delMes; }
        return (guardado && guardado.activos) || null;
      })() : (async () => {
        if (!service) { avisos.push('Falta la clave de la base de Cobranzas: los clientes activos quedan en blanco.'); return null; }
        return HIST.contarActivos(cob);
      })().catch(() => { avisos.push('No se pudieron contar los clientes activos.'); return null; }),
    ]);

    if (!Array.isArray(presupuesto)) return json(502, { error: 'No se pudo leer la planilla "Presupuesto Ventas" (' + (presupuesto && presupuesto.error) + ').' });

    // Mes en curso: se guarda lo leído para el historial (lo último del mes queda como su cierre).
    if (enCurso) {
      await HIST.guardarMes(mes, { presupuesto: presuDelArchivo ? presupuesto : null, obj_ccc: cccDelArchivo ? objCCC : null, activos })
        .catch(e => { avisos.push(e.message); });
    }

    const porVendedor = {};
    (Array.isArray(ventas) ? ventas : []).forEach(v => { porVendedor[cod3(v.vendedor)] = v; });
    const num = x => Number(x) || 0;
    const nombreDe = {};
    (Array.isArray(vendedores) ? vendedores : []).forEach(v => { nombreDe[cod3(v.codigo)] = v.nombre; });

    // Equipos en el orden de la planilla: cada fila en MAYÚSCULAS cierra el equipo de las de arriba.
    const EX = await excluidos();
    const grupos = [];
    const usados = new Set();
    let actual = [];
    for (const fila of presupuesto) {
      if (fila.grupo) {
        if (norm(fila.nombre) === 'total') break;
        if (actual.length) grupos.push({ nombre: NOMBRE_EQUIPO[fila.nombre] || fila.nombre, filas: actual });
        actual = [];
        continue;
      }
      const codigo = OBJ.codigoDeFila(fila, vendedores || []);
      if (codigo && usados.has(codigo)) continue;
      if (codigo && esExcluido(EX, codigo)) continue;   // excluidos (25/11/2026): fuera de todo
      if (codigo) usados.add(codigo);
      const v = (codigo && porVendedor[codigo]) || {};
      actual.push({
        codigo: codigo || null,
        nombre: (codigo && nombreDe[codigo]) || fila.nombre,
        vinos: num(v.vinos), obj_vinos: fila.vinos,
        spirits: num(v.spirits), obj_spirits: fila.spirits,
        sin_alcohol: num(v.sin_alcohol), cervezas: num(v.cervezas), cafe: num(v.cafe),
        activos: activos && codigo ? (activos[codigo] || 0) : null,
        obj_ccc: codigo && codigo in objCCC ? objCCC[codigo] : null,
        ccc: num(v.ccc),
        total: num(v.total),
        distribucion: !!codigo && !FUERA_DE_DISTRIBUCION.includes(codigo),
      });
      if (!codigo) avisos.push('"' + fila.nombre + '" de Presupuesto Ventas no se encontró entre los vendedores: sale sin datos.');
    }
    if (actual.length) grupos.push({ nombre: 'OTROS', filas: actual });

    return json(200, {
      mes, meses, en_curso: enCurso, desde, hasta,
      sin_obj_botellas: !conObjBotellas,   // ese mes no tiene objetivos de vinos y spirits (ni en la planilla ni guardados)
      sin_obj_ccc: !conObjCCC && !errObjCCC,             // ídem objetivos de clientes con compra
      activos_al: enCurso ? hoyAR : activosDelArchivo ? null : ((guardado && guardado.activos && guardado.activos_al) || null),
      activos_planilla: activosDelArchivo,   // mes cerrado con sus activos de "Clientes activos.xlsx"
      // Hay lista de clientes activos para bajar (mes cerrado, y quien mira puede): la del archivo
      // de Sebastián o la que guardó reporte-diario-guardar ese mes.
      lista: puedeLista && !enCurso && (activosDelArchivo || !!(guardado && guardado.activos_al && String(guardado.activos_al).slice(0, 7) === mes)),
      codigo_propio: cod3(perfil.codigo_vendedor) || null, grupos, avisos,
    });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Lista de clientes activos de un mes cerrado: la que guardó reporte-diario-guardar (desde
// diciembre de 2026) o, si no hay, la hoja de ese mes en "Clientes activos.xlsx". En el archivo,
// "Compró" se recalcula con la regla del reporte (una nota de crédito sola no cuenta). Los
// clientes de vendedores excluidos no salen, como en todo lo de ventas.
async function listaActivos(mes, man) {
  let filas = await HIST.leerLista(mes), fuente = 'cierre';
  if (!filas.length) {
    const delArchivo = await OBJ.leerListaActivosMes(mes);
    if (!delArchivo) return null;
    const compraron = await HIST.compraronEntre(mes + '-01', HIST.ultimoDia(mes)).catch(() => null);
    const set = compraron ? new Set(compraron) : null;
    filas = delArchivo.map(c => Object.assign({}, c, { compro: set ? set.has(c.codigo) : null }));
    fuente = 'planilla';
  }
  const [EX, vendedores] = await Promise.all([
    excluidos(),
    man('vendedores?select=codigo,nombre').then(r => r.ok ? r.json() : []).catch(() => []),
  ]);
  const nombreDe = {};
  (Array.isArray(vendedores) ? vendedores : []).forEach(v => { nombreDe[cod3(v.codigo)] = v.nombre; });
  const al = fuente === 'cierre'
    ? filas.reduce((m, f) => (f.guardado_at > m ? f.guardado_at : m), '')
    : null;
  const lista = filas
    .filter(f => !(f.vendedor && esExcluido(EX, f.vendedor)))
    .map(f => ({ vendedor: f.vendedor || null, vendedor_nombre: (f.vendedor && nombreDe[f.vendedor]) || null, equipo: f.equipo || null,
      codigo: f.codigo, nombre: f.nombre || null, razon_social: f.razon_social || null, tipo: f.tipo || null, compro: f.compro == null ? null : !!f.compro }))
    .sort((a, b) => String(a.vendedor || '999').localeCompare(String(b.vendedor || '999')) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  // Fecha (Argentina) en que se guardó el cierre.
  const alAR = al ? new Date(new Date(al).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10) : null;
  return { mes, fuente, al: alAR, filas: lista };
}

module.exports.handler = require('./_errores').conErrores('reporte-diario', module.exports.handler);
