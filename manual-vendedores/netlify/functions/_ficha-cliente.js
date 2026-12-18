// ============================================================
//  Ficha de la cuenta de un cliente (09/12/2026).
//  UNA sola lectura para los dos lados, así ven lo mismo:
//    · Dirección (Fernando) y administración: Cobranzas › Clientes › Ver (cobranzas-panel, que=cliente).
//    · Cada supervisor: Resumen del equipo › tocar un cliente (supervisor-equipo, ?cliente=CODIGO).
//  Trae la cuenta de CUBO (saldo y vencida), las facturas, la ficha del Portal del Cliente, los
//  avisos de efectivo, y lo que el cliente subió y reclamó.
//  leer(path) → filas de la base de Cobranzas (service role); [] si falla.
// ============================================================
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_ANON = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
// Nombres de vendedores por código (17/12/2026): CUBO guarda "007" o "7"; el nombre está en
// el proyecto del manual, que se lee con la clave pública. Devuelve { códigoTalCual: nombre }.
// Si falla, {} (queda el código). Lo usan la ficha y la lista de clientes de Cobranzas.
const pad3 = v => String(v).trim().replace(/^0+/, '').padStart(3, '0');
async function nombresVendedores(codigos) {
  const raws = [...new Set((codigos || []).map(v => String(v == null ? '' : v).trim()).filter(Boolean))];
  if (!raws.length) return {};
  const buscar = [...new Set(raws.concat(raws.map(pad3)))];
  try {
    const r = await fetch(MAN_URL + '/rest/v1/vendedores?select=codigo,nombre&codigo=in.(' + buscar.map(encodeURIComponent).join(',') + ')',
      { headers: { apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON } });
    const filas = r.ok ? await r.json() : [];
    const porCod = {}; (Array.isArray(filas) ? filas : []).forEach(x => { if (x && x.nombre) porCod[pad3(x.codigo)] = x.nombre; });
    const out = {}; raws.forEach(c => { if (porCod[pad3(c)]) out[c] = porCod[pad3(c)]; });
    return out;
  } catch (e) { return {}; }
}
// Pagos y ventas de los últimos 30 días (17/12/2026, pedido de Fernando Malanca).
// · Pagos (18/12, pedido del usuario): de la MISMA fuente que «Pagos ingresando» (dir-pagos):
//     - CON RECIBO: los recibos de CUBO (recibos_erp, los baja recibos-erp-background cada 15 min;
//       hay desde el 28/10/2026), como el historial del cliente en esa sección. Importe, fecha y
//       facturas que cancela salen del recibo.
//     - EN CAMINO: lo que el vendedor ya rindió en planilla_cobranzas y Tesorería todavía no
//       procesó (procesado no es true). Se saltean las filas cuyo recibo ya está en CUBO (si no,
//       se contaría dos veces) y las repetidas. Importe = el desglose (efectivo + cheques + ...),
//       que coincide con CUBO más seguido que la columna importe (89% contra 80%, 18/12).
//   «Cómo pagó» sale de la planilla (CUBO no lo dice), cuando el número de recibo coincide.
// · Ventas: comprobantes_venta (cabeceras de CUBO, con impuestos): facturas menos notas de
//   crédito, sin las anuladas y sin notas de débito (como las ventas del panel).
// El período es de hoy (hora de Argentina) hacia atrás: 30 días contando hoy.
const FORMAS = { efectivo: 'Efectivo', transferencia: 'Transferencia', cheques: 'Cheque', echeq: 'E-cheq', retenciones: 'Retenciones', tarjeta: 'Tarjeta' };
const DIAS = 30;
const num = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const red2 = v => Math.round(v * 100) / 100;
const sinCeros = v => String(v == null ? '' : v).trim().replace(/^0+/, '');
function periodo30(hoy) {
  const h = hoy || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const d = new Date(h + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (DIAS - 1));
  return { desde: d.toISOString().slice(0, 10), hasta: h, dias: DIAS };
}
// Números de recibo de una fila de la planilla: los que se escribieron ("13197 + 13198",
// "RBO 12917") y los que completó recibos-erp-background en recibo_erp.
function numerosDeRecibo(f) {
  const out = new Set((String(f.recibo || '').match(/\d+/g) || []).map(sinCeros).filter(Boolean));
  (Array.isArray(f.recibo_erp) ? f.recibo_erp : []).forEach(r => { if (r && r.n != null) out.add(sinCeros(r.n)); if (r && r.numero) out.add(sinCeros(r.numero)); });
  return out;
}
function pagosCubo(recibos, planilla, per) {
  const formasPor = new Map();
  (Array.isArray(planilla) ? planilla : []).forEach(f => {
    const fs = Object.keys(FORMAS).filter(k => num(f[k]) > 0).map(k => FORMAS[k]); if (!fs.length) return;
    numerosDeRecibo(f).forEach(k => { const s = formasPor.get(k) || []; fs.forEach(x => { if (!s.includes(x)) s.push(x); }); formasPor.set(k, s); });
  });
  const vistos = new Set();
  return (Array.isArray(recibos) ? recibos : []).filter(r => {
    const fecha = String(r.fecha || '').slice(0, 10);
    if (r.anulado || !fecha || (per && (fecha < per.desde || fecha > per.hasta))) return false;
    const k = [r.serie, r.empresa, r.sucursal, r.numero].join('|'); if (vistos.has(k)) return false; vistos.add(k); return true;
  }).map(r => {
    const n = sinCeros(r.n), nu = sinCeros(r.numero);
    return { estado: 'confirmado', fecha: String(r.fecha).slice(0, 10), recibo: n || nu, importe: red2(num(r.total)),
      facturas: (Array.isArray(r.facturas) ? r.facturas : []).filter(Boolean), formas: formasPor.get(n) || formasPor.get(nu) || [] };
  }).sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.recibo).localeCompare(String(a.recibo), 'es', { numeric: true }));
}
// Cobros rendidos por el vendedor que todavía no tienen recibo en CUBO («en camino»).
function enCamino(planilla, recibos, per) {
  const enCubo = new Set();
  (Array.isArray(recibos) ? recibos : []).forEach(r => { if (r.n != null) enCubo.add(sinCeros(r.n)); if (r.numero) enCubo.add(sinCeros(r.numero)); });
  const vistos = new Set();
  return (Array.isArray(planilla) ? planilla : []).filter(f => {
    if (f.procesado === true) return false;
    if (Array.isArray(f.recibo_erp) && f.recibo_erp.length) return false;
    if ([...numerosDeRecibo(f)].some(k => enCubo.has(k))) return false;
    const fecha = String(f.fecha_pago || f.fecha_rendicion || '').slice(0, 10), cargada = String(f.created_at || '').slice(0, 10);
    return !per || (fecha >= per.desde && fecha <= per.hasta) || cargada >= per.desde;
  }).map(f => {
    const desglose = Object.keys(FORMAS).reduce((s, k) => s + num(f[k]), 0);
    return { estado: 'en_camino', fecha: String(f.fecha_pago || f.fecha_rendicion || f.created_at || '').slice(0, 10),
      recibo: String(f.recibo || '').trim(), importe: red2(desglose > 0 ? desglose : num(f.importe)),
      formas: Object.keys(FORMAS).filter(k => num(f[k]) > 0).map(k => FORMAS[k]),
      facturas: String(f.factura || '').split(/[;,]/).map(x => x.trim()).filter(Boolean) };
  }).filter(x => {
    if (!(x.importe > 0)) return false;
    if (!x.recibo) return true;
    const k = [x.fecha, x.recibo, x.importe, x.formas.join('+')].join('|'); if (vistos.has(k)) return false; vistos.add(k); return true;
  });
}
function ventasPeriodo(comps) {
  let facturado = 0, notas = 0, nf = 0, nn = 0;
  (Array.isArray(comps) ? comps : []).forEach(c => {
    if (c.anulado) return;
    const t = String(c.tipo || '').toUpperCase(), v = Math.abs(num(c.total));
    if (/^FA/.test(t)) { facturado += v; nf++; } else if (/^NC/.test(t)) { notas += v; nn++; }
  });
  return { facturado: red2(facturado), notas_credito: red2(notas), total: red2(facturado - notas), facturas: nf, notas: nn };
}
async function fichaCliente(leer, codigo) {
  const cod = encodeURIComponent(codigo);
  const sc = String(codigo).trim(), st = sc.replace(/^0+/, '') || '0';
  const codsPlanilla = [...new Set([sc, st, st.padStart(5, '0')])].map(encodeURIComponent).join(',');
  const per = periodo30();
  // La planilla solo pone «cómo pagó»: el cliente paga unos días antes de que salga el recibo.
  const dp = new Date(per.desde + 'T12:00:00Z'); dp.setUTCDate(dp.getUTCDate() - 45); const desdePlanilla = dp.toISOString().slice(0, 10);
  const [cuenta, facturas, ficha, cobros, planilla, comps, recibos] = await Promise.all([
    leer('cuentas_cubo?select=*&codigo=eq.' + cod),
    leer('facturas?select=*&codigo=eq.' + cod + '&order=vencimiento.asc&limit=300'),
    leer('clientes?select=*&codigo_cubo=eq.' + cod).catch(() => []),
    leer('cobros_efectivo?select=*&codigo=eq.' + cod + '&order=created_at.desc&limit=20').catch(() => []),
    leer('planilla_cobranzas?select=recibo,recibo_erp,procesado,fecha_pago,fecha_rendicion,created_at,importe,factura,efectivo,cheques,retenciones,transferencia,echeq,tarjeta'
       + '&codigo=in.(' + codsPlanilla + ')&or=(fecha_pago.gte.' + desdePlanilla + ',and(fecha_pago.is.null,fecha_rendicion.gte.' + desdePlanilla + '),procesado.not.is.true)'
       + '&order=created_at.desc&limit=500').catch(() => []),
    leer('comprobantes_venta?select=tipo,fecha,total,anulado&codigo=in.(' + codsPlanilla + ')&fecha=gte.' + per.desde + '&fecha=lte.' + per.hasta + '&limit=2000').catch(() => null),
    leer('recibos_erp?select=serie,empresa,sucursal,numero,n,fecha,total,facturas,anulado&cliente=in.(' + codsPlanilla + ')'
       + '&anulado=is.false&fecha=gte.' + desdePlanilla + '&fecha=lte.' + per.hasta + '&order=fecha.desc,n.desc&limit=800').catch(() => []),
  ]);
  const cli = (ficha && ficha[0]) || null;

  // Lo que subió y lo que reclamó este cliente cuelga de su ficha del portal,
  // no del código del cubo: sin ficha no hay nada que traer.
  let comprobantes = [], reclamos = [];
  if (cli && cli.id) {
    const id = encodeURIComponent(cli.id);
    [comprobantes, reclamos] = await Promise.all([
      leer('comprobantes?select=id,concepto,archivo_url,archivos,monto,fecha_pago,estado,tipo,factura,created_at,procesado_por,revisado_por'
         + '&cliente_id=eq.' + id + '&order=created_at.desc&limit=20'),
      leer('reclamos?select=id,asunto,factura,estado,updated_at&cliente_id=eq.' + id + '&order=updated_at.desc&limit=20'),
    ]);
  }
  // Nombre del vendedor de la cuenta (17/12/2026).
  const c0 = cuenta[0] || null;
  if (c0 && c0.vendedor) { const nv = await nombresVendedores([c0.vendedor]); if (nv[String(c0.vendedor).trim()]) c0.vendedor_nombre = nv[String(c0.vendedor).trim()]; }
  return { cuenta: c0, facturas, ficha: cli, comprobantes, reclamos, cobros,
    periodo: per, pagos: [...pagosCubo(recibos, planilla, per), ...enCamino(planilla, recibos, per)].sort((a, b) => b.fecha.localeCompare(a.fecha)), ventas: comps ? ventasPeriodo(comps) : null };
}

module.exports = { fichaCliente, nombresVendedores, pagosCubo, enCamino, ventasPeriodo, periodo30 };
