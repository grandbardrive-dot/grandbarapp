// ============================================================
//  GrandBar Hub · Function · notas-credito
//  Reporte de notas de crédito para Luciana (Compras). Por cada NC: cliente,
//  vendedor, fecha, número, factura relacionada, total y el DETALLE de ítems
//  (qué producto, cuántas unidades y el importe), que es lo que no se ve al
//  solo descontarse de la factura. Distingue "faltante/devolución de producto"
//  de "anulación de factura".
//
//  Fuente: proyecto Cobranzas (qpaoyfubyaloyhepatlm) tabla notas_credito +
//  cuentas_cubo (código→nombre, vendedor). Nombres de vendedores del HUB.
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const ROLES_OK = ['compras', 'tesoreria', 'administracion', 'admin', 'desarrollo', 'diseno', 'direccion', 'duenio', 'marketing'];
const ROLES_DUENIO = ['direccion', 'admin', 'duenio'];

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

async function todo(fn, path) {
  const out = []; const PAG = 1000;
  for (let off = 0; off < 400000; off += PAG) {
    const r = await fn(path + (path.includes('?') ? '&' : '?') + 'limit=' + PAG + '&offset=' + off);
    if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 180));
    const lote = await r.json();
    out.push(...lote);
    if (!Array.isArray(lote) || lote.length < PAG) break;
  }
  return out;
}

exports.handler = async (event) => {
  try {
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE en Netlify.' });

    const qp = event.queryStringParameters || {};
    const padV = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? d.padStart(3, '0') : null; };

    // ── Modos ───────────────────────────────────────────────────────────────
    //  · vendedor=XXX  → solo los clientes de ese vendedor, SOLO el mes en curso.
    //                    (abierto por código, como el resto del manual; es su propia cartera)
    //  · equipo=1      → supervisor: los clientes de los vendedores de SU equipo (historial completo).
    //  · (sin nada)    → Luciana / comercial / dirección: todas (historial completo).
    const modoVend = qp.vendedor ? padV(qp.vendedor) : null;
    const modoEquipo = String(qp.equipo || '') === '1';

    // Un solo filtro de alcance (set de códigos de vendedor) y si va acotado al mes.
    let scope = null;       // Set de vend_cod permitidos (null = todos)
    let soloMes = false;    // true = solo mes en curso

    if (modoVend) {
      // Vista del propio vendedor en su panel: no requiere sesión del Portal.
      scope = new Set([modoVend]);
      soloMes = true;
    } else {
      // Luciana y supervisores: con sesión del Portal.
      const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return json(401, { error: 'Sin sesión.' });
      const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
      if (!uRes.ok) return json(401, { error: 'Se venció la sesión. Volvé a entrar al Portal.' });
      const user = await uRes.json();
      const hub = (p) => fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
      const perfil = ((await (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,nombre,es_supervisor,region,canal,codigo_vendedor')).json()) || [])[0] || {};
      const rol = String(perfil.rol || '').toLowerCase();

      if (modoEquipo) {
        // Supervisor → su equipo. Dirección/dueño ve todo.
        if (!ROLES_DUENIO.includes(rol)) {
          if (!perfil.es_supervisor) return json(403, { error: 'Este reporte es para supervisores y Dirección.' });
          const reg = String(perfil.region || '').toLowerCase(), can = String(perfil.canal || '').toLowerCase();
          const supCod = reg === 'san_luis' ? 'SUP003' : (can === 'off' ? 'SUP002' : (can === 'on' ? 'SUP001' : null));
          if (!supCod) return json(403, { error: 'Tu usuario es supervisor pero no tiene equipo asignado. Avisale a Desarrollo.' });
          const man = (p) => fetch(MAN_URL + '/rest/v1/' + p, { headers: { apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY() } });
          const sup = ((await (await man('supervisores?codigo=eq.' + encodeURIComponent(supCod) + '&select=id')).json()) || [])[0];
          if (!sup) return json(403, { error: 'No encontré tu equipo. Avisale a Desarrollo.' });
          const sv = (await (await man('supervisor_vendedores?supervisor_id=eq.' + encodeURIComponent(sup.id) + '&select=vendedores(codigo)')).json()) || [];
          scope = new Set((Array.isArray(sv) ? sv : []).map(x => padV(x.vendedores && x.vendedores.codigo)).filter(Boolean));
        }
      } else {
        // Luciana / comercial / dirección: todas.
        if (!ROLES_OK.includes(rol)) return json(403, { error: 'Este reporte es del área comercial y administración.' });
      }
    }

    const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, ...(o.headers || {}) } });
    const hubS = (p) => fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + HUB_ANON } });

    // Mes en curso (para el modo vendedor).
    const hoy = new Date();
    const mesDesde = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-01';

    const manR = (p) => fetch(MAN_URL + '/rest/v1/' + p, { headers: { apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY() } });
    const [ncs, cuentas, vendedores, vendManual] = await Promise.all([
      todo(cob, 'notas_credito?select=numero,codigo,fecha,total,tipo,factura_ref,detalle&order=fecha.desc'),
      todo(cob, 'cuentas_cubo?select=codigo,nombre,vendedor'),
      (await hubS('usuarios?rol=eq.ventas&select=codigo_vendedor,nombre')).json(),
      (await manR('vendedores?select=codigo,nombre')).json(),
    ]);

    const cuDe = {}; (Array.isArray(cuentas) ? cuentas : []).forEach(c => { cuDe[String(c.codigo)] = { nombre: (c.nombre || '').trim(), vend: c.vendedor != null ? String(c.vendedor) : null }; });
    // Nombre del vendedor: la tabla `vendedores` del Manual es la lista completa (todos los códigos);
    // los usuarios del Portal (rol ventas) solo complementan si faltara alguno.
    const vendNom = {};
    (Array.isArray(vendManual) ? vendManual : []).forEach(v => { const c = padV(v.codigo); if (c && v.nombre) vendNom[c] = String(v.nombre).trim(); });
    (Array.isArray(vendedores) ? vendedores : []).forEach(v => { const c = padV(v.codigo_vendedor); if (c && v.nombre && !vendNom[c]) vendNom[c] = String(v.nombre).trim(); });
    const esAnul = d => /anulaci[oó]n/i.test(String(d || ''));

    const filas = (Array.isArray(ncs) ? ncs : []).map(n => {
      const cu = cuDe[String(n.codigo)] || {};
      const vcodRaw = cu.vend, vcod = padV(vcodRaw);
      const det = Array.isArray(n.detalle) ? n.detalle.map(x => ({ c: Number(x.c) || 0, d: String(x.d || ''), t: Math.round((Number(x.t) || 0) * 100) / 100 })) : [];
      const anul = det.length ? det.every(x => esAnul(x.d)) : false;
      const unidades = det.reduce((a, x) => a + (esAnul(x.d) ? 0 : (Number(x.c) || 0)), 0);
      return {
        numero: n.numero, fecha: n.fecha, total: Math.round((Number(n.total) || 0) * 100) / 100,
        factura: n.factura_ref || null,
        codigo: String(n.codigo || ''), cliente: cu.nombre || ('Cliente ' + (n.codigo || '')),
        vend_cod: vcod, vend_nom: (vcod && vendNom[vcod]) ? vendNom[vcod] : (vcodRaw ? ('Vend ' + vcodRaw) : '—'),
        tipo: anul ? 'anulacion' : 'faltante', unidades, detalle: det,
      };
    }).filter(f => {
      if (scope && !(f.vend_cod && scope.has(f.vend_cod))) return false;
      if (soloMes && String(f.fecha || '') < mesDesde) return false;
      return true;
    });

    return json(200, { ok: true, generado: new Date().toISOString(), modo: modoVend ? 'vendedor' : (modoEquipo ? 'equipo' : 'admin'), total: filas.length, notas: filas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('notas-credito', module.exports.handler); } catch (e) {}
