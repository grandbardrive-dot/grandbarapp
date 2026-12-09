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
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const ROLES_OK = ['compras', 'tesoreria', 'administracion', 'admin', 'desarrollo', 'diseno', 'direccion', 'duenio', 'marketing'];
const ROLES_DUENIO = ['direccion', 'admin', 'duenio'];
// La lista se arma en _notas-credito-datos.js (la misma que usa el link de solo vista, vista-fija).
const { armarNotasCredito } = require('./_notas-credito-datos');

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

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

    const filas = await armarNotasCredito({ service, scope, soloMes });

    return json(200, { ok: true, generado: new Date().toISOString(), modo: modoVend ? 'vendedor' : (modoEquipo ? 'equipo' : 'admin'), total: filas.length, notas: filas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('notas-credito', module.exports.handler); } catch (e) {}
