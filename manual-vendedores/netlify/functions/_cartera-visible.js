// ============================================================
//  Cartera visible del vendedor (04/12/2026).
//  De las cuentas de CUBO de un vendedor (cuentas_cubo), deja solo las que ve en su
//  lista de Clientes. Es la misma regla que cuentas-vendedor (pasos 3a y 3b):
//   1) Vigente en CUBO: actualizada en la última corrida (_cuentas-vigentes.js). Las que
//      CUBO dio de baja se quedan en cuentas_cubo con 'actualizado' viejo.
//   2) No quitada de la cartera: manda clientes_estado (botón Quitar, por código); si el
//      código no figura ahí, la columna activo de clientes del Manual.
//  Origen: la Agenda Eficiente de Juan Pablo Fransó (024) le ofrecía Vinoteca Beodo para
//  agregar, que CUBO dio de baja el 29/10 y él quitó de su cartera el 10/11.
//  Las filas tienen que traer 'codigo' y 'actualizado'. Si algo no se puede leer, ese
//  paso no filtra (se devuelven las filas como estaban, igual que cuentas-vendedor).
// ============================================================
const { corteVigentes } = require('./_cuentas-vigentes');
const { traerTodo } = require('./_paginar');

const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const man = (p, o) => fetch(MAN_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY }, (o && o.headers) || {}) });
const norm = x => (String(x == null ? '' : x).trim().replace(/^0+/, '') || '0');

// cob(path) → Response de la base de Cobranzas. codigoVendedor = '024', etc.
async function carteraVisible(cob, codigoVendedor, filas) {
  let out = Array.isArray(filas) ? filas : [];
  try {
    const corte = await corteVigentes(cob);
    if (corte) { const t = new Date(corte).getTime(); out = out.filter(c => !c.actualizado || new Date(c.actualizado).getTime() >= t); }
  } catch (e) { /* sin la fecha de corte, no se filtra por CUBO */ }
  try {
    const vend = (await (await man('vendedores?codigo=eq.' + encodeURIComponent(codigoVendedor) + '&select=id')).json())[0];
    const [est, cli] = await Promise.all([
      traerTodo(man, 'clientes_estado?select=codigo,activo&order=codigo.asc'),
      vend ? traerTodo(man, 'clientes?vendedor_id=eq.' + vend.id + '&select=codigo_cliente,activo&order=codigo_cliente.asc') : [],
    ]);
    const estMap = {}; (Array.isArray(est) ? est : []).forEach(r => { estMap[norm(r.codigo)] = r.activo; });
    const colMap = {}; (Array.isArray(cli) ? cli : []).forEach(r => { colMap[norm(r.codigo_cliente)] = r.activo; });
    const oculto = c => { const k = norm(c.codigo); if (k in estMap) return estMap[k] === false; return colMap[k] === false; };
    out = out.filter(c => !oculto(c));
  } catch (e) { /* si no se puede leer el Manual, no se filtran los ocultos */ }
  return out;
}

module.exports = { carteraVisible };
