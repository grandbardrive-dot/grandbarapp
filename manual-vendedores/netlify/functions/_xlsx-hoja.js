// ============================================================
//  Fecha de guardado de un .xlsx (14/12/2026), sin dependencias: las funciones del
//  Hub no tienen package.json. Abre el zip con zlib y lee docProps/core.xml, que
//  guarda cuándo se grabó el archivo por última vez (lo escribe quien lo arma).
//  Lo usa apertura-resumen.js para la "fecha de actualización". (El "_" evita que Netlify lo publique como función.)
// ============================================================
const zlib = require('zlib');

// ── Zip: lee el directorio central y descomprime lo que se pida ──
function abrirZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('El archivo no es un Excel (.xlsx) válido.');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entradas = {};
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10);
    const comp = buf.readUInt32LE(p + 20);
    const lnom = buf.readUInt16LE(p + 28), lext = buf.readUInt16LE(p + 30), lcom = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + lnom);
    entradas[nombre] = { metodo, comp, local };
    p += 46 + lnom + lext + lcom;
  }
  return function leer(nombre) {
    const e = entradas[nombre];
    if (!e) return null;
    const ini = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
    const datos = buf.subarray(ini, ini + e.comp);
    return (e.metodo === 0 ? datos : zlib.inflateRawSync(datos)).toString('utf8');
  };
}

// Fecha en que se guardó el archivo (docProps/core.xml, dcterms:modified), en ISO. null si no está.
function fechaGuardado(buf) {
  const core = abrirZip(buf)('docProps/core.xml');
  const m = core && /<dcterms:modified[^>]*>([^<]+)<\/dcterms:modified>/.exec(core);
  return m && !isNaN(Date.parse(m[1])) ? new Date(m[1]).toISOString() : null;
}

module.exports = { fechaGuardado };
