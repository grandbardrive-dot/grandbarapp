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
// Últimos pagos del cliente (17/12/2026): CUBO no da recibos, así que salen de la planilla de
// cobranzas que rinden los vendedores (desde el 15/10/2026). Un pago = un día: si pagó varias
// veces el mismo día se suma. El importe es lo que pagó (efectivo + cheques + transferencia +
// e-cheq + retenciones + tarjeta); si la fila no tiene el desglose, el importe de la fila.
const FORMAS = { efectivo: 'Efectivo', transferencia: 'Transferencia', cheques: 'Cheque', echeq: 'E-cheq', retenciones: 'Retenciones', tarjeta: 'Tarjeta' };
function ultimosPagos(filas, cuantos) {
  const n = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const dias = {};
  (Array.isArray(filas) ? filas : []).forEach(f => {
    const fecha = String(f.fecha_pago || f.fecha_rendicion || '').slice(0, 10); if (!fecha) return;
    const desglose = Object.keys(FORMAS).reduce((s, k) => s + n(f[k]), 0);
    const monto = desglose > 0 ? desglose : n(f.importe); if (!(monto > 0)) return;
    const d = dias[fecha] = dias[fecha] || { fecha, importe: 0, recibos: [], formas: [] };
    d.importe += monto;
    const rec = String(f.recibo || '').trim(); if (rec && !d.recibos.includes(rec)) d.recibos.push(rec);
    Object.keys(FORMAS).forEach(k => { if (n(f[k]) > 0 && !d.formas.includes(FORMAS[k])) d.formas.push(FORMAS[k]); });
  });
  return Object.values(dias).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, cuantos || 3)
    .map(d => ({ ...d, importe: Math.round(d.importe * 100) / 100 }));
}
async function fichaCliente(leer, codigo) {
  const cod = encodeURIComponent(codigo);
  const sc = String(codigo).trim(), st = sc.replace(/^0+/, '') || '0';
  const codsPlanilla = [...new Set([sc, st, st.padStart(5, '0')])].map(encodeURIComponent).join(',');
  const [cuenta, facturas, ficha, cobros, planilla] = await Promise.all([
    leer('cuentas_cubo?select=*&codigo=eq.' + cod),
    leer('facturas?select=*&codigo=eq.' + cod + '&order=vencimiento.asc&limit=300'),
    leer('clientes?select=*&codigo_cubo=eq.' + cod).catch(() => []),
    leer('cobros_efectivo?select=*&codigo=eq.' + cod + '&order=created_at.desc&limit=20').catch(() => []),
    leer('planilla_cobranzas?select=fecha_pago,fecha_rendicion,recibo,importe,efectivo,cheques,retenciones,transferencia,echeq,tarjeta'
       + '&codigo=in.(' + codsPlanilla + ')&order=fecha_pago.desc.nullslast,created_at.desc&limit=80').catch(() => []),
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
  return { cuenta: c0, facturas, ficha: cli, comprobantes, reclamos, cobros, pagos: ultimosPagos(planilla, 3) };
}

module.exports = { fichaCliente, nombresVendedores, ultimosPagos };
