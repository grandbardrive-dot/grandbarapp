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
// · Pagos: CUBO no da recibos, así que salen de la planilla de cobranzas que rinden los
//   vendedores (desde el 15/10/2026). Detalle por recibo: si un recibo tiene varias filas
//   (efectivo y transferencia, por ejemplo) va en una línea. El importe es lo que pagó
//   (efectivo + cheques + transferencia + e-cheq + retenciones + tarjeta); si la fila no
//   tiene el desglose, el importe de la fila. Las filas sin recibo van cada una por su lado.
// · Ventas: comprobantes_venta (cabeceras de CUBO, con impuestos): facturas menos notas de
//   crédito, sin las anuladas y sin notas de débito (como las ventas del panel).
// El período es de hoy (hora de Argentina) hacia atrás: 30 días contando hoy.
const FORMAS = { efectivo: 'Efectivo', transferencia: 'Transferencia', cheques: 'Cheque', echeq: 'E-cheq', retenciones: 'Retenciones', tarjeta: 'Tarjeta' };
const DIAS = 30;
const num = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const red2 = v => Math.round(v * 100) / 100;
function periodo30(hoy) {
  const h = hoy || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const d = new Date(h + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (DIAS - 1));
  return { desde: d.toISOString().slice(0, 10), hasta: h, dias: DIAS };
}
function pagosDetalle(filas, per) {
  const grupos = new Map();
  (Array.isArray(filas) ? filas : []).forEach((f, i) => {
    const fecha = String(f.fecha_pago || f.fecha_rendicion || '').slice(0, 10); if (!fecha) return;
    if (per && (fecha < per.desde || fecha > per.hasta)) return;
    const desglose = Object.keys(FORMAS).reduce((s, k) => s + num(f[k]), 0);
    const monto = desglose > 0 ? desglose : num(f.importe); if (!(monto > 0)) return;
    const rec = String(f.recibo || '').trim();
    const k = rec ? fecha + '|' + rec : 'fila|' + i;
    const g = grupos.get(k) || { fecha, recibo: rec, importe: 0, formas: [], facturas: [] };
    g.importe += monto;
    Object.keys(FORMAS).forEach(c => { if (num(f[c]) > 0 && !g.formas.includes(FORMAS[c])) g.formas.push(FORMAS[c]); });
    String(f.factura || '').split(/[;,]/).map(x => x.trim()).filter(Boolean).forEach(x => { if (!g.facturas.includes(x)) g.facturas.push(x); });
    grupos.set(k, g);
  });
  return [...grupos.values()].map(g => ({ ...g, importe: red2(g.importe) }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.recibo).localeCompare(String(a.recibo), 'es', { numeric: true }));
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
  const [cuenta, facturas, ficha, cobros, planilla, comps] = await Promise.all([
    leer('cuentas_cubo?select=*&codigo=eq.' + cod),
    leer('facturas?select=*&codigo=eq.' + cod + '&order=vencimiento.asc&limit=300'),
    leer('clientes?select=*&codigo_cubo=eq.' + cod).catch(() => []),
    leer('cobros_efectivo?select=*&codigo=eq.' + cod + '&order=created_at.desc&limit=20').catch(() => []),
    leer('planilla_cobranzas?select=fecha_pago,fecha_rendicion,recibo,factura,importe,efectivo,cheques,retenciones,transferencia,echeq,tarjeta'
       + '&codigo=in.(' + codsPlanilla + ')&or=(fecha_pago.gte.' + per.desde + ',and(fecha_pago.is.null,fecha_rendicion.gte.' + per.desde + '))'
       + '&order=fecha_pago.desc.nullslast,created_at.desc&limit=500').catch(() => []),
    leer('comprobantes_venta?select=tipo,fecha,total,anulado&codigo=in.(' + codsPlanilla + ')&fecha=gte.' + per.desde + '&fecha=lte.' + per.hasta + '&limit=2000').catch(() => null),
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
    periodo: per, pagos: pagosDetalle(planilla, per), ventas: comps ? ventasPeriodo(comps) : null };
}

module.exports = { fichaCliente, nombresVendedores, pagosDetalle, ventasPeriodo, periodo30 };
