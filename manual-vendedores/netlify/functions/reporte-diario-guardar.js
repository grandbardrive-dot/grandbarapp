// ============================================================
//  GrandBar Hub · Function programada · reporte-diario-guardar  (01/12/2026)
//  Historial del Reporte diario: todas las noches (23:50 de Argentina) guarda los objetivos
//  del mes ("Presupuesto Ventas" y "Objetivo CCC", planillas de Drive que Administración pisa
//  cada mes) y los clientes activos por vendedor, en reporte_diario_guardado del Portal.
//  Lo último que se guarda dentro de un mes queda como su cierre: con eso el reporte puede
//  mostrar los meses anteriores con sus objetivos (ver _reporte-guardado.js).
//  El reporte también guarda cada vez que alguien lo abre en el mes en curso; esto asegura
//  el cierre aunque nadie lo abra el último día.
//  02/12/2026 (pedido del usuario: "los clientes activos de los meses los vayas guardando vos"):
//  además guarda la LISTA de clientes activos del mes (un cliente por fila, con vendedor,
//  equipo, tipo y si compró) en clientes_activos_mes. La última noche del mes es su cierre:
//  el reporte usa ese cierre para el mes antes que "Clientes activos.xlsx".
//  Arreglo del mismo día: `cob` no pasaba el encabezado de página que manda traerTodo, así que
//  se repetían las primeras 1000 cuentas y los activos por vendedor salían inflados.
//  Env: HUB_SERVICE_ROLE y COBRANZAS_SERVICE_ROLE (activos).
// ============================================================
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const OBJ = require('./_objetivos-vendedores');
const HIST = require('./_reporte-guardado');

const handler = async () => {
  if (!process.env.HUB_SERVICE_ROLE) return { statusCode: 500, body: 'Falta HUB_SERVICE_ROLE' };
  const hoy = HIST.hoyAR();
  const mes = hoy.slice(0, 7);
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  const cob = (p, o) => fetch(COB_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: service, Authorization: 'Bearer ' + service }, (o && o.headers) || {}) });
  const errores = [];
  const [presupuesto, objCCC, lista, compraron] = await Promise.all([
    // La hoja del mes en curso de cada planilla (null si todavía no la cargaron: no se guarda nada).
    OBJ.leerPresupuestoMes(mes).catch(e => { errores.push('Presupuesto Ventas: ' + e.message); return null; }),
    OBJ.leerObjetivoCCC(mes).catch(e => { errores.push('Objetivo CCC: ' + e.message); return null; }),
    service ? HIST.listarActivos(cob).catch(e => { errores.push('activos: ' + e.message); return null; }) : null,
    HIST.compraronEntre(mes + '-01', hoy).catch(e => { errores.push('compraron: ' + e.message); return null; }),
  ]);
  if (!service) errores.push('Falta COBRANZAS_SERVICE_ROLE: no se guardan los activos.');
  const activos = lista ? HIST.contarLista(lista) : null;
  await HIST.guardarMes(mes, { presupuesto, obj_ccc: objCCC, activos });
  if (lista) await HIST.guardarLista(mes, lista, compraron).catch(e => { errores.push('lista: ' + e.message); });
  if (errores.length) console.error('reporte-diario-guardar ' + mes + ': ' + errores.join(' | '));
  return {
    statusCode: 200,
    body: JSON.stringify({ mes, filas: presupuesto ? presupuesto.length : 0, vendedores_activos: activos ? Object.keys(activos).length : 0, clientes_activos: lista ? lista.length : 0, compraron: compraron ? compraron.length : null, errores }),
  };
};

exports.handler = require('./_corrida').conRegistro('reporte-diario-guardar', handler);
