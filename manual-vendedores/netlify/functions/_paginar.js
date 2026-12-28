// ============================================================
//  Helper compartido: traer TODAS las filas, no las primeras mil.
//  (El "_" evita que Netlify lo publique como función.)
//
//  La base corta en 1000 filas por consulta y NO avisa: contesta 200 con las
//  primeras 1000. Poner "limit=5000" no sirve para nada. Eso hace que una
//  cuenta o una suma dé un número más chico sin que nada falle, que es la peor
//  forma de estar mal: la pantalla anda y el dato miente.
//
//  Usar SIEMPRE que se cuente o se sume sobre una tabla que puede pasar de mil
//  filas. Para listas de pantalla que ya paginan, no hace falta.
//
//  `fetcher` = el helper de cada función que arma la URL y pone las llaves.
//              Tiene que aceptar (path, opts) y devolver la respuesta cruda.
//  `path`    = la consulta SIN "limit=": el límite lo maneja este helper.
// ============================================================
// `estricto` (28/12/2026) = si la base no contesta, error en vez de una lista vacía o incompleta: en
// las pantallas de Dirección es preferible "no se pudo leer" a un total más chico. A medio camino
// (ya se leyó una página) siempre es error: un total cortado no le sirve a nadie.
async function traerTodo(fetcher, path, tope = 20000, estricto = false) {
  const falla = (desde, por) => { if (estricto || desde > 0) throw new Error('No se pudieron leer todos los datos (' + por + ').'); };
  const filas = [], tam = 1000;
  for (let desde = 0; desde < tope; desde += tam) {
    const pedir = () => fetcher(path, { headers: { 'Range-Unit': 'items', Range: desde + '-' + (desde + tam - 1) } }).catch(() => null);
    let r = await pedir();
    if (r && r.status === 416) break;              // no hay más filas
    if (!r || r.status >= 500) r = await pedir();   // un corte suelto: se reintenta una vez
    if (!r || !r.ok) { falla(desde, r ? r.status : 'sin respuesta'); break; }
    const lote = await r.json().catch(() => null);
    if (!Array.isArray(lote)) { falla(desde, 'respuesta cortada'); break; }
    if (!lote.length) break;
    filas.push(...lote);
    if (lote.length < tam) break;
  }
  return filas;
}

module.exports = { traerTodo };
