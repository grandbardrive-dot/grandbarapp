// ============================================================
//  GrandBar Hub · Function · buscar (búsqueda global de Dirección)
//   ?q=palabra  → busca en usuarios, clientes (cuentas_cubo),
//   reportes y secciones del panel. Solo rol direccion/admin/duenio.
//   Env: HUB_SERVICE_ROLE, COBRANZAS_SERVICE_ROLE
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const DIR_ROLES = ['direccion', 'admin', 'duenio'];
// Nombre legible del rol en los resultados (17/11/2026): antes salía 'torneo · cód 041'.
const ROL_NOMBRE = { ventas: 'Ventas', torneo: 'Trade Marketing', diseno: 'Diseño', desarrollo: 'Desarrollo', compras: 'Compras',
  marketing: 'Marketing', tesoreria: 'Tesorería', administracion: 'Administración', equipo_admin: 'Administración', deposito: 'Depósito',
  kaf: 'KAF', mayorista: 'Tienda mayorista', reclamos: 'Reclamos', direccion: 'Dirección', admin: 'Dirección', duenio: 'Dirección' };

// Las mismas pantallas del menú de Dirección (assets/dir-nav.js, 28/12/2026). Las maquetas (Compras,
// Administración, Marketing, Depósito, Desarrollo, Clientes, Vendedores, Proveedores) se sacaron el
// 25/09/2026: la lupa no puede llevar a donde el menú no lleva. `mails`: las confidenciales, igual que en el menú.
const SOLO_FER = ['fmalanca@grandbar.com.ar'];
const SECCIONES = [
  { titulo: 'Inicio', link: 'direccion.html', kw: 'inicio home resumen finanzas efectivo cheques pagos' },
  { titulo: 'Ventas y rentabilidad', link: 'dir-ventas.html', kw: 'ventas margen facturacion facturado rubros proveedores productos vendedores' },
  { titulo: 'Comparativo', link: 'dir-comparativo.html', kw: 'comparativo año anterior mes inflacion' },
  { titulo: 'Diagnóstico de ventas', link: 'dir-diagnostico.html', kw: 'diagnostico ccc botellas vendedor' },
  { titulo: 'Reporte diario', link: 'dir-reporte.html', kw: 'reporte diario unidades clientes con compra' },
  { titulo: 'Cobranzas', link: 'dir-cobranzas.html', kw: 'cobranzas cuenta corriente cartera estadisticas' },
  { titulo: 'Cobranzas › Clientes y deuda', link: 'dir-cobranzas.html#clientes', kw: 'clientes deuda vencida mora supervisor' },
  { titulo: 'Cobranzas › Pagos ingresando', link: 'dir-cobranzas.html#pagos', kw: 'pagos ingresando' },
  { titulo: 'Cobranzas › Planillas de rendición', link: 'dir-cobranzas.html#planillas', kw: 'planillas rendicion' },
  { titulo: 'Cobranzas › Comprobantes', link: 'dir-cobranzas.html#comprobantes', kw: 'comprobantes supervision de cobranzas' },
  { titulo: 'Cobranzas › Reclamos', link: 'dir-cobranzas.html#reclamos', kw: 'reclamos' },
  { titulo: 'Cobranzas › Análisis', link: 'dir-cobranzas.html#analisis', kw: 'analisis de cobranzas' },
  { titulo: 'Indicadores financieros', link: 'dir-indicadores.html', kw: 'indicadores financieros plazo cheques proveedores' },
  { titulo: 'Indicadores › Pago efectivo', link: 'dir-indicadores.html#pago-efectivo', kw: 'pago efectivo gestion vendedor costo de la deuda' },
  { titulo: 'Análisis de gastos', link: 'gastos.html', kw: 'gastos', mails: SOLO_FER },
  { titulo: 'Resumen apertura', link: 'dir-apertura.html', kw: 'apertura presupuesto', mails: SOLO_FER },
  { titulo: 'Incentivos', link: 'dir-incentivos.html', kw: 'incentivos' },
  { titulo: 'Presupuestos', link: 'dir-presupuestos.html', kw: 'presupuestos cotizaciones marketing' },
  { titulo: 'Reportes recibidos', link: 'reportes.html', kw: 'reportes entregas archivos' },
  { titulo: 'Procesos', link: 'procesos-direccion.html', kw: 'procesos cumplimiento' },
  { titulo: 'Perfiles del equipo (Sara)', link: 'entrevistador-dir.html', kw: 'perfiles equipo sara' },
  { titulo: 'Calendario CRM', link: 'dir-calendario.html', kw: 'calendario crm acciones' },
  { titulo: 'Agenda', link: 'dir-agenda.html', kw: 'agenda reuniones' },
];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }

exports.handler = async (event) => {
  try {
    const hubService = process.env.HUB_SERVICE_ROLE;
    const cobService = process.env.COBRANZAS_SERVICE_ROLE;
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();
    const hub = (path) => fetch(HUB_URL + '/rest/v1/' + path, { headers: { apikey: hubService || HUB_ANON, Authorization: 'Bearer ' + (hubService || token) } });
    const perfil = (await (await hub('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol')).json())[0] || {};
    if (!DIR_ROLES.includes(String(perfil.rol || '').toLowerCase())) return json(403, { error: 'Solo Dirección.' });

    const q = String((event.queryStringParameters || {}).q || '').trim();
    if (q.length < 2) return json(200, { resultados: [] });
    // Entre comillas: un nombre con coma o paréntesis ("Rucade S.R.L. (Cafe)") rompía la
    // consulta y salía "Sin resultados" (19/10/2026).
    const like = encodeURIComponent('"*' + q.replace(/[\\"]/g, '\\$&') + '*"');
    const res = [];

    // Usuarios
    try {
      const us = await (await hub('usuarios?or=(nombre.ilike.' + like + ',email.ilike.' + like + ')&select=id,nombre,email,rol,codigo_vendedor&limit=8')).json();
      (Array.isArray(us) ? us : []).forEach(u => res.push({
        tipo: 'Usuario', titulo: u.nombre || u.email, sub: (ROL_NOMBRE[String(u.rol || '').toLowerCase()] || u.rol || '') + (u.codigo_vendedor ? ' · cód ' + u.codigo_vendedor : ''),
        link: 'dir-agenda.html', icon: '👤',
      }));
    } catch (e) {}

    // Clientes (cuentas_cubo)
    try {
      if (cobService) {
        const cob = (path) => fetch(COB_URL + '/rest/v1/' + path, { headers: { apikey: cobService, Authorization: 'Bearer ' + cobService } });
        const cs = await (await cob('cuentas_cubo?or=(nombre.ilike.' + like + ',codigo.ilike.' + like + ')&select=codigo,nombre,saldo,vencida&limit=8')).json();
        (Array.isArray(cs) ? cs : []).forEach(c => res.push({
          tipo: 'Cliente', titulo: c.nombre || ('Cliente ' + c.codigo), sub: 'Cód ' + c.codigo + (Number(c.vencida) > 0 ? ' · vencido' : ''),
          // Abre su ficha (28/12/2026): antes llevaba a Cobranzas y había que buscarlo de nuevo.
          link: 'dir-cobranzas.html#cliente-' + encodeURIComponent(c.codigo), icon: '🏢',
        }));
      }
    } catch (e) {}

    // Reportes
    try {
      const rp = await (await hub('reportes?or=(titulo.ilike.' + like + ',autor_nombre.ilike.' + like + ')&select=id,titulo,autor_nombre,estado&limit=6')).json();
      (Array.isArray(rp) ? rp : []).forEach(r => res.push({
        tipo: 'Reporte', titulo: r.titulo, sub: (r.autor_nombre || '') + ' · ' + (r.estado || ''), link: 'reportes.html', icon: '📄',
      }));
    } catch (e) {}

    // Secciones del panel
    const plano = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const ql = plano(q), mail = String(user.email || '').toLowerCase();
    SECCIONES.filter(s => (!s.mails || s.mails.includes(mail)) && (plano(s.titulo).includes(ql) || plano(s.kw).includes(ql))).forEach(s => res.push({ tipo: 'Sección', titulo: s.titulo, sub: 'Ir a la sección', link: s.link, icon: '📁' }));

    return json(200, { resultados: res.slice(0, 30) });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('buscar', module.exports.handler);
