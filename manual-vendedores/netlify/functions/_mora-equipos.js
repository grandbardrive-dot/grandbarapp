// "Mora por equipo" del panel de Dirección (07/12/2026).
// Son las mismas cuentas que el tablero de Cuentas Corrientes de Luciana (build_ctasctes_mendoza.py
// y su pantalla "Equipos", la que usa Agostina), pero con los datos de CUBO al día en vez del Excel.
// Equipos, nombres, MIN, semáforo y días de exposición: los de Luciana, tal cual. Si ella cambia una
// regla en su tablero, hay que cambiarla acá también.
// No están las gestiones de Agostina (bloqueos y compromisos de pago): viven en su tablero. Por eso
// Rojo y Amarillo pueden diferir en algún cliente gestionado; Saldo, Vencido, +60 y Cheque no.

const MIN = 1000; // debajo de esto no cuenta como vencido (residuos del ERP)

const EQUIPOS = {
  '005': { v: 'Juan Pablo Mollar', e: 'Equipo Mollar', s: 'Juan Pablo Mollar', rol: 'supervisor' },
  '029': { v: 'Nicolás García', e: 'Equipo Mollar', s: 'Juan Pablo Mollar' },
  '039': { v: 'Carolina Heluani', e: 'Equipo Mollar', s: 'Juan Pablo Mollar' },
  '007': { v: 'Ángela Laurito', e: 'Equipo Mollar', s: 'Juan Pablo Mollar' },
  '025': { v: 'Pablo Cofano', e: 'Equipo Mollar', s: 'Juan Pablo Mollar' },
  '011': { v: 'Diego Sebastianelli', e: 'Equipo Sebastianelli', s: 'Diego Sebastianelli', rol: 'supervisor' },
  '024': { v: 'Juan Pablo Franso', e: 'Equipo Sebastianelli', s: 'Diego Sebastianelli' },
  '015': { v: 'Facundo Ojer', e: 'Equipo Sebastianelli', s: 'Diego Sebastianelli' },
  '027': { v: 'Exequiel Gimenez', e: 'Equipo Sebastianelli', s: 'Diego Sebastianelli' },
  '047': { v: 'Emiliano López', e: 'Equipo Sebastianelli', s: 'Diego Sebastianelli' },
  '010': { v: 'Martín Juárez', e: 'Equipo San Luis', s: 'Martín Juárez', rol: 'supervisor' },
  '006': { v: 'Daniel Pérez', e: 'Equipo San Luis', s: 'Martín Juárez' },
  '017': { v: 'Lucas Juárez', e: 'Equipo San Luis', s: 'Martín Juárez' },
  '041': { v: 'Franco Fernández', e: 'Equipo San Luis', s: 'Martín Juárez' },
  '043': { v: 'Jonathan Guigue', e: 'Equipo San Luis', s: 'Martín Juárez' },
  '008': { v: 'Mayorista San Luis', e: 'San Luis Distribución Mayorista', s: 'Martín Juárez' },
  '032': { v: 'San Luis Distribución Mayorista', e: 'San Luis Distribución Mayorista', s: 'Martín Juárez' },
  '031': { v: 'Mza Distribución Mayorista', e: 'Distribución Mayorista', s: 'Luciana Buenanueva' },
  '014': { v: 'Mayorista Mendoza', e: 'Distribución Mayorista', s: 'Luciana Buenanueva' },
  '018': { v: 'Luciana Buenanueva', e: 'Distribución Mayorista', s: 'Luciana Buenanueva' },
  '021': { v: 'Gestión judicial', e: 'Cuentas Corrientes Administración', s: 'Agostina Martínez', sit: 'judicial' },
  '022': { v: 'Incobrables', e: 'Cuentas Corrientes Administración', s: 'Agostina Martínez', sit: 'incobrable' },
  '023': { v: 'Gestión administrativa', e: 'Cuentas Corrientes Administración', s: 'Agostina Martínez', sit: 'admin' },
  '044': { v: 'Operaciones especiales', e: 'Cuentas Corrientes Administración', s: 'Agostina Martínez' },
  '045': { v: 'Clientes con acuerdo', e: 'Cuentas Corrientes Administración', s: 'Agostina Martínez' },
  '034': { v: 'Empleados GrandBar', e: 'Otras carteras', s: '' },
  '042': { v: 'Luisina Brenda González', e: 'Otras carteras', s: '' },
  '002': { v: 'Fernando Malanca', e: 'Otras carteras', s: '' },
  '030': { v: 'Fernando Malanca Distribución', e: 'Otras carteras', s: '' },
  '035': { v: 'GrandBar', e: 'Otras carteras', s: '' },
  '037': { v: 'Atamisque Wine Sur', e: 'Otras carteras', s: '' },
  '038': { v: 'Atamisque', e: 'Otras carteras', s: '' },
  '046': { v: 'Mercado Libre', e: 'Otras carteras', s: '' },
  '019': { v: 'Analía Roldán', e: 'Otras carteras', s: '' },
  '001': { v: 'Gustavo Martínez', e: 'Otras carteras', s: '' },
};

const num = v => Number(v) || 0;

// Días de exposición (DSO por agotamiento): cuántos días de facturación reciente, contando hacia
// atrás en ventanas de 30 días, hacen falta para cubrir el saldo. null = no alcanza (+180).
function dso(saldo, fb) {
  if (saldo <= 0) return 0;
  let rest = saldo, dias = 0;
  for (let i = 0; i < fb.length; i++) {
    const f = Math.max(0, fb[i]);
    if (f <= 0) { dias += 30; continue; }
    if (rest > f) { dias += 30; rest -= f; } else { dias += 30 * rest / f; return Math.round(dias); }
  }
  return null;
}

const venc = c => c.v60 + c.v3160 + c.v130;

// Semáforo de Luciana sin las gestiones de Agostina. n: 0 se factura, 1 con autorización, 2 no.
function semaforo(c) {
  const sit = (EQUIPOS[c.ven] || {}).sit || 'normal';
  let n = 0; const add = k => { if (k > n) n = k; };
  const sinDeuda = venc(c) <= MIN && c.saldo <= MIN;
  if (sit === 'judicial' || sit === 'incobrable') add(sinDeuda ? 1 : 2);
  let chq = false;
  if (c.ndeAb > MIN) { chq = true; add(2); }
  if (c.v60 > MIN) add(2);
  if (c.v3160 > MIN) add(1);
  if (c.v130 > MIN && c.saldo > 0 && c.v130 > 0.2 * c.saldo) add(1);
  if (sit === 'admin') add(1);
  if (!chq && c.nde) add(1); // tuvo cheques rechazados este año, ya cancelados
  return { n, chq };
}

function tot(cs) {
  const t = { saldo: 0, venc: 0, v60: 0, n: cs.length, nVenc: 0, rojo: 0, ama: 0, chq: 0, fb: [0, 0, 0, 0, 0, 0] };
  cs.forEach(c => {
    t.saldo += c.saldo; t.venc += venc(c); t.v60 += c.v60;
    if (venc(c) > MIN) t.nVenc++;
    const sm = semaforo(c);
    if (sm.chq) t.chq++; else if (sm.n === 2) t.rojo++; else if (sm.n === 1) t.ama++;
    for (let i = 0; i < 6; i++) t.fb[i] += c.fb[i];
  });
  const r = x => Math.round(x);
  return {
    clientes: t.n, saldo: r(t.saldo), vencido: r(t.venc), v60: r(t.v60), conVencido: t.nVenc,
    cheque: t.chq, rojo: t.rojo, amarillo: t.ama, f30: r(t.fb[0]), dias: dso(t.saldo, t.fb),
  };
}

// filas: los clientes de cc_detalle_clientes() (base de Cobranzas).
// vendedorDe: código de cliente → código de vendedor, como lo tiene CUBO hoy (cuentas_cubo).
function armarMoraEquipos(filas, vendedorDe) {
  const clientes = [];
  (filas || []).forEach(r => {
    const cod = String(r.codigo || '').trim();
    if (!cod || cod === '99999') return;
    const ven = vendedorDe[cod];
    if (!ven || !EQUIPOS[ven]) return; // como el script: solo las carteras de la lista
    const ag = { v60: num(r.v60), v3160: num(r.v3160), v130: num(r.v130), av: num(r.av) };
    const favor = num(r.favor);
    const saldo = ag.v60 + ag.v3160 + ag.v130 + ag.av - favor;
    let rest = favor; // el saldo a favor se aplica primero a lo más viejo
    ['v60', 'v3160', 'v130', 'av'].forEach(k => { const u = Math.min(rest, ag[k]); ag[k] -= u; rest -= u; });
    const fb = Array.isArray(r.fb) ? r.fb.map(num) : [];
    while (fb.length < 6) fb.push(0);
    clientes.push({ cod, ven, saldo, v60: ag.v60, v3160: ag.v3160, v130: ag.v130, ndeAb: num(r.nde_ab), nde: num(r.nde_anio), fb: fb.slice(0, 6) });
  });

  const porEquipo = {};
  clientes.forEach(c => { const e = EQUIPOS[c.ven].e; (porEquipo[e] = porEquipo[e] || []).push(c); });
  const equipos = Object.keys(porEquipo).map(nombre => {
    const cs = porEquipo[nombre];
    const porVend = {};
    cs.forEach(c => { (porVend[c.ven] = porVend[c.ven] || []).push(c); });
    const vendedores = Object.keys(porVend)
      .map(cod => ({ cod, nombre: EQUIPOS[cod].v, supervisor: EQUIPOS[cod].rol === 'supervisor', t: tot(porVend[cod]) }))
      .sort((a, b) => b.t.vencido - a.t.vencido);
    return { nombre, supervisa: EQUIPOS[cs[0].ven].s || '', t: tot(cs), vendedores };
  }).sort((a, b) => b.t.vencido - a.t.vencido);

  return { equipos, total: tot(clientes) };
}

module.exports = { armarMoraEquipos, dso, EQUIPOS, MIN };
