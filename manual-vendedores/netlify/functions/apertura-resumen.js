// ============================================================
//  GrandBar Hub · Function · apertura-resumen  (14/12/2026)
//  "Resumen apertura": la hoja "Resumen Gerencia" del archivo
//  "Apertura Presupuesto.xlsx" que Administración (grandbarmdz@) deja en Drive.
//  Es OTRA cosa que apertura-presupuesto.js (el tablero de botellas que se arma
//  con las ventas de CUBO): esto muestra el archivo de Seba tal cual.
//
//  Reglas del usuario:
//   · Se lee SOLO la hoja "Resumen Gerencia". No se recalcula nada: los números
//     son los que calcula la hoja (Google abre el archivo y devuelve el resultado
//     de cada fórmula; el .xlsx viene sin resultados guardados).
//   · Filas desde el encabezado "Bloque"; se saltean las que tienen Clave vacía y
//     las columnas auxiliares R, S y T.
//   · Arriba: B2 (mes de los objetivos), B3 (meses del historial), B4 (mes de la
//     tabla de margen) y B5 (control de coincidencia). Si B5 no dice que todos
//     coinciden, la pantalla avisa eso primero y no muestra el resto.
//   · "Fecha de actualización": la fecha en que se guardó el archivo (está adentro
//     del .xlsx, docProps/core.xml). Si no la tuviera, la de Drive.
//
//  Acceso: solo siete personas, por mail (pedido del usuario; Juan Pablo desde el 15/12/2026). Se valida acá; el
//  menú de cada panel solo lo muestra a ellos.
//
//  GET                → { archivo, actualizado, fuente_fecha, meta, control_ok, filas }
//  GET ?descargar=1   → el .xlsx completo (pasa por acá para no dar el link)
//
//  Administración sube el archivo de nuevo cada vez (Drive le da otro ID y el
//  viejo va a la papelera). Por eso el ID se busca en la carpeta por el nombre
//  (vista pública de la carpeta); ARCHIVO_ID queda solo de respaldo.
//
//  14/12 (tarde): la hoja suma U (vendido del mes), V (% avance vs objetivo),
//  W (falta, botellas) y X (avance del calendario) para el "Pantallazo del mes".
// ============================================================
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const { fechaGuardado } = require('./_xlsx-hoja');

const CARPETA_ID = '1MHTM9e2jDC52XibY9UYllvjhniCQc_OR';  // carpeta de Drive de grandbarmdz@ (compartida por link)
let ARCHIVO_ID = '1fCfYIFTgrFSPdJvi8--cR8w-EPliiGte';     // respaldo: el último conocido (14/12 13:42)
const NOMBRE = 'Apertura Presupuesto.xlsx';
const HOJA = 'Resumen Gerencia';

// Los seis que lo ven (14/12/2026). La misma lista está en assets/apertura-acceso.js (menús).
const ACCESO = [
  'fmalanca@grandbar.com.ar',        // Fernando Malanca (Dirección)
  'sbertoldi@grandbar.com.ar',       // Sebastián Bertoldi (equipo-panel)
  'jmollar@grandbar.com.ar',         // Juan Pablo Mollar (supervisor ON)
  'dsebastianelli@grandbar.com.ar',  // Diego Sebastianelli (supervisor OFF)
  'mjuarez@grandbar.com.ar',         // Martín Juárez (supervisor San Luis)
  'compras@grandbar.com.ar',         // Luciana Buenanueva
  'jpsepulveda@grandbar.com.ar',     // Juan Pablo Sepúlveda (Trade Marketing, 15/12/2026)
];

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const gviz = () => 'https://docs.google.com/spreadsheets/d/' + ARCHIVO_ID + '/gviz/tq?tqx=out:json&headers=0&sheet=' + encodeURIComponent(HOJA);
const descarga = () => 'https://drive.usercontent.google.com/download?id=' + ARCHIVO_ID + '&export=download&confirm=t';

// Columnas A..Q de la tabla (R, S y T son auxiliares y no se leen) y U..X (avance).
const COLS = ['bloque', 'equipo', 'clave', 'familia', 'objetivo', 'historial', 'crecimiento', 'precio',
  'fact', 'mc_pct', 'mc', 'mc_pct_hist', 'dif_mc_pp', 'cobertura', 'orden', 'pct_equipo', 'alerta'];
const COLS_AV = { 20: 'vendido', 21: 'avance', 22: 'falta', 23: 'calendario' };

// Busca el ID actual del archivo en la carpeta (por nombre). Si no puede, usa el de respaldo.
async function idActual() {
  try {
    const r = await conTiempo('https://drive.google.com/embeddedfolderview?id=' + CARPETA_ID, {}, 8000);
    if (!r.ok) return ARCHIVO_ID;
    const h = await r.text();
    const re = /file\/d\/([\w-]+)\/view[^"]*"[\s\S]*?flip-entry-title">([^<]*)</g;
    let m;
    while ((m = re.exec(h))) {
      if (m[2].trim().toLowerCase() === NOMBRE.toLowerCase()) { ARCHIVO_ID = m[1]; break; }
    }
  } catch (e) {}
  return ARCHIVO_ID;
}

const txt = (c) => (c && c.v != null && String(c.v).trim() !== '') ? String(c.v).trim() : null;
// Valor de una celda: el número tal cual o el texto tal cual ("s/d", "sin detalle"); null si está vacía.
function valor(c) {
  if (!c) return null;
  if (typeof c.v === 'number') return c.v;
  if (c.v != null && String(c.v).trim() !== '') return String(c.v).trim();
  if (c.f != null && String(c.f).trim() !== '') return String(c.f).trim();
  return null;
}

async function conTiempo(url, opts, ms) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, Object.assign({ redirect: 'follow', signal: ctrl.signal }, opts || {})); }
  finally { clearTimeout(t); }
}

async function leerHoja() {
  const r = await conTiempo(gviz(), {}, 15000);
  if (!r.ok) throw new Error('Google no devolvió la hoja (respondió ' + r.status + ').');
  const t = await r.text();
  const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  if (j.status !== 'ok' || !j.table) throw new Error('No se pudo leer la hoja "' + HOJA + '".');
  const rows = j.table.rows.map(r => r.c || []);

  // B2..B5 por su rótulo en la columna A (Google saltea filas vacías, así que no se cuenta la posición).
  const buscar = (re, pos) => {
    const r = rows.find(x => re.test(txt(x[0]) || ''));
    return r ? txt(r[1]) : (rows[pos] ? txt(rows[pos][1]) : null);
  };
  const meta = {
    mes_objetivos: buscar(/^mes de los objetivos/i, 1),
    meses_historial: buscar(/^meses base del historial/i, 2),
    mes_margen: buscar(/^mes de la tabla de margen/i, 3),
    control: buscar(/^control de coincidencia/i, 4),
  };

  const iCab = rows.findIndex(x => /^bloque$/i.test(txt(x[0]) || ''));
  if (iCab < 0) throw new Error('La hoja no tiene la fila de encabezado "Bloque".');
  const filas = [];
  rows.slice(iCab + 1).forEach(x => {
    if (!txt(x[2])) return;                         // Clave vacía: se ignora
    const f = {};
    COLS.forEach((k, i) => { f[k] = valor(x[i]); });
    Object.keys(COLS_AV).forEach(i => { f[COLS_AV[i]] = valor(x[i]); });
    f.bloque = f.bloque ? String(f.bloque).toUpperCase() : null;
    filas.push(f);
  });
  return { meta, filas };
}

// "✔ TODOS LOS EQUIPOS: COINCIDE" = bien. Cualquier otra cosa (o "NO COINCIDE") = aviso.
const controlOk = (s) => !!s && /todos/i.test(s) && /coincide/i.test(s) && !/no\s+coincide/i.test(s);

async function quien(event) {
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: json(401, { error: 'Sin sesión.' }) };
  const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
  if (!uRes.ok) return { error: json(401, { error: 'Se venció la sesión.' }) };
  const user = await uRes.json();
  const mail = String(user.email || '').trim().toLowerCase();
  if (!ACCESO.includes(mail)) return { error: json(403, { error: 'No tenés acceso a Resumen apertura.' }) };
  return { mail };
}

exports.handler = async (event) => {
  try {
    const q = await quien(event);
    if (q.error) return q.error;
    const p = event.queryStringParameters || {};
    await idActual();

    if (p.descargar) {
      const r = await conTiempo(descarga(), {}, 20000);
      if (!r.ok) return json(502, { error: 'No se pudo bajar el archivo de Drive (respondió ' + r.status + ').' });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 4.5 * 1024 * 1024) return json(413, { error: 'El archivo pesa demasiado para bajarlo desde el Portal.' });
      return {
        statusCode: 200, isBase64Encoded: true, body: buf.toString('base64'),
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="' + NOMBRE + '"',
          'Cache-Control': 'no-store',
        },
      };
    }

    // La hoja (Google) y el archivo (para la fecha de guardado) se piden juntos.
    const [hoja, arch] = await Promise.all([
      leerHoja(),
      conTiempo(descarga(), {}, 15000).then(async r => {
        if (!r.ok) return { error: 'HTTP ' + r.status };
        const drive = r.headers.get('last-modified');
        let guardado = null;
        try { guardado = fechaGuardado(Buffer.from(await r.arrayBuffer())); } catch (e) {}
        return { guardado, drive: drive ? new Date(drive).toISOString() : null };
      }).catch(e => ({ error: (e && e.message) || 'no se pudo leer' })),
    ]);

    const ok = controlOk(hoja.meta.control);
    return json(200, {
      archivo: NOMBRE,
      actualizado: arch.guardado || arch.drive || null,
      fuente_fecha: arch.guardado ? 'archivo' : (arch.drive ? 'drive' : null),
      meta: hoja.meta,
      control_ok: ok,
      filas: ok ? hoja.filas : [],                 // si el control no coincide, no se manda el resto
    });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};

// Estado del sistema: los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('apertura-resumen', module.exports.handler);
