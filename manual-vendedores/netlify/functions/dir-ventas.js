// ============================================================
//  GrandBar Hub · Function · dir-ventas  (14/10/2026)
//   Ventas y margen para el panel de Dirección (dir-ventas.html).
//   Los números salen de CUBO (sync-ventas, cada 20 min, también el día de hoy) y los
//   suma la base con dir_ventas(desde, hasta) — ver dir-ventas-setup.sql:
//   - Venta de productos = neto sin IVA de facturas menos notas de crédito.
//   - Rentabilidad neta (antes "margen bruto") = venta neta − costo neto (sin IVA), solo productos con código.
//   - Venta total (27/10/2026) = la misma venta con IVA, impuesto interno y percepción de IVA
//     (la de IIBB no), como el "Monto" de la planilla "Avance Ventas".
//   - Aparte: lo facturado sin código de artículo (eventos, servicios: sin costo en CUBO)
//     y los ajustes (rubros 06 y 14). Las notas de débito (cheques rechazados) no son venta.
//   GET ?periodo=hoy|semana|mes|mes_anterior|anio  (o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD)
//   Devuelve el período, el período anterior equivalente y el mismo del año pasado.
//   Fechas elegidas (10/12/2026, pedido del usuario: "que pueda elegir una fecha o periodo
//   especifico"): ?desde&hasta, hasta un año por vez y nunca después de hoy. Un día se compara con
//   el mismo día de la semana anterior; meses completos, con los meses anteriores; días de un mismo
//   mes, con los mismos días del mes anterior; lo demás, con los N días anteriores. Las ventas
//   empiezan el 02/01/2025: una comparación que cae antes no se muestra (daría todo en cero).
//   Equipos (30/10/2026): a qué equipo va cada vendedor, según su usuario del Portal:
//   ON (canal on), OFF Mendoza (canal off), San Luis (región san_luis) y Mayoristas y otros
//   (rol mayorista y los códigos sin usuario: Mayorista Mendoza, Mercado Libre…).
//   Solo Dirección (y Diseño/Desarrollo, que mantienen el sistema), más los mails de VEN_MAILS.
//   Env: HUB_SERVICE_ROLE
// ============================================================

const { regionDe } = require('./_equipo');
// Vendedores excluidos (25/11/2026): los del archivo "Vendedores Excluidos.xlsx" de SHARE quedan
// fuera de todo (totales, rubros, productos y por vendedor) y salen en "No se cuentan". Antes la
// lista estaba escrita en la base (dir_vendedor_excluido: 018, 023, 034, 042 y 044).
const { excluidos } = require('./_vendedores-excluidos');
const exclArr = async () => [...await excluidos()];

const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = process.env.MANUAL_SERVICE_ROLE || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const ROLES = ['direccion', 'admin', 'duenio', 'desarrollo', 'diseno'];
// Fuera de Dirección, puede MIRAR Ventas solo quien esté acá, por el mail de su cuenta (no se cambia
// desde el Portal): Sebastián, de Administración, la ve en su panel (30/10/2026, pedido del usuario).
const VEN_MAILS = ['sbertoldi@grandbar.com.ar'];

function json(s, b) { return { statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) }; }

// Fechas en hora de Argentina, como texto AAAA-MM-DD.
const iso = d => d.toISOString().slice(0, 10);
const dia = (y, m, d) => new Date(Date.UTC(y, m, d, 12));
const finDeMes = (y, m) => new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
// El mismo día en otro mes; si ese mes es más corto, su último día (31/03 → 28/02).
const mover = (d, meses, anios = 0) => {
  const y = d.getUTCFullYear() + anios, m = d.getUTCMonth() + meses;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  return dia(yy, mm, Math.min(d.getUTCDate(), finDeMes(yy, mm)));
};

const PRIMER_DIA = '2025-01-01';   // las ventas de CUBO en la base empiezan el 02/01/2025
function periodos(p, qd, qh) {
  const a = new Date(Date.now() - 3 * 3600 * 1000);
  const hoy = dia(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const y = hoy.getUTCFullYear(), m = hoy.getUTCMonth();
  const R = (d, h) => ({ desde: iso(d), hasta: iso(h) });
  if (/^\d{4}-\d{2}-\d{2}$/.test(qd || '') && /^\d{4}-\d{2}-\d{2}$/.test(qh || '')) {
    if (qd > qh) return { error: 'La fecha "desde" tiene que ser anterior a la fecha "hasta".' };
    const d = new Date(qd + 'T12:00:00Z');
    if (d > hoy) return { error: 'Todavía no hay ventas de esa fecha.' };
    const h = new Date(Math.min(new Date(qh + 'T12:00:00Z').getTime(), hoy.getTime()));
    const n = Math.round((h - d) / 864e5) + 1;
    if (n > 366) return { error: 'Elegí un período de hasta un año.' };
    const dy = d.getUTCFullYear(), dm = d.getUTCMonth(), hy = h.getUTCFullYear(), hm = h.getUTCMonth();
    const mesesEnteros = d.getUTCDate() === 1 && h.getUTCDate() === finDeMes(hy, hm);
    const k = (hy * 12 + hm) - (dy * 12 + dm) + 1;   // cuántos meses toca
    let anterior;
    if (n === 1) {
      const s = new Date(d - 7 * 864e5);
      anterior = { ...R(s, s), titulo: 'el mismo día de la semana anterior', corto: 'vs mismo día sem. anterior' };
    } else if (mesesEnteros) {
      const pi = mover(d, -k), pf = mover(dia(hy, hm, 1), -k);
      anterior = { ...R(pi, dia(pf.getUTCFullYear(), pf.getUTCMonth(), finDeMes(pf.getUTCFullYear(), pf.getUTCMonth()))),
        titulo: k === 1 ? 'el mes anterior completo' : `los ${k} meses anteriores`, corto: k === 1 ? 'vs mes anterior' : 'vs meses anteriores' };
    } else if (dy === hy && dm === hm) {
      anterior = { ...R(mover(d, -1), mover(h, -1)), titulo: 'los mismos días del mes anterior', corto: 'vs mes anterior' };
    } else {
      anterior = { ...R(new Date(d - n * 864e5), new Date(d - 864e5)), titulo: `los ${n} días anteriores`, corto: 'vs período anterior' };
    }
    const anio = { ...R(mover(d, 0, -1), mover(h, 0, -1)),
      titulo: n === 1 ? 'la misma fecha del año pasado' : mesesEnteros ? (k === 1 ? 'el mismo mes del año pasado' : 'los mismos meses del año pasado') : 'las mismas fechas del año pasado' };
    return { titulo: n === 1 ? 'Día elegido' : 'Período elegido', rango: true, actual: R(d, h),
      anterior: anterior.desde >= PRIMER_DIA ? anterior : null,
      anio: anio.desde >= PRIMER_DIA ? anio : null };
  }
  switch (p) {
    case 'hoy': {
      const sem = new Date(hoy - 7 * 864e5);
      return { titulo: 'Hoy', actual: R(hoy, hoy),
        anterior: { ...R(sem, sem), titulo: 'el mismo día de la semana pasada' },
        anio: { ...R(mover(hoy, 0, -1), mover(hoy, 0, -1)), titulo: 'la misma fecha del año pasado' } };
    }
    case 'semana': {
      const dow = (hoy.getUTCDay() + 6) % 7;            // lunes = 0
      const lun = new Date(hoy - dow * 864e5);
      return { titulo: 'Esta semana', actual: R(lun, hoy),
        anterior: { ...R(new Date(lun - 7 * 864e5), new Date(hoy - 7 * 864e5)), titulo: 'los mismos días de la semana pasada' },
        anio: { ...R(mover(lun, 0, -1), mover(hoy, 0, -1)), titulo: 'las mismas fechas del año pasado' } };
    }
    case 'mes_anterior': {
      const yy = m === 0 ? y - 1 : y, mm = m === 0 ? 11 : m - 1;
      const ini = dia(yy, mm, 1), fin = dia(yy, mm, finDeMes(yy, mm));
      const pi = mover(ini, -1), pf = dia(pi.getUTCFullYear(), pi.getUTCMonth(), finDeMes(pi.getUTCFullYear(), pi.getUTCMonth()));
      return { titulo: 'Mes anterior', actual: R(ini, fin),
        anterior: { ...R(pi, pf), titulo: 'el mes previo completo' },
        anio: { ...R(dia(yy - 1, mm, 1), dia(yy - 1, mm, finDeMes(yy - 1, mm))), titulo: 'el mismo mes del año pasado' } };
    }
    case 'anio': {
      const ini = dia(y, 0, 1);
      return { titulo: 'En lo que va del año', actual: R(ini, hoy),
        anterior: null,
        anio: { ...R(dia(y - 1, 0, 1), mover(hoy, 0, -1)), titulo: 'el mismo período del año pasado' } };
    }
    default: {                                          // mes en curso
      const ini = dia(y, m, 1);
      return { titulo: 'Este mes', actual: R(ini, hoy),
        anterior: { ...R(mover(ini, -1), mover(hoy, -1)), titulo: 'los mismos días del mes pasado' },
        anio: { ...R(mover(ini, 0, -1), mover(hoy, 0, -1)), titulo: 'los mismos días del año pasado' } };
    }
  }
}

// limite: la hora en que hay que cortar. Netlify corta a los 10 s sin explicación (28/12/2026).
const queda = limite => AbortSignal.timeout(Math.max(300, (limite || Date.now() + 8500) - Date.now()));
async function resumen(r, limite) {
  const res = await fetch(MAN_URL + '/rest/v1/rpc/dir_ventas', {
    method: 'POST', signal: queda(limite),
    headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_desde: r.desde, p_hasta: r.hasta, p_vend_excl: await exclArr() }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('dir_ventas ' + res.status + ' ' + JSON.stringify(d).slice(0, 200));
  // Clientes con compras por vendedor (19/11/2026, "sincronizá toda la información en los paneles"):
  // todo cliente que aparece en sus ventas del período (desde el 30/11/2026, con algún renglón con
  // unidades: una nota de crédito sola no cuenta), igual que el Reporte diario, el Inicio del
  // vendedor y la planilla de Administración (RPC ccc_por_vendedor). dir_ventas contaba solo los de
  // compra neta positiva y daba distinto (Franco Fernández 53 contra 61). Si falla, queda el de dir_ventas.
  try {
    const rc = await fetch(MAN_URL + '/rest/v1/rpc/ccc_por_vendedor', {
      method: 'POST', signal: queda(limite),
      headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_desde: r.desde, p_hasta: r.hasta }),
    });
    const cc = rc.ok ? await rc.json() : null;
    if (Array.isArray(cc) && Array.isArray(d.por_vendedor)) {
      const m = {}; cc.forEach(x => { m[String(x.vendedor)] = Number(x.ccc) || 0; });
      d.por_vendedor.forEach(v => { if (String(v.codigo) in m) v.clientes = m[String(v.codigo)]; });
    }
  } catch (e) {}
  return d;
}
// Venta y unidades de los artículos más vendidos del período, en otro período (30/10/2026):
// así los "Productos más vendidos" se comparan contra el mes y el año anterior aunque en ese
// período no hayan estado entre los primeros. Si falla, la pantalla muestra raya.
async function ventasSkus(r, skus, limite) {
  if (!r || !skus.length) return [];
  try {
    const res = await fetch(MAN_URL + '/rest/v1/rpc/dir_ventas_skus', {
      method: 'POST', signal: queda(limite),
      headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_desde: r.desde, p_hasta: r.hasta, p_skus: skus, p_vend_excl: await exclArr() }),
    });
    const d = await res.json().catch(() => []);
    return res.ok && Array.isArray(d) ? d : [];
  } catch (e) { return []; }
}
// Clientes con compras de cada equipo, sin repetir (28/12/2026): sumando los de cada vendedor, el
// que le compra a dos del mismo equipo se contaba dos veces. null = no se pudo leer.
async function clientesEquipo(r, equipos, limite) {
  if (!equipos) return null;
  try {
    const excl = new Set(await exclArr()), mapa = {};
    Object.keys(equipos).forEach(c => { if (!excl.has(c)) mapa[c] = equipos[c].e; });
    const res = await fetch(MAN_URL + '/rest/v1/rpc/clientes_por_equipo', {
      method: 'POST', signal: queda(limite),
      headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_desde: r.desde, p_hasta: r.hasta, p_equipos: mapa }),
    });
    const d = res.ok ? await res.json() : null;
    if (!Array.isArray(d)) return null;
    const out = {}; d.forEach(x => { out[x.equipo] = Number(x.clientes) || 0; });
    return out;
  } catch (e) { return null; }
}
// Para comparar alcanza con los totales (sin las listas largas). Con unidades, para comparar
// plata y unidades contra el mes y el año anterior (30/10/2026).
const soloTotales = d => d && ({ desde: d.desde, hasta: d.hasta, venta: d.venta, costo: d.costo, margen: d.margen, unidades: d.unidades, total: d.total, dias_sin_percep: d.dias_sin_percep,
  facturado: d.facturado, sin_codigo: d.sin_codigo, dias: d.dias, por_rubro: d.por_rubro,
  por_proveedor: (d.por_proveedor || []).map(x => ({ codigo: x.codigo, venta: x.venta, margen: x.margen, unidades: x.unidades })),
  por_vendedor: (d.por_vendedor || []).map(x => ({ codigo: x.codigo, nombre: x.nombre, venta: x.venta, margen: x.margen, unidades: x.unidades, clientes: x.clientes })),
  vendedor_completo: d.vendedor_completo });

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'GET') return json(405, { error: 'Método no permitido.' });
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
    const user = await uRes.json();
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,activo', { headers: { apikey: srole, Authorization: 'Bearer ' + srole } });
    const perfil = (pRes.ok ? await pRes.json() : [])[0] || {};
    const habilitado = ROLES.includes(String(perfil.rol || '').toLowerCase()) || VEN_MAILS.includes(String(user.email || '').trim().toLowerCase());
    if (perfil.activo === false || !habilitado) return json(403, { error: 'Solo Dirección.' });

    const qp = event.queryStringParameters || {};
    const P = periodos(qp.periodo || 'mes', qp.desde, qp.hasta);
    if (P.error) return json(400, { error: P.error });
    // La última vez que la tarea de ventas leyó CUBO bien. El "actualizado" de las ventas es
    // la última factura cargada: un domingo o un feriado no hay facturas y la pantalla decía
    // que la carga "se demoró" aunque anduviera bien (19/10/2026).
    const syncP = fetch(HUB_URL + '/rest/v1/sistema_corridas?tarea=eq.sync-ventas&ok=eq.true&select=fin&order=inicio.desc&limit=1',
      { headers: { apikey: srole, Authorization: 'Bearer ' + srole } }).then(r => r.ok ? r.json() : []).then(a => (a && a[0] && a[0].fin) || null).catch(() => null);
    // Equipo de cada código de vendedor. San Luis va primero (ahí hay vendedores marcados OFF);
    // los mayoristas y las cuentas sin usuario quedan en "otros".
    const equiposP = fetch(HUB_URL + '/rest/v1/usuarios?codigo_vendedor=not.is.null&select=codigo_vendedor,nombre,rol,canal,region,es_supervisor,activo',
      { headers: { apikey: srole, Authorization: 'Bearer ' + srole } }).then(r => r.ok ? r.json() : null).then(us => {
        const eq = {};
        (Array.isArray(us) ? us : []).forEach(u => {
          const cod = String(u.codigo_vendedor || '').trim(), rol = String(u.rol || '').toLowerCase(), canal = String(u.canal || '').toLowerCase();
          if (!cod) return;
          const e = rol !== 'ventas' ? 'otros' : regionDe(u) === 'san_luis' ? 'sl' : canal === 'on' ? 'on' : canal === 'off' ? 'off' : 'otros';
          eq[cod] = { e, sup: !!u.es_supervisor };
        });
        return Object.keys(eq).length ? eq : null;
      }).catch(() => null);   // null = no se pudieron leer: la pantalla lo avisa
    // "En el año" no cargaba (20/11/2026): con la clave pública la base corta cada consulta a los
    // 3 s, y el año (1,2 s en caliente, 2 s o más en frío) se pedía junto con el año pasado: los dos
    // a la vez no entraban. Sin MANUAL_SERVICE_ROLE, los períodos largos van de a uno y, si la base
    // corta, se reintenta una vez (la segunda ya encuentra los datos en memoria).
    // Las comparaciones que no llegan a tiempo quedan afuera (la pantalla ya sabe mostrar el período
    // sin "vs año anterior") para no pasar los 10 s de Netlify. Con MANUAL_SERVICE_ROLE no hace falta.
    const largo = r => r && (Date.parse(r.hasta) - Date.parse(r.desde)) / 864e5 > 62;
    const t0 = Date.now(), limite = t0 + 8300;
    const conReintento = async r => {
      try { return await resumen(r, limite); }
      catch (e) { if (/57014|timeout/i.test(String(e && e.message)) && Date.now() - t0 < 4500) return resumen(r, limite); throw e; }
    };
    const opcional = async r => { if (!r || Date.now() - t0 > 6000) return null; try { return await conReintento(r); } catch (e) { return null; } };
    let actual, anterior, anio, sync, equipos;
    if (!process.env.MANUAL_SERVICE_ROLE && (largo(P.actual) || largo(P.anio))) {
      actual = await conReintento(P.actual);
      anterior = await opcional(P.anterior);
      anio = await opcional(P.anio);
      [sync, equipos] = await Promise.all([syncP, equiposP]);
    } else {
      [actual, anterior, anio, sync, equipos] = await Promise.all([
        conReintento(P.actual), opcional(P.anterior), opcional(P.anio), syncP, equiposP,
      ]);
    }
    const skus = (actual.por_producto || []).map(x => x.sku).filter(Boolean);
    const [prodAnt, prodAnio, clientesEq] = await Promise.all([anterior ? ventasSkus(P.anterior, skus, limite) : [], anio ? ventasSkus(P.anio, skus, limite) : [], clientesEquipo(P.actual, equipos, limite)]);
    actual.clientes_equipo = clientesEq;
    return json(200, {
      periodo: P.rango ? 'rango' : (qp.periodo || 'mes'), titulo: P.titulo,
      actual,
      anterior: anterior ? { ...soloTotales(anterior), por_producto: prodAnt, titulo: P.anterior.titulo, corto: P.anterior.corto || null } : null,
      anio: anio ? { ...soloTotales(anio), por_producto: prodAnio, titulo: P.anio.titulo } : null,
      generado: new Date().toISOString(),
      sync,
      equipos,
    });
  } catch (e) {
    return json(500, { error: 'No se pudieron calcular las ventas.', detalle: String((e && e.message) || e).slice(0, 200) });
  }
};

// Estado del sistema: los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('dir-ventas', module.exports.handler);
