// ============================================================
//  GrandBar Hub · Function · procesos-kpis  (16/12/2026)
//   KPIs e historial del Agente de Procesos para el Panel de Dirección.
//   Niveles:
//     GET (sin params)        → áreas con su cumplimiento del mes.
//     ?area=X[&mes=YYYY-MM]   → personas del área con % del mes.
//     ?usuario=ID&mes=YYYY-MM → calendario del mes (por día: hechas/total/vencidas).
//     ?usuario=ID&dia=YYYY-MM-DD → detalle del día: tareas del agente + números
//                                del ERP (facturas, NC, venta $) de ese día.
//   Solo Dirección / Admin (VE). Lee HUB (cumplimiento), Manual (facturas/ventas)
//   y Cobranzas (NC). Env: HUB_SERVICE_ROLE, MANUAL_SERVICE_ROLE, COBRANZAS_SERVICE_ROLE.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = process.env.MANUAL_SERVICE_ROLE || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';

const VE = ['direccion', 'admin', 'duenio', 'desarrollo', 'administracion', 'equipo_admin'];
const ROL_PUESTO = { facturacion: 'facturacion' };   // roles que tienen procesos cargados
const AREAS = [
  { clave: 'administracion', nombre: 'Administración', roles: ['facturacion', 'administracion', 'tesoreria', 'reclamos', 'cobranzas'] },
  { clave: 'ventas', nombre: 'Ventas', roles: ['ventas', 'mayorista'] },
  { clave: 'desarrollo', nombre: 'Desarrollo', roles: ['desarrollo', 'diseno'] },
  { clave: 'direccion', nombre: 'Dirección', roles: ['direccion', 'admin', 'duenio'] },
];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mesValido = m => /^\d{4}-\d{2}$/.test(String(m || ''));
const diaValido = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
// Días hábiles (lun-sáb) del mes hasta hoy inclusive.
function habiles(mes, hoy) {
  const [y, m] = mes.split('-').map(Number); const out = [];
  const fin = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= fin; d++) {
    const iso = `${mes}-${String(d).padStart(2, '0')}`;
    if (iso > hoy) break;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();   // 0=dom
    if (dow >= 1 && dow <= 6) out.push(iso);
  }
  return out;
}

const { traerTodo } = require('./_paginar');
exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida. Volvé a entrar al portal.' });
    const user = await uRes.json();

    const hub = async p => { const r = await fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: srole, Authorization: 'Bearer ' + srole } }); return r.ok ? r.json() : []; };
    const man = async p => { const r = await fetch(MAN_URL + '/rest/v1/' + p, { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY } }); return r.ok ? r.json() : []; };
    const cob = async p => { const k = process.env.COBRANZAS_SERVICE_ROLE; if (!k) return []; const r = await fetch(COB_URL + '/rest/v1/' + p, { headers: { apikey: k, Authorization: 'Bearer ' + k } }); return r.ok ? r.json() : []; };

    const perfil = (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,activo'))[0] || {};
    const rol = String(perfil.rol || '').toLowerCase();
    if (perfil.activo === false || !VE.includes(rol)) return json(403, { error: 'Solo Dirección puede ver los KPIs de procesos.' });

    const qp = event.queryStringParameters || {};
    const hoy = hoyISO();
    const mes = mesValido(qp.mes) ? qp.mes : hoy.slice(0, 7);

    // Catálogo de tareas por puesto (hoy solo facturación) — cacheado para el request.
    const catalogo = {};
    const puestoTareas = async puesto => {
      if (!puesto) return [];
      if (!catalogo[puesto]) catalogo[puesto] = await hub('procesos_tareas?puesto=eq.' + encodeURIComponent(puesto) + '&activa=eq.true&frecuencia=eq.diaria&select=id,clave,nombre,horarios,verificacion,orden&order=orden.asc');
      return catalogo[puesto] || [];
    };

    // KPI de una persona en el mes (si su rol tiene procesos cargados).
    async function kpiPersona(uid, rolP) {
      const puesto = ROL_PUESTO[rolP] || null;
      if (!puesto) return { tienePuesto: false, pct: null, dias_completos: 0, vencidas: 0 };
      const tareas = await puestoTareas(puesto);
      const D = tareas.length, Dp = tareas.filter(t => t.verificacion !== 'auto').length;
      const hab = habiles(mes, hoy);
      const ini = mes + '-01', fin = mes + '-31';
      const cum = await hub('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(uid) + '&puesto=eq.' + encodeURIComponent(puesto) + '&fecha=gte.' + ini + '&fecha=lte.' + fin + '&estado=eq.hecha&select=tarea_id,fecha,verificado_por');
      const al = await hub('procesos_alertas?usuario_id=eq.' + encodeURIComponent(uid) + '&fecha=gte.' + ini + '&fecha=lte.' + fin + '&select=clave');
      const porDia = {}; (Array.isArray(cum) ? cum : []).forEach(c => { (porDia[c.fecha] = porDia[c.fecha] || new Set()).add(c.tarea_id); });
      const autoIds = new Set(tareas.filter(t => t.verificacion === 'auto').map(t => t.id));
      let completos = 0, hechasTot = 0;
      for (const f of hab) {
        const set = porDia[f] || new Set(); hechasTot += set.size;
        const dep = [...set].filter(id => !autoIds.has(id)).length;
        if (Dp > 0 && dep >= Dp) completos++;
      }
      const vencidas = (Array.isArray(al) ? al : []).filter(a => String(a.clave || '').startsWith('venc|')).length;
      const pct = (hab.length && D) ? Math.round(hechasTot / (hab.length * D) * 100) : null;
      return { tienePuesto: true, pct, dias_completos: completos, dias_habiles: hab.length, vencidas };
    }

    // ---------- Detalle de un día ----------
    if (qp.usuario && esUuid(qp.usuario) && diaValido(qp.dia)) {
      const u = (await hub('usuarios?id=eq.' + encodeURIComponent(qp.usuario) + '&select=nombre,rol'))[0] || {};
      const puesto = ROL_PUESTO[String(u.rol || '').toLowerCase()] || null;
      const tareasCat = await puestoTareas(puesto);
      const cum = await hub('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(qp.usuario) + '&fecha=eq.' + qp.dia + '&select=tarea_id,clave,estado,verificado_por,detalle,comprobante_nombre,hecho_at');
      const cmap = {}; (Array.isArray(cum) ? cum : []).forEach(c => { cmap[c.tarea_id] = c; });
      const tareas = tareasCat.map(t => { const c = cmap[t.id] || {}; return { clave: t.clave, nombre: t.nombre, horarios: t.horarios || [], verificacion: t.verificacion, estado: c.estado || 'pendiente', verificado_por: c.verificado_por || null, detalle: c.detalle || null, comprobante_nombre: c.comprobante_nombre || null }; });

      // ERP sincronizado de ese día
      const log = await man('ventas_sync_log?desde=eq.' + qp.dia + '&hasta=eq.' + qp.dia + '&ok=eq.true&select=comprobantes&order=created_at.desc&limit=1');
      const compr = (Array.isArray(log) && log[0]) ? (log[0].comprobantes || 0) : 0;
      const ncList = await cob('notas_credito?fecha=eq.' + qp.dia + '&select=numero,total,factura_ref&order=numero.asc&limit=200');
      const nc = Array.isArray(ncList) ? ncList : [];
      const ncTotal = nc.reduce((a, x) => a + (Number(x.total) || 0), 0);
      // Un día puede pasar de mil renglones y la base corta ahí sin avisar.
      const vc = await traerTodo((p, o) => fetch(MAN_URL + '/rest/v1/' + p, { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, ...((o && o.headers) || {}) } }),
        'ventas_cliente?fecha=eq.' + qp.dia + '&select=importe&order=cliente_codigo,sku,vendedor,importe', 20000, true);
      const ventaTotal = vc.reduce((a, x) => a + (Number(x.importe) || 0), 0);
      const facturas = Math.max(0, compr - nc.length);   // comprobantes útiles = FA + NC

      return json(200, { usuario_id: qp.usuario, nombre: u.nombre, fecha: qp.dia, tareas,
        erp: { comprobantes: compr, facturas, nc: nc.length, nc_total: Math.round(ncTotal), venta_total: Math.round(ventaTotal), nc_lista: nc.slice(0, 60) } });
    }

    // ---------- Calendario del mes de una persona ----------
    if (qp.usuario && esUuid(qp.usuario)) {
      const u = (await hub('usuarios?id=eq.' + encodeURIComponent(qp.usuario) + '&select=nombre,rol'))[0] || {};
      const puesto = ROL_PUESTO[String(u.rol || '').toLowerCase()] || null;
      const tareas = await puestoTareas(puesto);
      const D = tareas.length, Dp = tareas.filter(t => t.verificacion !== 'auto').length;
      const autoIds = new Set(tareas.filter(t => t.verificacion === 'auto').map(t => t.id));
      const ini = mes + '-01', fin = mes + '-31';
      const cum = await hub('procesos_cumplimiento?usuario_id=eq.' + encodeURIComponent(qp.usuario) + '&fecha=gte.' + ini + '&fecha=lte.' + fin + '&estado=eq.hecha&select=tarea_id,fecha');
      const al = await hub('procesos_alertas?usuario_id=eq.' + encodeURIComponent(qp.usuario) + '&fecha=gte.' + ini + '&fecha=lte.' + fin + '&select=clave,fecha');
      const porDia = {}; (Array.isArray(cum) ? cum : []).forEach(c => { (porDia[c.fecha] = porDia[c.fecha] || new Set()).add(c.tarea_id); });
      const vencDia = {}; (Array.isArray(al) ? al : []).forEach(a => { if (String(a.clave || '').startsWith('venc|')) vencDia[a.fecha] = (vencDia[a.fecha] || 0) + 1; });
      const [yy, mm] = mes.split('-').map(Number); const fdm = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      const dias = [];
      for (let d = 1; d <= fdm; d++) {
        const iso = `${mes}-${String(d).padStart(2, '0')}`;
        const dow = new Date(Date.UTC(yy, mm - 1, d)).getUTCDay();
        const set = porDia[iso] || new Set();
        const dep = [...set].filter(id => !autoIds.has(id)).length;
        dias.push({ fecha: iso, dow, habil: dow >= 1 && dow <= 6, futuro: iso > hoy, total: D, hechas: set.size, vencidas: vencDia[iso] || 0, cerrado: Dp > 0 && dep >= Dp });
      }
      return json(200, { usuario_id: qp.usuario, nombre: u.nombre, rol: u.rol, puesto, mes, hoy, total_tareas: D, dias });
    }

    // ---------- Personas de un área ----------
    if (qp.area) {
      const area = AREAS.find(a => a.clave === String(qp.area)) || null;
      if (!area) return json(404, { error: 'Área desconocida.' });
      const gente = await hub('usuarios?rol=in.(' + area.roles.map(encodeURIComponent).join(',') + ')&activo=neq.false&select=id,nombre,rol&order=nombre.asc');
      const out = [];
      for (const g of (Array.isArray(gente) ? gente : [])) out.push(Object.assign({ usuario_id: g.id, nombre: g.nombre || '—', rol: g.rol }, await kpiPersona(g.id, String(g.rol || '').toLowerCase())));
      return json(200, { area: area.clave, nombre: area.nombre, mes, hoy, gente: out });
    }

    // ---------- Áreas (portada) ----------
    const areas = [];
    for (const a of AREAS) {
      const gente = await hub('usuarios?rol=in.(' + a.roles.map(encodeURIComponent).join(',') + ')&activo=neq.false&select=id,rol');
      const lista = Array.isArray(gente) ? gente : [];
      const conP = lista.filter(g => ROL_PUESTO[String(g.rol || '').toLowerCase()]);
      let pct = null;
      if (conP.length) {
        let s = 0, n = 0;
        for (const g of conP) { const k = await kpiPersona(g.id, String(g.rol || '').toLowerCase()); if (k.pct != null) { s += k.pct; n++; } }
        pct = n ? Math.round(s / n) : null;
      }
      areas.push({ clave: a.clave, nombre: a.nombre, personas: lista.length, con_procesos: conP.length, pct });
    }
    return json(200, { mes, hoy, areas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('procesos-kpis', module.exports.handler); } catch (e) {}
