// ============================================================
//  GrandBar Hub · Function · agenda-eficiente
//   Flujo de "Agenda Eficiente" del vendedor:
//    1) categorizar clientes por frecuencia (semanal/quincenal/mensual)
//    2) armar plan MENSUAL (qué día visita a cada cliente)
//    3) enviar al supervisor -> aprobar / pedir cambios / seguimiento
//    4) agenda del día (marcar visitado + tiempo)
//   Vendedor: sobre lo suyo. Supervisor: sobre su equipo (region+canal).
//   Env: HUB_SERVICE_ROLE, COBRANZAS_SERVICE_ROLE
// ============================================================

const { regionDe } = require('./_equipo.js');
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_ANON = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const FREC = ['semanal', 'quincenal', 'mensual'];

// Dado el primer día y la frecuencia, devuelve todas las fechas del MISMO mes en
// las que hay que visitar al cliente: semanal +7, quincenal +14, mensual solo ese día.
// Ancla al mediodía para que el corrimiento horario no cambie el día.
function fechasDelMes(fechaISO, frecuencia) {
  const step = frecuencia === 'semanal' ? 7 : frecuencia === 'quincenal' ? 14 : 0;
  const [Y, M] = fechaISO.slice(0, 7).split('-').map(Number);
  const out = [fechaISO];
  if (step) {
    let t = new Date(fechaISO + 'T12:00:00Z').getTime();
    while (true) {
      t += step * 86400000;
      const d = new Date(t);
      if (d.getUTCFullYear() !== Y || (d.getUTCMonth() + 1) !== M) break;
      out.push(d.toISOString().slice(0, 10));
    }
  }
  return out;
}

// "2026-10" -> "2026-09"
function mesAntes(mes) {
  let [y, m] = String(mes).split('-').map(Number);
  m--; if (m < 1) { m = 12; y--; }
  return y + '-' + String(m).padStart(2, '0');
}

// Copia de la agenda (22/10/2026): lleva las fechas de un cliente del mes anterior
// al mes `mes`, al mismo día de la semana y a la misma semana del mes (el 2.º martes
// pasa al 2.º martes). Si el mes nuevo no tiene 5.ª semana, va a la última; los
// semanales suman la 5.ª semana si el mes nuevo la tiene. Sin fechas repetidas.
function fechasCopiadas(fechas, mes, semanal) {
  const [y, m] = mes.split('-').map(Number);
  const dias = new Date(Date.UTC(y, m, 0)).getUTCDate(), dow1 = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const set = new Set(fechas.map(iso => {
    const d0 = new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
    let d = 1 + ((d0.getUTCDay() - dow1 + 7) % 7) + (Math.ceil(d0.getUTCDate() / 7) - 1) * 7;
    if (d > dias) d -= 7;
    return d;
  }));
  if (semanal) [...set].forEach(d => { if (d > 21 && d + 7 <= dias) set.add(d + 7); });
  return [...set].sort((a, b) => a - b).map(d => mes + '-' + String(d).padStart(2, '0'));
}
const hoyAR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

// Cruce con el manual: visitas registradas (con cronómetro) por un vendedor en un rango.
// Devuelve un mapa "codigo|YYYY-MM-DD" -> { duracion } (matchea por código crudo y numérico).
async function visitasManual(codVend, desdeISO, hastaISO) {
  const man = (path, opts = {}) => fetch(MAN_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON, ...(opts.headers || {}) } });
  const map = {};
  try {
    const v = (await (await man('vendedores?codigo=eq.' + encodeURIComponent(codVend) + '&select=id&limit=1')).json())[0];
    if (!v) return map;
    let q = 'visitas?vendedor_id=eq.' + encodeURIComponent(v.id) + '&select=cliente_id,duracion_minutos,fecha,clientes(codigo_cliente)&order=fecha.desc';
    if (desdeISO) q += '&fecha=gte.' + desdeISO;
    if (hastaISO) q += '&fecha=lt.' + hastaISO;
    const rows = await traerTodo(man, q);
    (Array.isArray(rows) ? rows : []).forEach(r => {
      const cod = r.clientes && r.clientes.codigo_cliente; if (cod == null || !r.fecha) return;
      const dia = String(r.fecha).slice(0, 10);
      const info = { duracion: r.duracion_minutos != null ? r.duracion_minutos : null };
      const raw = String(cod), numKey = String(parseInt(cod, 10));
      if (!map[raw + '|' + dia]) map[raw + '|' + dia] = info;
      if (numKey !== 'NaN' && !map[numKey + '|' + dia]) map[numKey + '|' + dia] = info;
    });
  } catch (e) {}
  return map;
}
function visitaDia(map, cod, fecha) {
  if (cod == null || !fecha) return null;
  const d = String(fecha).slice(0, 10);
  return map[String(cod) + '|' + d] || map[String(parseInt(cod, 10)) + '|' + d] || null;
}

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const qv = arr => arr.map(x => '"' + String(x).replace(/"/g, '') + '"').join(',');

const { pushA } = require('./_notificar');
const { traerTodo } = require('./_paginar');
const { excluidos, esExcluido } = require('./_vendedores-excluidos');
const { carteraVisible } = require('./_cartera-visible');
exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    const cobService = process.env.COBRANZAS_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();

    const sb = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const cob = (path, opts = {}) => cobService ? fetch(COB_URL + '/rest/v1/' + path, { ...opts, headers: { apikey: cobService, Authorization: 'Bearer ' + cobService, ...(opts.headers || {}) } }) : Promise.resolve({ ok: false, json: async () => [] });

    const perfil = (await (await sb('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,canal,region,codigo_vendedor,es_supervisor')).json())[0] || {};

    async function equipoCodigos() {
      // Vendedores excluidos (25/11/2026, archivo de SHARE): no van en la lista (_vendedores-excluidos.js).
      const EX = await excluidos();
      const rows = await (await sb('usuarios?rol=eq.ventas&select=codigo_vendedor,canal,region')).json();
      const pc = String(perfil.canal || '').toLowerCase(), preg = regionDe(perfil);
      return (rows || []).filter(u => !esExcluido(EX, u.codigo_vendedor)).filter(u => {
        if (!u.codigo_vendedor) return false;
        if (preg && regionDe(u) !== preg) return false;
        const uc = String(u.canal || '').toLowerCase();
        return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
      }).map(u => String(u.codigo_vendedor)).filter(x => x && x !== 'null');
    }
    async function puede(cod) {
      if (!cod) return false;
      if (String(perfil.codigo_vendedor) === String(cod)) return true;
      if (perfil.es_supervisor) return (await equipoCodigos()).includes(String(cod));
      return false;
    }
    async function notificar(destId, n) {
      if (!destId) return;
      try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: destId, icono: n.icono || '🔔', titulo: n.titulo, detalle: n.detalle || null, link: n.link || null }) }); } catch (e) {}
      try { await pushA(sb, destId, { title: (n.icono ? n.icono + ' ' : '') + n.titulo, body: n.detalle || '', url: (n.link && String(n.link).startsWith('/')) ? n.link : ('/' + (n.link || '')), tag: n.tag }); } catch (e) {}
    }
    // supervisores del equipo del vendedor actual (por region+canal)
    async function supervisoresDe() {
      const rows = await (await sb('usuarios?es_supervisor=eq.true&select=id,canal,region,codigo_vendedor')).json();
      const pc = String(perfil.canal || '').toLowerCase(), preg = regionDe(perfil);
      return (rows || []).filter(u => {
        if (preg && regionDe(u) !== preg) return false;
        const uc = String(u.canal || '').toLowerCase();
        return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
      }).map(u => u.id);
    }
    async function idDeVendedor(cod) {
      const u = (await (await sb('usuarios?codigo_vendedor=eq.' + encodeURIComponent(cod) + '&select=id&limit=1')).json())[0];
      return u ? u.id : null;
    }
    // vendedor sobre el que se opera
    const qp = event.queryStringParameters || {};
    async function vendObjetivo(bodyVend) {
      const v = String(bodyVend || qp.vendedor || perfil.codigo_vendedor || '');
      return v;
    }

    // ---------------- POST ----------------
    if (event.httpMethod === 'POST') {
      let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}
      const vend = await vendObjetivo(b.vendedor);

      if (b.accion === 'frecuencia') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'Solo el vendedor categoriza sus clientes.' });
        if (!b.cliente_codigo) return json(400, { error: 'Falta el cliente.' });
        const frec = FREC.includes(b.frecuencia) ? b.frecuencia : 'mensual';
        const fila = { vendedor: vend, cliente_codigo: String(b.cliente_codigo), cliente_nombre: b.cliente_nombre || null, frecuencia: frec, updated_at: new Date().toISOString() };
        const r = await sb('agenda_frecuencia?on_conflict=vendedor,cliente_codigo', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(fila) });
        if (!r.ok) return json(502, { error: 'No pude guardar: ' + (await r.text()).slice(0, 150) });
        return json(200, { ok: true });
      }

      if (b.accion === 'plan-dia') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'Solo el vendedor arma su plan.' });
        if (!b.fecha) return json(400, { error: 'Falta la fecha.' });
        const mes = String(b.fecha).slice(0, 7);
        // reemplaza las asignaciones de ese día
        await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&fecha=eq.' + encodeURIComponent(b.fecha), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        const clientes = Array.isArray(b.clientes) ? b.clientes : [];
        if (clientes.length) {
          const filas = clientes.map(c => ({ vendedor: vend, mes, fecha: b.fecha, cliente_codigo: String(c.codigo), cliente_nombre: c.nombre || null, estado: 'pendiente' }));
          const r = await sb('agenda_plan', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(filas) });
          if (!r.ok) return json(502, { error: 'No pude guardar el día: ' + (await r.text()).slice(0, 150) });
        }
        return json(200, { ok: true });
      }

      // Ubicar un cliente UNA sola vez: se elige el primer día y, según su
      // frecuencia, se replica solo en el resto del mes. No duplica fechas.
      if (b.accion === 'ubicar') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'Solo el vendedor arma su plan.' });
        if (!b.cliente_codigo || !b.fecha) return json(400, { error: 'Faltan datos.' });
        const mes = String(b.fecha).slice(0, 7);
        const frow = (await (await sb('agenda_frecuencia?vendedor=eq.' + encodeURIComponent(vend) + '&cliente_codigo=eq.' + encodeURIComponent(b.cliente_codigo) + '&select=frecuencia&limit=1')).json())[0];
        const frec = frow && FREC.includes(frow.frecuencia) ? frow.frecuencia : 'mensual';
        const fechas = fechasDelMes(String(b.fecha), frec);
        const ya = await (await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&mes=eq.' + mes + '&cliente_codigo=eq.' + encodeURIComponent(b.cliente_codigo) + '&select=fecha')).json();
        const yaSet = new Set((Array.isArray(ya) ? ya : []).map(r => String(r.fecha).slice(0, 10)));
        const nuevas = fechas.filter(f => !yaSet.has(f));
        if (nuevas.length) {
          const filas = nuevas.map(f => ({ vendedor: vend, mes, fecha: f, cliente_codigo: String(b.cliente_codigo), cliente_nombre: b.cliente_nombre || null, estado: 'pendiente' }));
          const r = await sb('agenda_plan', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(filas) });
          if (!r.ok) return json(502, { error: 'No pude ubicar: ' + (await r.text()).slice(0, 150) });
        }
        return json(200, { ok: true, frecuencia: frec, fechas });
      }

      // Próxima visita (30/11/2026): la fecha que el vendedor pone en el cierre de la visita
      // del manual entra a su Agenda Eficiente ese día, una sola vez (sin replicar por
      // frecuencia). Si el cliente ya estaba agendado ese día, no se duplica.
      if (b.accion === 'proxima-visita') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'Solo el vendedor agenda sus visitas.' });
        const fecha = String(b.fecha || '').slice(0, 10);
        if (!b.cliente_codigo || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return json(400, { error: 'Faltan datos.' });
        if (fecha < hoyAR()) return json(400, { error: 'La fecha ya pasó.' });
        const cod = String(b.cliente_codigo);
        const ya = await (await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&fecha=eq.' + fecha + '&cliente_codigo=eq.' + encodeURIComponent(cod) + '&select=id&limit=1')).json();
        if (Array.isArray(ya) && ya.length) return json(200, { ok: true, ya: true });
        const fila = { vendedor: vend, mes: fecha.slice(0, 7), fecha, cliente_codigo: cod, cliente_nombre: b.cliente_nombre || null, estado: 'pendiente' };
        const r = await sb('agenda_plan', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(fila) });
        if (!r.ok) return json(502, { error: 'No pude agendar: ' + (await r.text()).slice(0, 150) });
        return json(200, { ok: true });
      }

      // Sacar un cliente de todo el mes (solo las visitas pendientes; las ya
      // hechas quedan en el historial).
      if (b.accion === 'quitar') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'No autorizado.' });
        if (!b.cliente_codigo || !b.mes) return json(400, { error: 'Faltan datos.' });
        await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&mes=eq.' + encodeURIComponent(b.mes) + '&cliente_codigo=eq.' + encodeURIComponent(b.cliente_codigo) + '&estado=eq.pendiente', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        return json(200, { ok: true });
      }

      // Copiar la agenda del mes anterior al mes que está viendo (ver fechasCopiadas).
      // No toca a los clientes que ya ubicó en el mes nuevo, saltea los días que
      // ya pasaron y los clientes que ya no son de su cartera.
      // Con previa:true solo cuenta, para que el vendedor confirme antes.
      if (b.accion === 'copiar-mes') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'Solo el vendedor arma su plan.' });
        const mes = String(b.mes || '');
        if (!/^\d{4}-\d{2}$/.test(mes)) return json(400, { error: 'Falta el mes.' });
        const ant = mesAntes(mes), hoy = hoyAR();
        const ev = encodeURIComponent(vend);
        const [antes, ya, cartCubo, frec] = await Promise.all([
          traerTodo(sb, 'agenda_plan?vendedor=eq.' + ev + '&mes=eq.' + ant + '&select=fecha,cliente_codigo,cliente_nombre&order=fecha.asc'),
          traerTodo(sb, 'agenda_plan?vendedor=eq.' + ev + '&mes=eq.' + mes + '&select=cliente_codigo'),
          traerTodo(cob, 'cuentas_cubo?vendedor=eq.' + ev + '&select=codigo,nombre,actualizado', 5000),
          traerTodo(sb, 'agenda_frecuencia?vendedor=eq.' + ev + '&select=cliente_codigo,frecuencia'),
        ]);
        // Los que CUBO dio de baja o el vendedor quitó de su cartera cuentan como fuera de cartera (04/12/2026).
        const cart = await carteraVisible(cob, vend, cartCubo);
        const nomCart = {}; cart.forEach(c => { nomCart[String(c.codigo)] = c.nombre; });
        const frecDe = {}; frec.forEach(f => { frecDe[String(f.cliente_codigo)] = f.frecuencia; });
        const yaSet = new Set(ya.map(r => String(r.cliente_codigo)));
        const porCli = {};
        antes.forEach(r => { const k = String(r.cliente_codigo); (porCli[k] = porCli[k] || { nombre: r.cliente_nombre, fechas: [] }).fechas.push(String(r.fecha).slice(0, 10)); });
        let yaUbicados = 0, fuera = 0, pasados = 0;
        const filas = [];
        for (const [cod, c] of Object.entries(porCli)) {
          if (yaSet.has(cod)) { yaUbicados++; continue; }
          if (cart.length && !(cod in nomCart)) { fuera++; continue; }
          const fechas = fechasCopiadas(c.fechas, mes, frecDe[cod] === 'semanal').filter(f => f >= hoy);
          if (!fechas.length) { pasados++; continue; }
          fechas.forEach(f => filas.push({ vendedor: vend, mes, fecha: f, cliente_codigo: cod, cliente_nombre: nomCart[cod] || c.nombre || null, estado: 'pendiente' }));
        }
        const resumen = { desde: ant, clientes: new Set(filas.map(f => f.cliente_codigo)).size, visitas: filas.length, total_antes: Object.keys(porCli).length, ya_ubicados: yaUbicados, fuera_cartera: fuera, pasados };
        if (b.previa || !filas.length) return json(200, { ok: true, previa: true, ...resumen });
        const r = await sb('agenda_plan', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(filas) });
        if (!r.ok) return json(502, { error: 'No pude copiar la agenda: ' + (await r.text()).slice(0, 150) });
        return json(200, { ok: true, ...resumen });
      }

      if (b.accion === 'enviar') {
        if (String(perfil.codigo_vendedor) !== vend) return json(403, { error: 'No autorizado.' });
        if (!b.mes) return json(400, { error: 'Falta el mes.' });
        const fila = { vendedor: vend, mes: b.mes, estado: 'enviada', updated_at: new Date().toISOString() };
        await sb('agenda_plan_envio?on_conflict=vendedor,mes', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(fila) });
        // avisar a los supervisores del equipo
        const sups = await supervisoresDe();
        await Promise.all(sups.map(id => notificar(id, { icono: '🗓️', titulo: (perfil.nombre || 'Un vendedor') + ' te envió su agenda mensual', detalle: 'Para revisar y aprobar · ' + b.mes, link: 'supervisor-agendas.html' })));
        return json(200, { ok: true });
      }

      if (b.accion === 'revisar') {
        if (!perfil.es_supervisor) return json(403, { error: 'Solo el supervisor aprueba.' });
        if (!(await puede(vend))) return json(403, { error: 'Ese vendedor no es de tu equipo.' });
        const est = ['aprobada', 'cambios'].includes(b.estado) ? b.estado : null;
        if (!est || !b.mes) return json(400, { error: 'Datos incompletos.' });
        const fila = { vendedor: vend, mes: b.mes, estado: est, nota_supervisor: b.nota || null, revisado_por: perfil.nombre || user.email, updated_at: new Date().toISOString() };
        await sb('agenda_plan_envio?on_conflict=vendedor,mes', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(fila) });
        // avisar al vendedor
        const vid = await idDeVendedor(vend);
        if (est === 'aprobada') await notificar(vid, { icono: '✅', titulo: (perfil.nombre || 'Tu supervisor') + ' aprobó tu agenda', detalle: 'Mes ' + b.mes, link: 'agenda-eficiente.html' });
        else await notificar(vid, { icono: '📝', titulo: (perfil.nombre || 'Tu supervisor') + ' te pidió cambios en la agenda', detalle: b.nota ? b.nota : 'Revisá tu agenda mensual', link: 'agenda-eficiente.html' });
        return json(200, { ok: true });
      }

      // Supervisor: copia una visita del vendedor a SU agenda privada (no avisa al vendedor)
      if (b.accion === 'mi-agenda-add') {
        if (!perfil.es_supervisor) return json(403, { error: 'Solo supervisores.' });
        if (!b.fecha || !b.cliente_nombre) return json(400, { error: 'Faltan datos.' });
        const fila = {
          supervisor_id: user.id, fecha: b.fecha, hora: b.hora || null,
          cliente_codigo: b.cliente_codigo || null, cliente_nombre: b.cliente_nombre || null,
          vendedor: b.vendedor || null, vendedor_nombre: b.vendedor_nombre || null, nota: b.nota || null,
        };
        const r = await sb('agenda_supervisor', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
        if (!r.ok) return json(502, { error: 'No pude agregar: ' + (await r.text()).slice(0, 150) });
        return json(200, { ok: true, item: (await r.json())[0] });
      }
      if (b.accion === 'mi-agenda-del' && b.id) {
        if (!perfil.es_supervisor) return json(403, { error: 'No autorizado.' });
        await sb('agenda_supervisor?id=eq.' + encodeURIComponent(b.id) + '&supervisor_id=eq.' + encodeURIComponent(user.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        return json(200, { ok: true });
      }

      // Vendedor: no pudo visitar (motivo + reasignar a otro día) -> avisa al supervisor
      if (b.accion === 'no-visita') {
        if (!b.id) return json(400, { error: 'Falta id.' });
        const cur = (await (await sb('agenda_plan?id=eq.' + encodeURIComponent(b.id) + '&select=*')).json())[0];
        if (!cur || String(perfil.codigo_vendedor) !== String(cur.vendedor)) return json(403, { error: 'No autorizado.' });
        if (!String(b.motivo || '').trim()) return json(400, { error: 'Poné el motivo.' });
        await sb('agenda_plan?id=eq.' + encodeURIComponent(b.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'no_visitada', motivo: String(b.motivo).trim() }) });
        let reasignTxt = '';
        if (b.reasignar_fecha) {
          const nueva = { vendedor: cur.vendedor, mes: String(b.reasignar_fecha).slice(0, 7), fecha: b.reasignar_fecha, cliente_codigo: cur.cliente_codigo, cliente_nombre: cur.cliente_nombre, estado: 'pendiente' };
          await sb('agenda_plan', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(nueva) });
          reasignTxt = ' · reasignada al ' + b.reasignar_fecha;
        }
        const sups = await supervisoresDe();
        await Promise.all(sups.map(id => notificar(id, { icono: '⚠️', titulo: (perfil.nombre || 'Un vendedor') + ' no pudo visitar a ' + (cur.cliente_nombre || 'un cliente'), detalle: String(b.motivo).trim() + reasignTxt, link: 'supervisor-agendas.html' })));
        return json(200, { ok: true });
      }

      if (b.accion === 'marcar' || b.accion === 'desmarcar') {
        if (!b.id) return json(400, { error: 'Falta id.' });
        const cur = (await (await sb('agenda_plan?id=eq.' + encodeURIComponent(b.id) + '&select=vendedor')).json())[0];
        if (!cur || !(await puede(cur.vendedor))) return json(403, { error: 'No autorizado.' });
        const patch = b.accion === 'marcar'
          ? { estado: 'visitado', visitado_at: new Date().toISOString(), duracion_min: b.duracion_min ? Number(b.duracion_min) : null }
          : { estado: 'pendiente', visitado_at: null, duracion_min: null };
        await sb('agenda_plan?id=eq.' + encodeURIComponent(b.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
        return json(200, { ok: true });
      }
      return json(400, { error: 'Acción inválida' });
    }

    // ---------------- GET ----------------
    const vista = qp.vista || 'plan';

    // Supervisor: estado de los planes del equipo
    if (vista === 'equipo') {
      if (!perfil.es_supervisor) return json(403, { error: 'Solo supervisores.' });
      const mes = qp.mes || new Date().toISOString().slice(0, 7);
      const codes = await equipoCodigos();
      if (!codes.length) return json(200, { equipo: [], mes });
      const nombres = {};
      (await (await sb('usuarios?codigo_vendedor=in.(' + qv(codes) + ')&select=codigo_vendedor,nombre')).json() || []).forEach(u => { nombres[String(u.codigo_vendedor)] = u.nombre; });
      const envios = await (await sb('agenda_plan_envio?vendedor=in.(' + qv(codes) + ')&mes=eq.' + mes + '&select=vendedor,estado,nota_supervisor,updated_at')).json();
      const envioDe = {}; (envios || []).forEach(e => { envioDe[String(e.vendedor)] = e; });
      const plan = await (await sb('agenda_plan?vendedor=in.(' + qv(codes) + ')&mes=eq.' + mes + '&select=vendedor,cliente_codigo,fecha,estado')).json();
      const porV = {}; codes.forEach(c => { porV[c] = []; });
      (plan || []).forEach(p => { const a = porV[String(p.vendedor)]; if (a) a.push(p); });
      const [ey, em] = mes.split('-').map(Number);
      const hastaMes = (em === 12 ? (ey + 1) + '-01' : ey + '-' + String(em + 1).padStart(2, '0')) + '-01T00:00:00';
      const agg = {};
      for (const c of codes) {
        const entries = porV[c];
        const mman = entries.length ? await visitasManual(c, mes + '-01T00:00:00', hastaMes) : {};
        let vis = 0, nov = 0;
        entries.forEach(p => { if (visitaDia(mman, p.cliente_codigo, p.fecha)) vis++; else if (p.estado === 'no_visitada') nov++; });
        agg[c] = { visitas: entries.length, visitadas: vis, no_visitadas: nov };
      }
      const equipo = codes.map(c => ({ codigo: c, nombre: nombres[c] || c, estado: (envioDe[c] && envioDe[c].estado) || 'borrador', nota: envioDe[c] && envioDe[c].nota_supervisor, visitas: agg[c].visitas, visitadas: agg[c].visitadas, no_visitadas: agg[c].no_visitadas }));
      return json(200, { equipo, mes });
    }

    // Agenda privada del supervisor
    if (vista === 'mi-agenda') {
      if (!perfil.es_supervisor) return json(403, { error: 'Solo supervisores.' });
      let path = 'agenda_supervisor?supervisor_id=eq.' + encodeURIComponent(user.id) + '&select=*&order=fecha.asc,hora.asc&limit=1000';
      if (qp.desde) path += '&fecha=gte.' + qp.desde;
      if (qp.hasta) path += '&fecha=lte.' + qp.hasta;
      const rows = await (await sb(path)).json();
      return json(200, { items: Array.isArray(rows) ? rows : [] });
    }

    // Clientes del vendedor + su frecuencia. Solo los que ve en su lista de Clientes
    // (04/12/2026): sin los que CUBO dio de baja ni los que quitó de su cartera.
    if (vista === 'clientes') {
      const vend = await vendObjetivo();
      if (!(await puede(vend))) return json(403, { error: 'No autorizado.' });
      const cli = await carteraVisible(cob, vend, await traerTodo(cob, 'cuentas_cubo?vendedor=eq.' + encodeURIComponent(vend) + '&select=codigo,nombre,actualizado&order=nombre.asc', 5000));
      const frec = await (await sb('agenda_frecuencia?vendedor=eq.' + encodeURIComponent(vend) + '&select=cliente_codigo,frecuencia')).json();
      const fmap = {}; (frec || []).forEach(f => { fmap[String(f.cliente_codigo)] = f.frecuencia; });
      const clientes = (Array.isArray(cli) ? cli : []).map(c => ({ codigo: String(c.codigo), nombre: c.nombre, frecuencia: fmap[String(c.codigo)] || null }));
      return json(200, { vendedor: vend, clientes });
    }

    // Agenda del día (con cruce al manual)
    if (vista === 'dia') {
      const vend = await vendObjetivo();
      if (!(await puede(vend))) return json(403, { error: 'No autorizado.' });
      const fecha = qp.fecha || new Date().toISOString().slice(0, 10);
      const rows = await (await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&fecha=eq.' + encodeURIComponent(fecha) + '&select=*&order=cliente_nombre.asc')).json();
      const mman = await visitasManual(vend, fecha + 'T00:00:00', fecha + 'T23:59:59');
      const visitas = (Array.isArray(rows) ? rows : []).map(p => {
        const mv = visitaDia(mman, p.cliente_codigo, fecha);
        if (mv) return { ...p, estado: 'visitado', duracion_min: mv.duracion, desde_manual: true };
        return p;
      });
      return json(200, { vendedor: vend, fecha, visitas });
    }

    // Plan mensual (default)
    const vend = await vendObjetivo();
    if (!(await puede(vend))) return json(403, { error: 'No autorizado.' });
    const mes = qp.mes || new Date().toISOString().slice(0, 7);
    const rows = await (await sb('agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&mes=eq.' + mes + '&select=*&order=fecha.asc')).json();
    const envio = (await (await sb('agenda_plan_envio?vendedor=eq.' + encodeURIComponent(vend) + '&mes=eq.' + mes + '&select=estado,nota_supervisor,revisado_por,updated_at')).json())[0] || { estado: 'borrador' };
    const frec = await (await sb('agenda_frecuencia?vendedor=eq.' + encodeURIComponent(vend) + '&select=cliente_codigo,frecuencia')).json();
    const [py, pm] = mes.split('-').map(Number);
    const hastaMes = (pm === 12 ? (py + 1) + '-01' : py + '-' + String(pm + 1).padStart(2, '0')) + '-01T00:00:00';
    const mman = await visitasManual(vend, mes + '-01T00:00:00', hastaMes);
    const plan = (Array.isArray(rows) ? rows : []).map(p => {
      const mv = visitaDia(mman, p.cliente_codigo, p.fecha);
      return mv ? { ...p, estado: 'visitado', duracion_min: mv.duracion } : p;
    });
    // Clientes del mes anterior que todavía no están en este y tienen algún día por
    // delante: si hay, se ofrece el botón "Copiar agenda del mes pasado".
    const enEste = new Set(plan.map(p => String(p.cliente_codigo)));
    const antRows = await traerTodo(sb, 'agenda_plan?vendedor=eq.' + encodeURIComponent(vend) + '&mes=eq.' + mesAntes(mes) + '&select=cliente_codigo,fecha');
    const fAnt = {}; antRows.forEach(p => { const c = String(p.cliente_codigo); if (!enEste.has(c)) (fAnt[c] = fAnt[c] || []).push(p.fecha); });
    const semanal = new Set((Array.isArray(frec) ? frec : []).filter(f => f.frecuencia === 'semanal').map(f => String(f.cliente_codigo))), hoy = hoyAR();
    const porCopiar = Object.entries(fAnt).filter(([c, fs]) => fechasCopiadas(fs, mes, semanal.has(c)).some(f => f >= hoy)).length;
    return json(200, { vendedor: vend, mes, plan, envio, frecuencias: (frec || []).length, por_copiar: porCopiar, es_propia: String(perfil.codigo_vendedor) === String(vend), puede_editar: String(perfil.codigo_vendedor) === String(vend) });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('agenda-eficiente', module.exports.handler);
