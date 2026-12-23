// ============================================================
//  GrandBar Hub · Function · comparativo  (19/11/2026)
//  Sección "Comparativo" (comparativo.html): un mes contra el mismo mes del año anterior.
//  Si el mes elegido es el actual, los dos van hasta el mismo día (20/11/2026 contra 20/11/2025).
//  27/11/2026 (pedido del usuario): varios meses de cada lado y contra cualquier mes.
//   · meses=2026-08,2026-09  → los meses elegidos.  contra=2025-06,2025-07 → contra esos meses
//     (sin "contra", los mismos meses del año anterior, como antes).
//   · Va a la izquierda (base) el período que empieza antes; la variación es del otro contra ese.
//   · En "contra" libre, el mes en curso va hasta hoy y los demás meses completos (se avisa).
//  10/12/2026 (pedido del usuario): casilla "Comparar hasta el día N" (mismo_dia, tildada por defecto;
//  mismo_dia=0 = destildada). Con el mes en curso de un lado, el último mes del otro lado (el que se
//  compara con él) va hasta el mismo día; destildada, va completo. Vale con y sin "contra". Antes, sin
//  "contra" siempre se cortaba y con "contra" nunca.
//   · RPC comparativo_datos_meses (22/12/2026, antes comparativo_datos_rangos): cada período es una
//     lista de rangos de fechas. Los meses cerrados salen ya sumados (ventas-mes-resumen.sql).
//  01/12/2026 (pedido del usuario: "¿cómo comparo dos vendedores?"): vistas "Vendedores" y "Equipos",
//  una fila por vendedor o por equipo. La RPC agrupa por vendedor (p_modo 'vendedor'); los equipos
//  se arman acá juntando a sus vendedores (el equipo no está en la base, sale de Presupuesto Ventas).
//
//  Datos: RPC comparativo_datos (base del Manual, ventas_cliente que baja de CUBO cada 20 min).
//   · Monto con IVA, igual que "Ventas acumuladas" (decisión del usuario).
//   · Botellas = unidades. CCC = clientes distintos con algún renglón con unidades (una nota de crédito sola no cuenta, 30/11/2026).
//   · Tipo de producto (Familia 1): solo 01 vinos, 02 espirituosas, 04 cafés, 05 cervezas,
//     07 sin alcohol; el resto queda afuera (pedido del usuario).
//  Filtros que salen de Drive SHARE (Administración):
//   · Excluidos ("Vendedores Excluidos.xlsx", desde el 25/11/2026): sus ventas no entran en ningún número.
//  Y de "Comparativo (fuente).xlsx":
//   · Provincia de cada vendedor (por nombre).  · Peñaflor: las bodegas del grupo (por nombre).
//  Equipo = el del vendedor en "Presupuesto Ventas" (ON, OFF, SL y Mayoristas; decisión del usuario).
//  Tipo de cliente = rubro de CUBO (cuentas_cubo, base de Cobranzas); si no tiene, el del Manual.
//  Nombre de proveedor (Familia 2) = _familia2.js.  Inflación = mayorista de INDEC (IPIM, desde el 23/12/2026).
//  Lo ven: supervisores y Dirección (más Desarrollo y Diseño, que mantienen el sistema).
//  Env: COBRANZAS_SERVICE_ROLE (rubros de los clientes).
// ============================================================
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY  = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const { traerTodo } = require('./_paginar.js');
const OBJ = require('./_objetivos-vendedores');
const { miraDireccion } = require('./_ver-direccion');   // Sebastián: panel de Dirección solo para mirar (01/12/2026)
const FAMILIA2 = require('./_familia2');
// Excluidos, provincias, Peñaflor y equipos: _fuente-comparativo.js (24/11/2026, lo comparte con
// el Diagnóstico de ventas). Antes estaba escrito acá; se movió sin cambios.
const { guardado, fuente, vendedores, EQUIPOS } = require('./_fuente-comparativo');
const { norm, cod3 } = OBJ;

// torneo = Trade Marketing (Juan Pablo Sepúlveda), desde el 11/12/2026 (pedido del usuario), en trade-comparativo.html.
const PUEDEN = ['admin', 'direccion', 'duenio', 'desarrollo', 'diseno', 'torneo'];   // + es_supervisor
const FAMILIA1 = { '01': 'Vinos', '02': 'Spirits', '05': 'Cervezas', '07': 'Bebidas sin alcohol', '04': 'Café' };
const MODOS = ['clientes', 'familia3', 'proveedor', 'articulo', 'vendedor', 'equipo'];
const TIPO_MANUAL = { vinoteca: 'Vinoteca', bar: 'Bares', restaurante: 'Restaurant', autoservicio: 'Autoservicio', disco: 'Disco',
  'tienda de bebidas': 'Tienda de Bebidas', hotel: 'Hotel', mayorista: 'Distribuidores y Mayoristas', evento: 'Evento' };

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const nc = s => String(s == null ? '' : s).trim().replace(/^0+/, '') || '0';
const iso = d => d.toISOString().slice(0, 10);

// Tipo de cliente y nombre: rubro de CUBO; si no tiene, el tipo del Manual.
async function clientes() {
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  const cob = (p, o) => fetch(COB_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: service, Authorization: 'Bearer ' + service }, (o && o.headers) || {}) });
  const man = (p, o) => fetch(MAN_URL + '/rest/v1/' + p, { headers: Object.assign({ apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY }, (o && o.headers) || {}) });
  const [cc, mc] = await Promise.all([
    service ? traerTodo(cob, 'cuentas_cubo?select=codigo,nombre,rubro&order=codigo') : Promise.resolve([]),
    traerTodo(man, 'clientes?select=codigo_cliente,nombre,tipo&order=codigo_cliente'),
  ]);
  const tipo = {}, nombre = {};
  (mc || []).forEach(c => { const k = nc(c.codigo_cliente); nombre[k] = c.nombre; const t = TIPO_MANUAL[String(c.tipo || '').toLowerCase()]; if (t) tipo[k] = t; });
  (cc || []).forEach(c => { const k = nc(c.codigo); if (c.nombre && !nombre[k]) nombre[k] = String(c.nombre).trim(); const r = String(c.rubro || '').trim(); if (r && !/^sin categorizar$/i.test(r)) tipo[k] = r; });
  return { tipo, nombre };
}

// Nombre provisorio de proveedores que no están en _familia2.js: las familias (Familia 3) de CUBO
// de sus artículos, juntas. { '0113': 'Federico de Alvear · Pascual Toso Alta' }
async function nombresDeCubo(cods) {
  const or = '(' + cods.map(c => 'familia.like.' + c + '*').join(',') + ')';
  const r = await fetch(MAN_URL + '/rest/v1/ventas_articulos?select=familia,familia_nombre&familia_nombre=not.is.null&or=' + encodeURIComponent(or),
    { headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY }, signal: AbortSignal.timeout(2500) });
  if (!r.ok) return {};
  const fams = {};
  ((await r.json()) || []).forEach(x => { fams[x.familia] = String(x.familia_nombre).trim(); });
  const out = {};
  Object.keys(fams).sort().forEach(f => { const k = f.slice(0, 4); const n = fams[f]; if (!n) return;
    const ya = out[k] ? out[k].split(' · ') : []; if (!ya.includes(n)) out[k] = ya.concat(n).join(' · '); });
  return out;
}

// 23/12/2026 (pedido de Dirección): inflación MAYORISTA (IPIM, nivel general) en vez del IPC, porque el
// IPC incluye servicios y acá se venden productos. Sale del archivo de INDEC: la copia de datos.gob.ar
// estaba atrasada (llegaba a agosto con noviembre ya publicado). El nivel general está al principio del
// archivo (pesa 1 MB), por eso se piden solo los primeros 64 KB.
// Índice de INDEC mes por mes desde 2024 (27/11/2026: para la inflación entre
// dos períodos cualesquiera). "interanual" = últimos 12 meses del último mes publicado, como antes.
// 10/12/2026: datos.gob.ar dejó de contestar (ni un error: se queda colgado) y la función esperaba
// hasta que Netlify la cortaba (Error 504 a los ~25 s). Ahora: tope de 2,5 s y, si falla, no se
// vuelve a intentar por 15 minutos. Sin el índice el Comparativo sale igual, solo sin la tarjeta de inflación.
let ipcFallo = 0;
async function inflacionSegura() {
  if (Date.now() - ipcFallo < 15 * 60e3) return null;
  try { return await guardado('ipim-serie', 12 * 3600e3, inflacion); }
  catch (e) { ipcFallo = Date.now(); return null; }
}
async function inflacion() {
  const r = await fetch('https://www.indec.gob.ar/ftp/cuadros/economia/indice_ipim.csv',
    { headers: { Range: 'bytes=0-65535' }, signal: AbortSignal.timeout(2500) });
  if (!r.ok) throw new Error('indec.gob.ar ' + r.status);
  // Renglones: 2026-11-01;ng_nivel_general;17369,1719952092
  const serie = {};
  for (const m of (await r.text()).matchAll(/^(\d{4}-\d{2})-01;ng_nivel_general;(\d+(?:,\d+)?)\r?\n/gm))
    if (m[1] >= '2024-01') serie[m[1]] = Number(m[2].replace(',', '.'));
  const meses = Object.keys(serie).sort();
  if (meses.length < 13) throw new Error('serie corta');
  const ultimo = meses[meses.length - 1], antes = menosUnAnio(ultimo);
  return { mes: ultimo, interanual: serie[antes] ? Math.round((serie[ultimo] / serie[antes] - 1) * 1000) / 10 : null,
    fuente: 'INDEC · IPIM (inflación mayorista), nivel general', serie };
}

// Inflación entre los dos períodos: promedio del índice de los meses del segundo contra el del primero.
// Un mes que INDEC todavía no publicó toma el último publicado (y se avisa con "estimado").
function inflacionEntre(ipc, a, b) {
  if (!ipc || !ipc.serie) return null;
  const val = m => (ipc.serie[m] != null ? ipc.serie[m] : (m > ipc.mes ? ipc.serie[ipc.mes] : null));
  const prom = ms => { const v = ms.map(val); return v.some(x => x == null) ? null : v.reduce((s, x) => s + x, 0) / v.length; };
  const pa = prom(a), pb = prom(b);
  if (!pa || !pb) return null;
  return { pct: Math.round((pb / pa - 1) * 1000) / 10, hasta: ipc.mes, estimado: a.concat(b).some(m => m > ipc.mes) };
}

// Acumulada del año (23/12/2026, la que pidió ver Dirección: 24,7 % a noviembre de 2026): diciembre del
// año anterior contra el último mes del período más nuevo, o el último publicado si ese no salió.
function inflacionAcumulada(ipc, b) {
  if (!ipc || !ipc.serie) return null;
  const fin = b[b.length - 1], mes = fin > ipc.mes ? ipc.mes : fin;
  const dic = (Number(mes.slice(0, 4)) - 1) + '-12';
  if (!ipc.serie[mes] || !ipc.serie[dic]) return null;
  return { pct: Math.round((ipc.serie[mes] / ipc.serie[dic] - 1) * 1000) / 10, mes };
}

// ── Presentaciones de 750 y 700 ml como un solo artículo (21/12/2026) ──
// Pedido del usuario para el panel de Fernando: "hubo un cambio en ml, antes eran 750 ahora 700 ... quiere
// ver ambas presentaciones como si fueran una ... skyy raspberry 750/700ml". RPC articulos_750_700 (base
// del Manual): los artículos cuyo nombre sin " x 750ml" / " x 700ml" se vendió en las dos medidas, con un
// grupo y el nombre unido ("Vodka Sky Raspberry x 750/700ml"). En la vista Artículos esas filas se suman
// en una sola: los Skyy de 700 son otro código en CUBO; si el código es el mismo (Bacardi, Bombay,
// Absolut de sabores) queda la misma fila con el nombre unido. Si la RPC falla, el Comparativo sale
// igual: se unen por el nombre de las filas que vinieron (ver presentacionesPorNombre).
// 21/12/2026 (2.ª versión): la primera no unió en producción. Tope de 2,5 s y, si fallaba, 15 minutos
// sin reintentar: en un arranque en frío no llegó y quedó así. Ahora: se pide al empezar y se espera
// recién al armar las filas (tope 6 s), si falla se reintenta al minuto y el error va al registro.
let presFallo = 0;
async function presentaciones() {
  const key = process.env.MANUAL_SERVICE_ROLE || MAN_KEY;
  const r = await fetch(MAN_URL + '/rest/v1/rpc/articulos_750_700', { method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error('articulos_750_700 ' + r.status);
  const m = new Map();
  ((await r.json()) || []).forEach(x => { if (x && x.sku && x.grupo) m.set(String(x.sku), x); });
  return m;
}
async function presentacionesSeguras() {
  if (Date.now() - presFallo < 60e3) return null;
  try { return await guardado('presentaciones-750-700', 30 * 60e3, presentaciones); }
  catch (e) { presFallo = Date.now(); console.log('[comparativo] articulos_750_700 falló: ' + ((e && e.message) || e)); return null; }
}
// Respaldo sin la RPC: une las filas que vinieron cuyo nombre, sin " x 750ml" / " x 700ml", aparece
// en las dos medidas (alcanza para los Skyy, que traen las dos en el mismo período).
const RE_750_700 = /\s*x\s*(750|700)\s*ml\.?\s*$/i;
function presentacionesPorNombre(filas) {
  const g = new Map();
  filas.forEach(f => {
    const n = String(f.n || ''), m = n.match(RE_750_700);
    if (!m) return;
    const base = n.replace(RE_750_700, '').trim(), clave = base.toLowerCase().replace(/\s+/g, ' ');
    const x = g.get(clave) || { ml: new Set(), base, skus: [] };
    x.ml.add(m[1]); x.skus.push(String(f.k)); g.set(clave, x);
  });
  const out = new Map();
  g.forEach((x, clave) => { if (x.ml.size === 2) x.skus.forEach(s => out.set(s, { sku: s, grupo: clave, nombre: x.base + ' x 750/700ml' })); });
  return out;
}
function unirPresentaciones(filas, pres) {
  if (!pres || !pres.size) pres = presentacionesPorNombre(filas);
  if (!pres.size) return filas;
  const grupos = new Map(), out = [];
  filas.forEach(f => {
    const p = pres.get(String(f.k));
    if (!p) { out.push(f); return; }
    let g = grupos.get(p.grupo);
    if (!g) { g = { k: '', n: p.nombre, ua: 0, ma: 0, ub: 0, mb: 0, cods: [] }; grupos.set(p.grupo, g); out.push(g); }
    g.cods.push(String(f.k));
    g.ua += Number(f.ua) || 0; g.ma += Number(f.ma) || 0; g.ub += Number(f.ub) || 0; g.mb += Number(f.mb) || 0;
  });
  // k = los códigos sumados (el buscador encuentra la fila por cualquiera de los dos).
  grupos.forEach(g => { g.k = g.cods.sort().join(' '); delete g.cods; });
  return out;
}

// ── Meses de cada período (27/11/2026) ──
const MES_MIN = '2025-01';          // desde acá hay ventas cargadas (ventas_cliente arranca el 02/01/2025)
const MAX_MESES = 12;               // por lado
const p2 = n => String(n).padStart(2, '0');
const finDeMes = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const menosUnAnio = m => (Number(m.slice(0, 4)) - 1) + m.slice(4);
const idxMes = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const listaMeses = (txt, hoyMes) => [...new Set(String(txt || '').split(',').map(s => s.trim())
  .filter(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= MES_MIN && m <= hoyMes))].sort();

// Rangos de fechas de una lista de meses: los meses seguidos y completos se juntan en un solo rango.
// corte = { 'YYYY-MM': día } para los meses que no van completos.
function rangos(meses, corte) {
  const out = [];
  meses.forEach(m => {
    const fin = finDeMes(m), dia = Math.min(corte[m] || fin, fin);
    const ult = out[out.length - 1];
    if (ult && ult.completo && idxMes(ult.mes) + 1 === idxMes(m)) { ult.hasta = m + '-' + p2(dia); ult.mes = m; ult.completo = dia === fin; }
    else out.push({ desde: m + '-01', hasta: m + '-' + p2(dia), mes: m, completo: dia === fin });
  });
  return out.map(r => ({ desde: r.desde, hasta: r.hasta }));
}

// Los dos períodos. Sin "contra": los mismos meses del año anterior. Con "contra": a la izquierda el que
// empieza antes. Si está el mes en curso, va hasta hoy y, con la casilla tildada, el mes que se compara
// con él (el último del otro lado) va hasta el mismo día.
function periodos(q, hoyAR) {
  const hoyMes = hoyAR.slice(0, 7), dia = Number(hoyAR.slice(8, 10));
  const mismoDia = String(q.mismo_dia || '') !== '0';
  let elegidos = listaMeses(q.meses || q.mes, hoyMes);
  if (!elegidos.length) elegidos = [hoyMes];
  const contra = listaMeses(q.contra, hoyMes);
  if (elegidos.length > MAX_MESES || contra.length > MAX_MESES) { const e = new Error('Elegí hasta ' + MAX_MESES + ' meses de cada lado.'); e.status = 400; throw e; }
  const corte = {};
  if (elegidos.includes(hoyMes) || contra.includes(hoyMes)) corte[hoyMes] = dia;
  let modo, a, b;
  if (!contra.length) {
    modo = 'anio'; b = elegidos; a = elegidos.map(menosUnAnio);
  } else {
    modo = 'libre';
    [a, b] = contra[0] <= elegidos[0] ? [contra, elegidos] : [elegidos, contra];
  }
  const otro = b.includes(hoyMes) ? a : a.includes(hoyMes) ? b : null;
  const par = otro ? otro[otro.length - 1] : null;   // el mes que se compara con el mes en curso
  let cortadoOtro = null;
  if (mismoDia && par && par !== hoyMes && dia < finDeMes(par)) { corte[par] = dia; cortadoOtro = par; }
  const lado = ms => {
    const R = rangos(ms, corte);
    const cortado = ms.find(m => corte[m] && corte[m] < finDeMes(m));
    return { desde: R[0].desde, hasta: R[R.length - 1].hasta, meses: ms, rangos: R, parcial: cortado ? { mes: cortado, dia: corte[cortado] } : null };
  };
  return { modo, elegidos, contra, hoyMes, dia, mismoDia, conMesEnCurso: !!par, par, cortadoOtro, a: lado(a), b: lado(b) };
}

// Lo que hay que avisar arriba de los números.
function avisosDe(P) {
  const out = [];
  const nombre = m => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  if (P.a.meses.some(m => m < MES_MIN)) out.push('Antes de enero de 2025 no hay ventas cargadas. Para ver meses de 2025, elegí en "Contra" los meses con los que querés compararlos.');
  if (P.conMesEnCurso) {
    const hasta = 'El mes en curso (' + nombre(P.hoyMes) + ') tiene ventas hasta hoy, ' + P.dia + '/' + P.hoyMes.slice(5, 7);
    const varios = P.a.meses.length + P.b.meses.length > 2;
    if (P.cortadoOtro) {
      // Un mes contra el mismo mes del año anterior, cortado: lo dice el título, sin aviso (como antes).
      if (P.modo === 'libre' || varios) out.push(hasta + ', y se compara con ' + nombre(P.cortadoOtro) + ' hasta el mismo día' + (varios ? '; los otros meses van completos.' : '.'));
    } else if (P.par !== P.hoyMes) {
      out.push(hasta + '; ' + (varios ? 'los otros meses van completos' : nombre(P.par) + ' va completo') + (P.mismoDia ? '.' : '. Para cortar' + (varios ? ' ' + nombre(P.par) : 'lo') + ' al mismo día, tildá "Comparar hasta el día ' + P.dia + '".'));
    }
  }
  if (P.a.meses.length !== P.b.meses.length)
    out.push('Los períodos tienen distinta cantidad de meses (' + P.a.meses.length + ' y ' + P.b.meses.length + '): los totales no se comparan directo; el precio promedio, el drop y la facturación promedio sí.');
  return out;
}

// 22/12/2026 (pedido del usuario: "revisá el comparativo para que no salga ese aviso"): la consulta es
// comparativo_datos_meses. Los meses cerrados salen de un resumen ya sumado por mes y solo el mes en
// curso y los meses cortados se suman día por día; da los mismos números que comparativo_datos_rangos,
// que sumaba todo por día y con 12 meses pasaba los 3 s que da la base con la clave pública. Además la
// función tiene su propio límite de 8 s. Si igual se corta y queda tiempo, se reintenta una vez.
// 10/12/2026: Netlify corta la función a los 10 s y contesta un 504 pelado ("Error 504" en pantalla,
// sin explicación). Por eso la consulta tiene un tope: lo que quede hasta los ~9 s desde que entró el
// pedido; si se pasa, se corta acá y se contesta el aviso de "menos meses".
async function datosRangos(cuerpo, limite) {
  const key = process.env.MANUAL_SERVICE_ROLE || MAN_KEY;
  const llamar = async () => {
    const queda = limite - Date.now();
    if (queda < 800) return { r: { ok: false, status: 504 }, d: { code: '57014' } };
    const ac = new AbortController();
    const reloj = setTimeout(() => ac.abort(), queda);
    try {
      const r = await fetch(MAN_URL + '/rest/v1/rpc/comparativo_datos_meses', { signal: ac.signal,
        method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      return { r, d: await r.json().catch(() => null) };
    } catch (e) {
      return { r: { ok: false, status: 504 }, d: { code: '57014' } };
    } finally { clearTimeout(reloj); }
  };
  let x = await llamar();
  if (!x.r.ok && x.d && x.d.code === '57014' && limite - Date.now() > 3500) x = await llamar();
  return x;
}

// 21/12/2026 (pedido del usuario: "este año contra el año pasado... cuando marco los 12 meses en ambos años
// no carga, dice que es mucha info"). La base corta a los 3 s con la clave pública y 12 contra 12 en una
// sola consulta los pasaba. Ahora un pedido grande va en dos consultas, una por período y una después de
// la otra (probadas a la vez, se pisaban: la base es chica y las dos pasaban los 3 s).
// Lo que devuelve la RPC de un período no depende del otro (el factor de impuestos, los clientes con
// compra y los totales son de cada período), así que juntar las dos da lo mismo que una sola consulta.
// El nombre de cada fila sale del período más nuevo (b), como la RPC, que toma la última descripción.
function juntarPeriodos(da, db) {
  const filas = new Map();
  (db.filas || []).forEach(f => filas.set(f.k, { k: f.k, n: f.n, ua: 0, ma: 0, ub: f.ub, mb: f.mb }));
  (da.filas || []).forEach(f => {
    const x = filas.get(f.k);
    if (x) { x.ua = f.ua; x.ma = f.ma; if (x.n == null) x.n = f.n; }
    else filas.set(f.k, { k: f.k, n: f.n, ua: f.ua, ma: f.ma, ub: 0, mb: 0 });
  });
  const unir = (x, y) => [...new Set([...(x || []), ...(y || [])])].sort();
  return {
    resumen: { a: (da.resumen || {}).a || null, b: (db.resumen || {}).b || null },
    filas: [...filas.values()].sort((x, y) => (y.mb - x.mb) || (y.ma - x.ma)),
    proveedores: unir(da.proveedores, db.proveedores),
    vendedores: unir(da.vendedores, db.vendedores),
  };
}

// Lo que ya se calculó queda 10 minutos en memoria: si un pedido grande se corta en el segundo período,
// al reintentar el primero ya está y el segundo tiene todo el tiempo para él.
const RANGOS_GUARDADOS = new Map();
async function datosRangosGuardados(cuerpo, limite) {
  const clave = JSON.stringify(cuerpo);
  const c = RANGOS_GUARDADOS.get(clave);
  if (c && Date.now() - c.t < 10 * 60e3) return { r: { ok: true, status: 200 }, d: c.d };
  const x = await datosRangos(cuerpo, limite);
  if (x.r.ok && x.d) {
    RANGOS_GUARDADOS.set(clave, { t: Date.now(), d: x.d });
    if (RANGOS_GUARDADOS.size > 40) RANGOS_GUARDADOS.delete(RANGOS_GUARDADOS.keys().next().value);
  }
  return x;
}
const diasDe = R => R.reduce((s, x) => s + Math.round((Date.parse(x.hasta) - Date.parse(x.desde)) / 864e5) + 1, 0);

exports.handler = async (event) => {
  const limite = Date.now() + 9000;   // ver datosRangos
  try {
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión.' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión.' });
    const user = await uRes.json();
    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,es_supervisor', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await pRes.json()) || [])[0] || {};
    if (!perfil.es_supervisor && !PUEDEN.includes(String(perfil.rol || '').toLowerCase()) && !miraDireccion(user.email)) return json(403, { error: 'El Comparativo es para supervisores, Dirección y Trade Marketing.' });

    const q = event.queryStringParameters || {};
    const hoyAR = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const modo = MODOS.includes(q.modo) ? q.modo : 'proveedor';
    let P;
    try { P = periodos(q, hoyAR); } catch (e) { return json(e.status || 400, { error: e.message }); }
    const avisos = avisosDe(P);

    // Los clientes no dependen de la fuente: se piden a la vez (10/12/2026, antes esperaban a la fuente
    // y en un arranque en frío sumaban segundos).
    const cliP = guardado('clientes', 30 * 60e3, clientes);
    cliP.catch(() => {});   // si falla la fuente antes, que no quede un rechazo suelto
    // Presentaciones 750/700: se piden ya y se esperan recién al armar las filas (no rechaza nunca).
    const presP = modo === 'articulo' ? presentacionesSeguras() : Promise.resolve(null);
    // La inflación se pide ya y se espera recién al contestar (22/12/2026): cuando INDEC no responde
    // (tope 2,5 s) la consulta de ventas no arranca más tarde por eso. No rechaza nunca.
    const ipcP = inflacionSegura();
    const src = await guardado('fuente', 30 * 60e3, fuente);
    const [vend, cli] = await Promise.all([
      guardado('vendedores', 30 * 60e3, () => vendedores(src)),
      cliP,
    ]);
    const excluidos = new Set(src.excluidos);

    // ── Filtros ──
    // Vendedor, equipo, tipo de cliente y provincia con varios valores a la vez (01/12/2026, pedido
    // del usuario: "comparar entre más de un vendedor, entre equipos, entre tipo de cliente y entre
    // provincias... que se puedan mezclar"). Dentro de un filtro se suma lo elegido; entre filtros
    // distintos se cruzan (equipo ON + tipo Bares = lo que ON les vendió a los bares).
    // vend=025,039 (códigos, con coma); equipo, tipo y prov con "|" (son nombres: ON|OFF, Bares|Disco).
    // Un solo valor, como antes, sigue andando.
    const lista = (txt, sep) => [...new Set(String(txt || '').split(sep).map(s => s.trim()).filter(Boolean))];
    const vendSel = new Set(lista(q.vend, ',').map(cod3));
    const eqSel = new Set(lista(q.equipo, '|'));
    const provSel = new Set(lista(q.prov, '|'));
    const tipoSel = new Set(lista(q.tipo, '|'));
    let incl = null;
    const filtVend = vend.filter(v => !excluidos.has(v.codigo)
      && (!vendSel.size || vendSel.has(v.codigo))
      && (!eqSel.size || eqSel.has(v.equipo))
      && (!provSel.size || provSel.has(v.provincia)));
    if (vendSel.size || eqSel.size || provSel.size) incl = filtVend.map(v => v.codigo).concat(['__ninguno__']);
    // Tipo de producto: uno o varios, separados por coma (20/11/2026: "f1=01,02" = Vinos y Spirits).
    const f1Pedidos = [...new Set(String(q.f1 || '').split(',').map(s => s.trim()).filter(k => FAMILIA1[k]))];
    const f1 = f1Pedidos.length ? f1Pedidos : Object.keys(FAMILIA1);
    let f2 = null;
    if (q.f2 && /^\d{4}$/.test(q.f2)) f2 = [q.f2];
    if (q.penaflor === '1') {
      const nombres = new Set(src.penaflor.map(norm));
      const cods = Object.keys(FAMILIA2).filter(k => nombres.has(norm(FAMILIA2[k])));
      f2 = f2 ? f2.filter(k => cods.includes(k)) : cods;
      if (!f2.length) f2 = ['__ninguno__'];
    }
    const f3 = q.f3 && /^\d{6}$/.test(q.f3) ? [q.f3] : null;
    let clientesFiltro = null;
    // Tipo de cliente: los clientes de los tipos elegidos (la RPC los cruza con una tabla hash desde el
    // 01/12/2026: antes, con muchos clientes, tardaba 10 s y la base la cortaba).
    if (tipoSel.size) {
      clientesFiltro = Object.keys(cli.tipo).filter(k => tipoSel.has(cli.tipo[k]));
      if (!clientesFiltro.length) clientesFiltro = ['__ninguno__'];
    }

    // Hasta unos 6 meses entre los dos períodos, una sola consulta; más, una por período (ver juntarPeriodos).
    const comun = { p_modo: modo === 'equipo' ? 'vendedor' : modo, p_f1: f1, p_f2: f2, p_f3: f3, p_vend_incl: incl, p_vend_excl: [...excluidos], p_clientes: clientesFiltro };
    const desde = R => R.map(x => x.desde), hasta = R => R.map(x => x.hasta);
    let r, d;
    if (diasDe(P.a.rangos) + diasDe(P.b.rangos) <= 186) {
      ({ r, d } = await datosRangosGuardados({ ...comun, p_a_desde: desde(P.a.rangos), p_a_hasta: hasta(P.a.rangos),
        p_b_desde: desde(P.b.rangos), p_b_hasta: hasta(P.b.rangos) }, limite));
    } else {
      const xa = await datosRangosGuardados({ ...comun, p_a_desde: desde(P.a.rangos), p_a_hasta: hasta(P.a.rangos), p_b_desde: [], p_b_hasta: [] }, limite);
      const xb = xa.r.ok && xa.d ? await datosRangosGuardados({ ...comun, p_a_desde: [], p_a_hasta: [], p_b_desde: desde(P.b.rangos), p_b_hasta: hasta(P.b.rangos) }, limite) : xa;
      ({ r, d } = !(xa.r.ok && xa.d) ? xa : !(xb.r.ok && xb.d) ? xb : { r: xb.r, d: juntarPeriodos(xa.d, xb.d) });
    }
    if (!r.ok && d && d.code === '57014') return json(504, { error: 'La base de ventas está ocupada y no llegó a calcular. Volvé a intentar en unos segundos.' });
    if (!r.ok || !d) return json(502, { error: 'No se pudieron leer las ventas (' + r.status + ').' });

    // Nombres que la base no tiene: proveedor (Familia 2) y clientes que no están en el Manual.
    // Proveedor nuevo que no está en _familia2.js (22/12/2026: "Proveedor 0113" = Federico de Alvear,
    // nuevo en diciembre): en vez del código, los nombres de sus familias en CUBO
    // ("Federico de Alvear · Pascual Toso Alta") hasta que se lo sume a la lista con su nombre.
    const sinNombre = [...new Set((d.proveedores || []).concat(modo === 'proveedor' ? (d.filas || []).map(f => f.k) : []))]
      .filter(k => /^\d{4}$/.test(k) && !FAMILIA2[k]);
    const nomNuevo = sinNombre.length ? await guardado('prov-nuevos:' + sinNombre.sort().join(','), 6 * 3600e3, () => nombresDeCubo(sinNombre)).catch(() => ({})) : {};
    const nomProv = k => FAMILIA2[k] || nomNuevo[k] || ('Proveedor ' + k);
    const vendPorCod = {};
    vend.forEach(v => { vendPorCod[v.codigo] = v; });
    let filas = (d.filas || []).map(f => {
      let n = f.n;
      if (modo === 'vendedor' || modo === 'equipo') {
        // k = código del vendedor; t = su equipo (se ve debajo del nombre).
        const c = f.k ? cod3(f.k) : '', v = vendPorCod[c];
        return { k: c, n: v ? v.nombre : (c ? 'Vendedor ' + c : 'Sin vendedor'), t: (v && v.equipo) || null, ua: f.ua, ma: f.ma, ub: f.ub, mb: f.mb };
      }
      if (modo === 'proveedor') n = nomProv(f.k);
      else if (modo === 'clientes' && !n) n = cli.nombre[f.k] || ('Cliente ' + f.k);
      else if (!n) n = f.k;
      const out = { k: f.k, n, ua: f.ua, ma: f.ma, ub: f.ub, mb: f.mb };
      if (modo === 'clientes') out.t = cli.tipo[f.k] || null;
      return out;
    });
    // 750 y 700 ml en una sola fila "… x 750/700ml" (21/12/2026, ver unirPresentaciones).
    if (modo === 'articulo') filas = unirPresentaciones(filas, await presP);
    // Equipos: la suma de sus vendedores; el que no tiene equipo en Presupuesto Ventas va a "Sin equipo"
    // (k vacío: no se puede tocar para abrirlo, porque no hay filtro para eso).
    if (modo === 'equipo') {
      const eq = {};
      filas.forEach(f => {
        const k = f.t || '';
        const e = eq[k] || (eq[k] = { k, n: k || 'Sin equipo', vendedores: 0, ua: 0, ma: 0, ub: 0, mb: 0 });
        e.vendedores++; e.ua += f.ua; e.ma += f.ma; e.ub += f.ub; e.mb += f.mb;
      });
      filas = Object.values(eq).map(e => ({ ...e, t: e.vendedores === 1 ? '1 vendedor' : e.vendedores + ' vendedores' }));
    }

    const ipc = await ipcP;
    const conVentas = new Set((d.vendedores || []).map(cod3));
    const tipos = [...new Set(Object.values(cli.tipo))].sort((a, b) => a.localeCompare(b));
    return json(200, {
      mes: P.b.meses[P.b.meses.length - 1], modo, hoy: hoyAR,
      // comp: 'anio' = contra los mismos meses del año anterior; 'libre' = contra los meses de "contra".
      comp: P.modo, meses: P.elegidos, contra: P.contra, a: P.a, b: P.b,
      mismo_dia: P.mismoDia, con_mes_en_curso: P.conMesEnCurso, dia: P.dia,
      parcial: !!(P.a.parcial || P.b.parcial),
      resumen: d.resumen || {},
      filas,
      inflacion: ipc ? { mes: ipc.mes, interanual: ipc.interanual, fuente: ipc.fuente } : null,
      inflacion_periodos: inflacionEntre(ipc, P.a.meses, P.b.meses),
      inflacion_acumulada: inflacionAcumulada(ipc, P.b.meses),
      filtros: {
        vendedores: vend.filter(v => !excluidos.has(v.codigo) && conVentas.has(v.codigo)).sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map(v => ({ codigo: v.codigo, nombre: v.nombre, equipo: v.equipo, provincia: v.provincia })),
        equipos: EQUIPOS,
        provincias: [...new Set(vend.filter(v => !excluidos.has(v.codigo) && v.provincia).map(v => v.provincia))].sort(),
        tipos,
        familias1: Object.keys(FAMILIA1).map(k => ({ codigo: k, nombre: FAMILIA1[k] })),
        proveedores: (d.proveedores || []).map(k => ({ codigo: k, nombre: nomProv(k) })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
        // Todos los meses con ventas cargadas, de enero de 2025 al mes en curso.
        meses: (() => { const out = []; for (let i = idxMes(MES_MIN); i <= idxMes(P.hoyMes); i++) out.push(Math.floor(i / 12) + '-' + p2(i % 12 + 1)); return out; })(),
      },
      avisos,
    });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

module.exports.handler = require('./_errores').conErrores('comparativo', module.exports.handler);
