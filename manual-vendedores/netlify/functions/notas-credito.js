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
const ROLES_OK = ['compras', 'tesoreria', 'administracion', 'admin', 'desarrollo', 'diseno', 'direccion', 'duenio', 'marketing'];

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

    // Quién pregunta.
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return json(401, { error: 'Sin sesión.' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión. Volvé a entrar al Portal.' });
    const user = await uRes.json();
    const hub = (p) => fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,nombre')).json()) || [])[0] || {};
    const rol = String(perfil.rol || '').toLowerCase();
    if (!ROLES_OK.includes(rol)) return json(403, { error: 'Este reporte es del área comercial y administración.' });

    const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, ...(o.headers || {}) } });
    const hubS = (p) => fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + HUB_ANON } });

    const [ncs, cuentas, vendedores] = await Promise.all([
      todo(cob, 'notas_credito?select=numero,codigo,fecha,total,tipo,factura_ref,detalle&order=fecha.desc'),
      todo(cob, 'cuentas_cubo?select=codigo,nombre,vendedor'),
      (await hubS('usuarios?rol=eq.ventas&select=codigo_vendedor,nombre')).json(),
    ]);

    const cuDe = {}; (Array.isArray(cuentas) ? cuentas : []).forEach(c => { cuDe[String(c.codigo)] = { nombre: (c.nombre || '').trim(), vend: c.vendedor != null ? String(c.vendedor) : null }; });
    const vendNom = {}; (Array.isArray(vendedores) ? vendedores : []).forEach(v => { if (v.codigo_vendedor) vendNom[String(v.codigo_vendedor)] = v.nombre; });
    const padV = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? d.padStart(3, '0') : null; };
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
    });

    return json(200, { ok: true, generado: new Date().toISOString(), total: filas.length, notas: filas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('notas-credito', module.exports.handler); } catch (e) {}
