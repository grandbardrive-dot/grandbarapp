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
async function fichaCliente(leer, codigo) {
  const cod = encodeURIComponent(codigo);
  const [cuenta, facturas, ficha, cobros] = await Promise.all([
    leer('cuentas_cubo?select=*&codigo=eq.' + cod),
    leer('facturas?select=*&codigo=eq.' + cod + '&order=vencimiento.asc&limit=300'),
    leer('clientes?select=*&codigo_cubo=eq.' + cod).catch(() => []),
    leer('cobros_efectivo?select=*&codigo=eq.' + cod + '&order=created_at.desc&limit=20').catch(() => []),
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
  return { cuenta: c0, facturas, ficha: cli, comprobantes, reclamos, cobros };
}

module.exports = { fichaCliente, nombresVendedores };
