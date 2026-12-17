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
  // Nombre del vendedor de la cuenta (17/12/2026): CUBO guarda el código ("007" o "7");
  // el nombre está en el proyecto del manual, que se lee con la clave pública.
  const c0 = cuenta[0] || null;
  if (c0 && c0.vendedor) {
    const raw = String(c0.vendedor).trim(), pad = raw.replace(/^0+/, '').padStart(3, '0');
    try {
      const r = await fetch(MAN_URL + '/rest/v1/vendedores?select=codigo,nombre&codigo=in.(' + [...new Set([raw, pad])].map(encodeURIComponent).join(',') + ')&limit=2',
        { headers: { apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON } });
      const v = r.ok ? (await r.json()).find(x => x && x.nombre) : null;
      if (v) c0.vendedor_nombre = v.nombre;
    } catch (e) { /* sin nombre: queda el código */ }
  }
  return { cuenta: c0, facturas, ficha: cli, comprobantes, reclamos, cobros };
}

module.exports = { fichaCliente };
