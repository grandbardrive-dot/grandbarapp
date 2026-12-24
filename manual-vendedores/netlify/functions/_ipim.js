// ============================================================
//  Inflación mayorista: IPIM nivel general de INDEC, mes por mes (24/12/2026).
//  Lo usan comparativo.js y gastos.js. Devuelve { 'YYYY-MM': índice } (base dic-2015 = 100).
//  Sale del archivo de INDEC: la copia de datos.gob.ar está atrasada (en diciembre de 2026 llegaba a
//  agosto). El nivel general está al principio del archivo (pesa 1 MB): se piden los primeros 64 KB.
//  Si INDEC no contesta en `ms`, o el archivo cambió, tira error: lo maneja quien llama.
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================
async function serieIpim(ms = 2500) {
  const r = await fetch('https://www.indec.gob.ar/ftp/cuadros/economia/indice_ipim.csv',
    { headers: { Range: 'bytes=0-65535' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('indec.gob.ar ' + r.status);
  // Renglones: 2026-11-01;ng_nivel_general;17369,1719952092
  const serie = {};
  for (const m of (await r.text()).matchAll(/^(\d{4}-\d{2})-01;ng_nivel_general;(\d+(?:,\d+)?)\r?\n/gm))
    serie[m[1]] = Number(m[2].replace(',', '.'));
  if (Object.keys(serie).length < 13) throw new Error('serie corta');
  return serie;
}

module.exports = { serieIpim };
