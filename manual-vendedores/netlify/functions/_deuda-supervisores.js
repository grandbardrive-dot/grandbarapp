// ============================================================
//  Deuda de cada equipo de supervisor (07/12/2026).
//  UNA sola cuenta para los dos lados, así dan los mismos números:
//    · Dirección: Cobranzas › Clientes › Por supervisor (cobranzas-panel, que=por-supervisor),
//      lo que ven Fernando, Sebastián y Agostina.
//    · Cada supervisor: Resumen del equipo › Deuda del equipo (supervisor-equipo).
//  Reglas (las del cuadro de Dirección, sin cambios):
//    · Equipo = vendedores de la misma región + canal del supervisor (o 'ambos'). Si un vendedor
//      entrara en dos equipos, cuenta en el primero.
//    · Las cuentas de gestión (021, 022, 023) van en un bloque aparte, no en un equipo.
//    · Clientes con saldo o vencida, solo cuentas vigentes en CUBO (VIG), sin excluir vendedores
//      (en Cobranzas nadie está excluido) y sin sacar clientes ocultos: la deuda es de Administración.
//    · vencida = facturas vencidas menos el saldo a favor (nunca negativa). De mayor a menor.
//  leerTodo(path) → todas las filas de la base de Cobranzas (paginado).
//  Z = zona de Cobranzas del usuario (null = todo).
// ============================================================
const { regionDe } = require('./_equipo');

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
// Cuentas de gestión, no son vendedores: van aparte.
const GESTION_COB = { '021': 'Gestión judicial', '022': 'Incobrables', '023': 'Gestión administrativa' };

async function armarPorSupervisor({ hubKey, leerTodo, VIG, Z }) {
  const uRes = await fetch(HUB_URL + '/rest/v1/usuarios?rol=eq.ventas&codigo_vendedor=not.is.null&select=nombre,codigo_vendedor,canal,region,es_supervisor',
    { headers: { apikey: hubKey, Authorization: 'Bearer ' + hubKey } });
  if (!uRes.ok) { const e = new Error('No se pudo leer el equipo de cada supervisor.'); e.status = 502; throw e; }
  const vendedores = (await uRes.json()) || [];
  const cod = v => String(v == null ? '' : v).trim();
  const canal = u => String(u.canal || '').toLowerCase();
  const nombreDe = {}; vendedores.forEach(u => { nombreDe[cod(u.codigo_vendedor)] = u.nombre; });

  const tomados = new Set();
  const equipos = vendedores.filter(u => u.es_supervisor).map(s => {
    const reg = regionDe(s), pc = canal(s);
    const codigos = vendedores.filter(u => {
      const c = cod(u.codigo_vendedor);
      if (!c || tomados.has(c) || GESTION_COB[c]) return false;
      if (reg && regionDe(u) !== reg) return false;
      const uc = canal(u);
      return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
    }).map(u => cod(u.codigo_vendedor));
    codigos.forEach(c => tomados.add(c));
    const equipo = reg === 'san_luis' ? 'San Luis' : ((pc && pc !== 'ambos') ? pc.toUpperCase() + ' ' : '') + 'Mendoza';
    return { id: 'sup-' + cod(s.codigo_vendedor), titulo: s.nombre, equipo, codigos };
  });

  const todos = [...new Set([...equipos.flatMap(e => e.codigos), ...Object.keys(GESTION_COB)])];
  const cuentas = todos.length ? (await leerTodo('cuentas_cubo?select=codigo,nombre,saldo,vencida,vendedor'
    + '&vendedor=in.(' + todos.map(c => '"' + c + '"').join(',') + ')'
    + '&or=(saldo.gt.0,vencida.gt.0)&order=codigo' + (VIG ? '&' + VIG : '')))
    .filter(c => !Z || Z.codOk(c.codigo)) : [];

  const num = v => Number(v || 0);
  const bloque = (b, codigos, etiqueta) => {
    const set = new Set(codigos);
    const clientes = cuentas.filter(c => set.has(cod(c.vendedor)))
      .map(c => ({ codigo: c.codigo, nombre: c.nombre, vendedor: etiqueta(cod(c.vendedor)), vendedor_cod: cod(c.vendedor), saldo: num(c.saldo), vencida: Math.max(0, num(c.vencida)) }))
      .sort((a, b2) => (b2.vencida - a.vencida) || (b2.saldo - a.saldo));
    return { ...b, clientes, total: {
      clientes: clientes.length,
      conVencida: clientes.filter(c => c.vencida > 0).length,
      saldo: clientes.reduce((a, c) => a + c.saldo, 0),
      vencida: clientes.reduce((a, c) => a + c.vencida, 0),
    } };
  };
  const bloques = equipos.map(e => bloque({ id: e.id, titulo: e.titulo, equipo: e.equipo }, e.codigos, c => nombreDe[c] || c))
    .sort((a, b) => b.total.vencida - a.total.vencida);
  bloques.push(bloque({ id: 'gestion', titulo: 'Gestión judicial, administrativa e incobrables', equipo: null },
    Object.keys(GESTION_COB), c => GESTION_COB[c]));
  return { bloques };
}

module.exports = { armarPorSupervisor, GESTION_COB };
