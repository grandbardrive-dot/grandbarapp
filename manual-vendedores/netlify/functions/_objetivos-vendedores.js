// ============================================================
//  Objetivos de Administración en Drive (carpeta SHARE), 18/11/2026.
//  Los usan avance-vendedor (Inicio del vendedor) y reporte-diario.
//  (El "_" evita que Netlify lo publique como función.)
//
//   · "Presupuesto Ventas.xlsx": una fila por vendedor con "VINOS Objetivo" y
//     "SPIRITS Objetivo" (botellas del mes). Las filas en MAYÚSCULAS son los subtotales
//     de cada equipo (EQUIPO ON, EQUIPO OFF, MAYORISTA MDZ, EQUIPO SL, MAYORISTA SL) y
//     la última es TOTAL: de ahí sale el orden y los equipos del reporte diario.
//     La planilla trae el nombre, no el código: se cruza con el nombre del Manual.
//   · "Objetivo CCC.xlsx": objetivo de clientes con compra, por número de vendedor.
//  Las dos se leen por gviz (están compartidas por link). Si suben uno nuevo (otro link), cambiar acá.
//  01/12/2026: "Objetivo CCC" pasó a tener una hoja por mes ("11-Noviembre-2026"); cada mes
//  lee la suya (ver hojaParaMes). "Presupuesto Ventas" todavía tiene una sola hoja, que vale
//  para el mes en curso; si también la pasan a hojas por mes, funciona igual.
//  02/12/2026: "Clientes activos.xlsx" (Sebastián, una hoja por mes desde septiembre) da los
//  clientes activos de los meses cerrados del Reporte diario (leerActivosMes).
// ============================================================
const PRESUPUESTO = '10aWYQdhuoZLM9lrhTJdkTwQcia-dClez';   // SHARE / Presupuesto Ventas.xlsx
const OBJ_CLIENTES = '1Ej_ckOWLEEGVZJKi3TaDItrOkzXOL6YU';  // SHARE / Objetivo CCC.xlsx (clientes con compra)
const CLIENTES_ACTIVOS = '1uGxjVWiwTOl8h9fs3KPlBwfvmdCKcCkf';  // SHARE / Clientes activos.xlsx (una hoja por mes)

const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const cod3 = c => { const s = String(c == null ? '' : c).trim(); return /^\d+$/.test(s) ? s.padStart(3, '0') : s; };
const entero = s => { const t = String(s == null ? '' : s).replace(/[^\d-]/g, ''); const n = parseInt(t, 10); return isNaN(n) ? null : n; };

// Filas de la planilla que no son personas: se buscan por código, no por nombre.
const ALIAS = { 'mayorista mza': '014', 'mayor distribucion': '031', 'mayorista san luis': '008', 'mayorista': '032' };

function lev(a, b) {
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// ¿El nombre de la planilla es este vendedor? "Carolina Hiluani" = "Carolina Heluani",
// "Angela Lauritto" = "Angela Laurito", "Jonathan Guique" = "Jonathan Guigue",
// "Emiliano Lopez" = "E. López" (inicial, 18/11/2026): mismo comienzo de nombre (o la
// inicial) y apellido con 2 letras de diferencia como mucho.
function esElMismo(planilla, vendedor) {
  const a = norm(planilla).split(' '), b = norm(vendedor).split(' ');
  if (!a[0] || !b[0]) return false;
  if (norm(planilla) === norm(vendedor)) return true;
  const apA = a[a.length - 1], apB = b[b.length - 1];
  const nombre = a[0].slice(0, 3) === b[0].slice(0, 3)
    || (b[0].length === 1 && a[0][0] === b[0]) || (a[0].length === 1 && b[0][0] === a[0]);
  return nombre && a.length > 1 && b.length > 1 && apA.length > 3 && lev(apA, apB) <= 2;
}

// CSV de gviz → filas. Una celda entre comillas puede tener saltos de línea adentro
// (02/12/2026: "Le Pain Quotidien" en Clientes activos): antes se cortaba la fila por
// renglones y ese cliente se perdía. Los renglones en blanco se saltean, como antes.
function csv(t) {
  const s = String(t || '').replace(/\r/g, '');
  const filas = [];
  let fila = [], cur = '', q = false, hay = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') { q = true; hay = true; }
    else if (ch === ',') { fila.push(cur); cur = ''; hay = true; }
    else if (ch === '\n') { fila.push(cur); if (hay) filas.push(fila); fila = []; cur = ''; hay = false; }
    else { cur += ch; if (ch.trim()) hay = true; }
  }
  fila.push(cur); if (hay) filas.push(fila);
  return filas;
}

async function hoja(id, nombreHoja) {
  const r = await fetch('https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:csv' + (nombreHoja ? '&sheet=' + encodeURIComponent(nombreHoja) : ''), { redirect: 'follow' });
  if (!r.ok) throw new Error('Drive respondió ' + r.status);
  return csv(await r.text());
}

// ---------- Una hoja por mes (01/12/2026) ----------
// Sebastián pasó "Objetivo CCC" a una hoja por mes ("09-Septiembre-2026", "10-Octubre-2026"…).
// gviz sin nombre de hoja, o con un nombre que no existe, devuelve la PRIMERA hoja sin avisar
// (septiembre): por eso primero se bajan los nombres reales de las hojas (xl/workbook.xml del
// .xlsx) y se pide la del mes. Si una planilla no tiene hojas por mes, su única hoja vale para
// el mes en curso, como antes.
const zlib = require('zlib');
const MESES_N = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesActualAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);

// Nombres de las hojas de un .xlsx (Buffer), en orden: se lee xl/workbook.xml del zip.
function hojasXlsx(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('el archivo no es un Excel');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const ln = buf.readUInt16LE(p + 28), lx = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + ln) === 'xl/workbook.xml') {
      const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const crudo = buf.subarray(ini, ini + tam);
      const xml = (metodo === 8 ? zlib.inflateRawSync(crudo) : crudo).toString('utf8');
      return [...xml.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map(m => m[1]
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    }
    p += 46 + ln + lx + lc;
  }
  throw new Error('el Excel no tiene hojas');
}

// Hojas de un archivo de Drive compartido por link (se guardan 10 minutos).
const _hojas = {};
async function hojasDe(id) {
  const c = _hojas[id];
  if (c && Date.now() - c.t < 10 * 60 * 1000) return c.hojas;
  const r = await fetch('https://drive.google.com/uc?export=download&id=' + id, { redirect: 'follow' });
  if (!r.ok) throw new Error('Drive respondió ' + r.status + ' al bajar el archivo');
  const hojas = hojasXlsx(Buffer.from(await r.arrayBuffer()));
  _hojas[id] = { t: Date.now(), hojas };
  return hojas;
}

// ¿Esta hoja es de un mes? Devuelve 'AAAA-MM' o null. Acepta "11-Noviembre-2026",
// "Noviembre 2026", "11-2026"… (número o nombre del mes, y el año).
function mesDeHoja(nombre) {
  const t = norm(nombre);
  const anio = (t.match(/\b(20\d\d)\b/) || [])[1];
  if (!anio) return null;
  const palabras = t.split(' ');
  let m = MESES_N.findIndex(x => palabras.includes(x)) + 1;
  if (!m && palabras.includes('setiembre')) m = 9;
  if (!m) { const x = t.match(/^(\d{1,2})\b/); if (x && +x[1] >= 1 && +x[1] <= 12) m = +x[1]; }
  return m ? anio + '-' + String(m).padStart(2, '0') : null;
}

// Hoja a leer de una planilla para el mes 'AAAA-MM':
//  · con hojas por mes → la de ese mes, o null si todavía no está;
//  · sin hojas por mes → `unica` (o la primera) solo si es el mes en curso; si no, null.
async function hojaParaMes(id, mes, unica) {
  const hojas = await hojasDe(id);
  const porMes = hojas.filter(h => mesDeHoja(h));
  if (porMes.length) return porMes.find(h => mesDeHoja(h) === mes) || null;
  if (mes !== mesActualAR()) return null;
  return unica && hojas.includes(unica) ? unica : hojas[0];
}

// Fila en MAYÚSCULAS = subtotal de un equipo (o TOTAL).
const esGrupo = s => { const t = String(s || '').trim(); return /[A-Z]/.test(t) && t === t.toUpperCase(); };

// Presupuesto Ventas de un mes 'AAAA-MM' (por defecto el en curso), en el orden de la planilla:
// [{ nombre, vinos, spirits, grupo }], o null si la planilla no tiene ese mes.
async function leerPresupuestoMes(mes) {
  const nombre = await hojaParaMes(PRESUPUESTO, mes || mesActualAR(), 'Presupuesto');
  return nombre ? leerPresupuestoHoja(nombre) : null;
}

// Presupuesto Ventas vigente (equipos y orden; lo usan también Apertura y el Comparativo):
// el del mes en curso o, si todavía no está, el último mes cargado. Siempre devuelve filas.
async function leerPresupuesto() {
  // Si no se pueden leer los nombres de las hojas, error: pedir una que no existe devuelve la
  // primera (septiembre) sin avisar, y salían objetivos de otro mes (28/12/2026).
  const hojas = await hojasDe(PRESUPUESTO);
  const actual = mesActualAR();
  const porMes = hojas.filter(h => mesDeHoja(h) && mesDeHoja(h) <= actual).sort((a, b) => mesDeHoja(b).localeCompare(mesDeHoja(a)));
  return leerPresupuestoHoja(porMes[0] || (hojas.includes('Presupuesto') ? 'Presupuesto' : hojas[0]));
}

// Equipos del presupuesto (01/12/2026). El formato nuevo de "Presupuesto Ventas" (una hoja por
// mes con "Cod Vendedor", "Obj. Vinos" y "Obj. Spirits") ya no trae las filas de subtotal
// (EQUIPO ON, EQUIPO OFF…), que eran las que decían el equipo de cada vendedor. Hasta que la
// planilla vuelva a decirlo, los equipos son los de la última planilla que los traía
// (noviembre de 2026), en su mismo orden. Si cambia un equipo o entra alguien, cambiar acá.
// Lo usan el Reporte diario, Apertura Presupuesto y el Comparativo/Diagnóstico.
const EQUIPOS_PRESUPUESTO = [
  { nombre: 'EQUIPO ON', codigos: ['025', '039', '007', '005', '029'] },
  { nombre: 'EQUIPO OFF', codigos: ['011', '027', '015', '024', '047'] },
  { nombre: 'MAYORISTA MDZ', codigos: ['014', '031'] },
  { nombre: 'EQUIPO SL', codigos: ['006', '041', '017', '010', '043'] },
  { nombre: 'MAYORISTA SL', codigos: ['008', '032'] },
];

// Filas de una hoja de Presupuesto Ventas, en el formato de siempre:
// [{ nombre, codigo, vinos, spirits, grupo }], con una fila grupo:true (en MAYÚSCULAS) que cierra
// cada equipo. Acepta los dos formatos de la planilla:
//  · viejo: VENDEDOR | … | VINOS Objetivo | … | SPIRITS Objetivo, con filas de subtotal por equipo;
//  · nuevo (01/12/2026): (vacía) | Vendedor | Cod Vendedor | Obj. Vinos | Obj. Spirits, sin
//    subtotales: los equipos salen de EQUIPOS_PRESUPUESTO. Quien no está en ningún equipo entra
//    al final (el reporte lo muestra en "OTROS") solo si tiene objetivo; con 0 y 0 (Fernando,
//    Atamisque) queda afuera, como cuando la planilla no los traía.
async function leerPresupuestoHoja(nombreHoja) {
  const f = await hoja(PRESUPUESTO, nombreHoja);
  const iCab = f.slice(0, 6).findIndex(r => r.map(norm).some(c => /vino/.test(c) && /\bobj/.test(c)));
  if (iCab < 0) throw new Error('No se encontraron las columnas de objetivo');
  const cab = f[iCab].map(norm);
  const filas = f.slice(iCab + 1);
  const iVin = cab.findIndex(c => /vino/.test(c) && /\bobj/.test(c));
  const iSpi = cab.findIndex(c => /spirit/.test(c) && /\bobj/.test(c));
  if (iSpi < 0) throw new Error('No se encontraron las columnas de objetivo');
  const iCod = cab.findIndex(c => /vendedor/.test(c) && /\b(cod|codigo|nro|num|numero)\b/.test(c));
  let iNom = cab.findIndex((c, i) => i !== iCod && /vendedor/.test(c));
  if (iNom < 0) iNom = 0;

  if (iCod < 0) {   // formato viejo
    return filas.filter(x => String(x[iNom] || '').trim()).map(x => ({
      nombre: String(x[iNom]).trim(), codigo: null, vinos: entero(x[iVin]), spirits: entero(x[iSpi]), grupo: esGrupo(x[iNom]),
    }));
  }

  const porCodigo = new Map();
  filas.forEach(x => {
    const codigo = cod3(x[iCod]);
    if (!/^\d+$/.test(codigo) || porCodigo.has(codigo)) return;
    porCodigo.set(codigo, { nombre: String(x[iNom] || '').trim().replace(/\s+/g, ' '), codigo, vinos: entero(x[iVin]), spirits: entero(x[iSpi]), grupo: false });
  });
  const out = [], usados = new Set();
  for (const eq of EQUIPOS_PRESUPUESTO) {
    const del = eq.codigos.filter(c => porCodigo.has(c)).map(c => porCodigo.get(c));
    if (!del.length) continue;
    del.forEach(x => { out.push(x); usados.add(x.codigo); });
    const suma = k => del.reduce((a, x) => a + (x[k] || 0), 0);
    out.push({ nombre: eq.nombre, codigo: null, vinos: suma('vinos'), spirits: suma('spirits'), grupo: true });
  }
  for (const x of porCodigo.values()) if (!usados.has(x.codigo) && ((x.vinos || 0) > 0 || (x.spirits || 0) > 0)) out.push(x);
  return out;
}

// ¿Esta fila del presupuesto es este vendedor?
const filaEs = (fila, codigo, nombre) => {
  if (fila.codigo) return cod3(fila.codigo) === cod3(codigo);
  const n = norm(fila.nombre); return ALIAS[n] ? ALIAS[n] === codigo : esElMismo(fila.nombre, nombre);
};

// Código del vendedor de una fila (null si no se encuentra). vendedores = [{ codigo, nombre }] del Manual.
function codigoDeFila(fila, vendedores) {
  if (fila.codigo) return cod3(fila.codigo);   // formato nuevo: la planilla trae el código
  const n = norm(fila.nombre);
  if (ALIAS[n]) return ALIAS[n];
  const v = vendedores.find(v => esElMismo(fila.nombre, v.nombre));
  return v ? cod3(v.codigo) : null;
}

// Objetivo CCC de un mes 'AAAA-MM' (por defecto el en curso): { '027': 85, ... }
// (0 = sin objetivo ese mes), o null si la planilla todavía no tiene la hoja de ese mes.
async function leerObjetivoCCC(mes) {
  const nombre = await hojaParaMes(OBJ_CLIENTES, mes || mesActualAR());
  if (!nombre) return null;
  const f = await hoja(OBJ_CLIENTES, nombre);
  const cab = (f.shift() || []).map(norm);
  const iCod = cab.findIndex(c => /vendedor/.test(c) && /(nro|num|cod)/.test(c));
  const iObj = cab.findIndex(c => /objetivo/.test(c));
  if (iCod < 0 || iObj < 0) throw new Error('No se encontraron las columnas de Objetivo CCC');
  const m = {};
  f.forEach(x => { const c = cod3(x[iCod]); if (c) m[c] = entero(x[iObj]); });
  return m;
}

// Lista de clientes activos de un mes 'AAAA-MM' según "Clientes activos.xlsx" (02/12/2026,
// pedido del usuario: "Sebastián subió el archivo con los clientes activos de los meses
// anteriores"). Cada hoja ("11-Noviembre-2026"…) es la lista de ese mes: "Cod. Cliente",
// "Cliente", "Razon social", "Tipo de cliente", "Nro vendedor", "Equipo"…
// Devuelve [{ codigo, nombre, razon_social, tipo, vendedor, equipo }] (un cliente por fila;
// vendedor null si la planilla dice "-" u OTROS), o null si el archivo no tiene ese mes.
async function leerListaActivosMes(mes) {
  const nombre = await hojaParaMes(CLIENTES_ACTIVOS, mes || mesActualAR());
  if (!nombre) return null;
  const f = await hoja(CLIENTES_ACTIVOS, nombre);
  const esNroVend = c => /vendedor/.test(c) && /\b(nro|num|numero|cod|codigo)\b/.test(c);
  const iCab = f.slice(0, 6).findIndex(r => r.map(norm).some(esNroVend));
  if (iCab < 0) throw new Error('No se encontró la columna "Nro vendedor" en Clientes activos');
  const cab = f[iCab].map(norm);
  const iVen = cab.findIndex(esNroVend);
  const iCli = cab.findIndex(c => /cliente/.test(c) && /\b(cod|codigo|nro)\b/.test(c));
  if (iCli < 0) throw new Error('No se encontró la columna "Cod. Cliente" en Clientes activos');
  const iNom = cab.findIndex(c => c === 'cliente');
  const iRs = cab.findIndex(c => /razon social/.test(c));
  const iTipo = cab.findIndex(c => /tipo/.test(c));
  const iEq = cab.findIndex(c => /equipo/.test(c));
  const t = (x, i) => { const s = i < 0 ? '' : String(x[i] == null ? '' : x[i]).trim().replace(/\s+/g, ' '); return s || null; };
  const porCodigo = new Map();
  f.slice(iCab + 1).forEach(x => {
    const codigo = String(x[iCli] || '').trim(), ven = cod3(x[iVen]);
    if (!codigo || porCodigo.has(codigo)) return;
    porCodigo.set(codigo, { codigo, nombre: t(x, iNom), razon_social: t(x, iRs), tipo: t(x, iTipo), vendedor: /^\d+$/.test(ven) ? ven : null, equipo: t(x, iEq) });
  });
  return [...porCodigo.values()];
}

// Clientes activos por vendedor de ese mes según el archivo: { '027': 94, ... }, o null si
// no tiene ese mes. Las filas sin número de vendedor no cuentan para nadie.
async function leerActivosMes(mes) {
  const lista = await leerListaActivosMes(mes);
  if (!lista) return null;
  const m = {};
  lista.forEach(c => { if (c.vendedor) m[c.vendedor] = (m[c.vendedor] || 0) + 1; });
  return m;
}

module.exports = { EQUIPOS_PRESUPUESTO, PRESUPUESTO, OBJ_CLIENTES, CLIENTES_ACTIVOS, norm, cod3, entero, ALIAS, esElMismo, csv, leerPresupuesto, leerPresupuestoMes, filaEs, codigoDeFila, leerObjetivoCCC, leerActivosMes, leerListaActivosMes, hojasDe, mesDeHoja, hojasXlsx };
