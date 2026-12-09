// ============================================================
//  Notas de crédito: arma la lista (09/12/2026).
//  UNA sola lectura para los dos lados, así muestran lo mismo:
//    · notas-credito: la pantalla de Luciana, la del supervisor y la del vendedor.
//    · vista-fija: el link de solo vista con los datos congelados.
//  Por cada NC: cliente, vendedor, fecha, número, factura relacionada, total y el
//  detalle de ítems; distingue faltante/devolución de anulación de factura.
//
//  Fuente: base de Cobranzas (notas_credito + cuentas_cubo, con COBRANZAS_SERVICE_ROLE);
//  nombres de vendedores de la tabla vendedores del Manual y, si falta alguno, del Hub.
//  scope: Set de códigos de vendedor permitidos (null = todos). soloMes: solo el mes en curso.
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = () => process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const padV = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? d.padStart(3, '0') : null; };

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

async function armarNotasCredito({ service, scope = null, soloMes = false }) {
  const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: service, Authorization: 'Bearer ' + service, ...(o.headers || {}) } });
  const hubS = (p) => fetch(HUB_URL + '/rest/v1/' + p, { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + HUB_ANON } });
  const manR = (p) => fetch(MAN_URL + '/rest/v1/' + p, { headers: { apikey: MAN_KEY(), Authorization: 'Bearer ' + MAN_KEY() } });

  // Mes en curso (para el modo vendedor).
  const hoy = new Date();
  const mesDesde = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-01';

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

  return (Array.isArray(ncs) ? ncs : []).map(n => {
    const cu = cuDe[String(n.codigo)] || {};
    const vcodRaw = cu.vend, vcod = padV(vcodRaw);
    // t = neto de la línea (sin impuestos). Bonificación (b, o una línea en negativo): $0, como en CUBO.
    const det = Array.isArray(n.detalle) ? n.detalle.map(x => {
      const t = Math.round((Number(x.t) || 0) * 100) / 100, bon = !!x.b || t < 0;
      return bon ? { c: Number(x.c) || 0, d: String(x.d || ''), t: 0, b: 1 } : { c: Number(x.c) || 0, d: String(x.d || ''), t };
    }) : [];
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
}

module.exports = { armarNotasCredito, padV };
