// ============================================================
//  GrandBar Hub · Function programada · reporte-diario-guardar  (01/12/2026)
//  Historial del Reporte diario: todas las noches (23:50 de Argentina) guarda los objetivos
//  del mes ("Presupuesto Ventas" y "Objetivo CCC", planillas de Drive que Administración pisa
//  cada mes) y los clientes activos por vendedor, en reporte_diario_guardado del Portal.
//  Lo último que se guarda dentro de un mes queda como su cierre: con eso el reporte puede
//  mostrar los meses anteriores con sus objetivos (ver _reporte-guardado.js).
//  El reporte también guarda cada vez que alguien lo abre en el mes en curso; esto asegura
//  el cierre aunque nadie lo abra el último día.
//  Env: HUB_SERVICE_ROLE y COBRANZAS_SERVICE_ROLE (activos).
// ============================================================
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const OBJ = require('./_objetivos-vendedores');
const HIST = require('./_reporte-guardado');

const handler = async () => {
  if (!process.env.HUB_SERVICE_ROLE) return { statusCode: 500, body: 'Falta HUB_SERVICE_ROLE' };
  const mes = HIST.hoyAR().slice(0, 7);
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  const cob = p => fetch(COB_URL + '/rest/v1/' + p, { headers: { apikey: service, Authorization: 'Bearer ' + service } });
  const errores = [];
  const [presupuesto, objCCC, activos] = await Promise.all([
    // La hoja del mes en curso de cada planilla (null si todavía no la cargaron: no se guarda nada).
    OBJ.leerPresupuestoMes(mes).catch(e => { errores.push('Presupuesto Ventas: ' + e.message); return null; }),
    OBJ.leerObjetivoCCC(mes).catch(e => { errores.push('Objetivo CCC: ' + e.message); return null; }),
    service ? HIST.contarActivos(cob).catch(e => { errores.push('activos: ' + e.message); return null; }) : null,
  ]);
  await HIST.guardarMes(mes, { presupuesto, obj_ccc: objCCC, activos });
  if (errores.length) console.error('reporte-diario-guardar ' + mes + ': ' + errores.join(' | '));
  return { statusCode: 200, body: JSON.stringify({ mes, filas: presupuesto ? presupuesto.length : 0, vendedores_activos: activos ? Object.keys(activos).length : 0, errores }) };
};

exports.handler = require('./_corrida').conRegistro('reporte-diario-guardar', handler);
