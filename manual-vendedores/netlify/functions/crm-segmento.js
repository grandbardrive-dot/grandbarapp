// ============================================================
//  GrandBar Hub · Function · crm-segmento
//  Arma la lista de destinatarios del envío masivo desde la base de contactos
//  del CRM (crm_contactos, cargada del Excel maestro de WhatsApp). Filtros:
//  rubro(s) (tipo_negocio), vendedor(es) (por nombre), provincia, estado del
//  teléfono, búsqueda. Devuelve la lista + las opciones (con conteo) para la UI.
//  GET ?rubro=Vinoteca,Hotel&vendedor=Carolina Heluani&zona=Mendoza&solo_ok=1&q=texto
//  Env: COBRANZAS_SERVICE_ROLE.
// ============================================================
const { json, soloDig, todo, cob, quienEres } = require('./_crm');

// GrandBar solo opera en Mendoza y San Luis: cualquier otra cosa no genera chip.
const prov = u => {
  const s = String(u || '').toUpperCase();
  if (s.includes('SAN LUIS')) return 'San Luis';
  if (s.includes('MENDOZA')) return 'Mendoza';
  return '';   // fuera de zona: queda en "Todos", sin chip propio
};
const low = s => String(s || '').trim().toLowerCase();

exports.handler = async (event) => {
  try {
    const q = await quienEres(event);
    if (q.error) return q.error;
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta COBRANZAS_SERVICE_ROLE en Netlify.' });

    const p = event.queryStringParameters || {};
    const fRubro = String(p.rubro || '').split(',').map(low).filter(Boolean);
    const fVend = String(p.vendedor || '').split('||').map(low).filter(Boolean);
    const fZona = String(p.zona || '').split(',').map(low).filter(Boolean);
    const soloOk = String(p.solo_ok || '') === '1';
    const busca = low(p.q);

    const cobF = cob(service);
    const contactos = await todo(cobF, 'crm_contactos?select=telefono,nombre,razon_social,codigo_cliente,vendedor,ubicacion,tipo_negocio,estado_telefono');

    const rubrosCnt = {}, vendCnt = {}, zonaCnt = {};
    const vistos = new Set();
    const destinatarios = [];

    for (const c of contactos) {
      const tel = soloDig(c.telefono);
      if (tel.length < 8) continue;
      if (soloOk && low(c.estado_telefono) !== 'ok') continue;
      const rubro = (c.tipo_negocio || 'Otros').trim();
      const vend = (c.vendedor || '—').trim();
      const zona = prov(c.ubicacion);
      // opciones (sobre contactables)
      rubrosCnt[rubro] = (rubrosCnt[rubro] || 0) + 1;
      vendCnt[vend] = (vendCnt[vend] || 0) + 1;
      if (zona) zonaCnt[zona] = (zonaCnt[zona] || 0) + 1;
      // filtros
      if (fRubro.length && !fRubro.includes(low(rubro))) continue;
      if (fVend.length && !fVend.includes(low(vend))) continue;
      if (fZona.length && !fZona.includes(low(zona))) continue;
      if (busca && !((c.nombre + ' ' + c.razon_social + ' ' + c.codigo_cliente).toLowerCase().includes(busca))) continue;
      if (vistos.has(tel)) continue; vistos.add(tel);
      destinatarios.push({ codigo: c.codigo_cliente || '', nombre: (c.nombre || c.razon_social || 'Cliente').trim(), telefono: tel, vendedor: vend, tipo: rubro, zona });
    }

    const rubros = Object.keys(rubrosCnt).sort().map(t => ({ tipo: t, n: rubrosCnt[t] }));
    const vends = Object.keys(vendCnt).sort().map(v => ({ nombre: v, n: vendCnt[v] }));
    const zonas = Object.keys(zonaCnt).sort().map(z => ({ zona: z, n: zonaCnt[z] }));

    return json(200, { ok: true, total: destinatarios.length, destinatarios, rubros, vendedores: vends, zonas });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

try { module.exports.handler = require('./_errores').conErrores('crm-segmento', module.exports.handler); } catch (e) {}
