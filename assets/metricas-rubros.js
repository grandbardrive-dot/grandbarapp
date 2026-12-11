// Copia de grandbar-catalogo/js/rubros.js (11/12/2026) para el tablero metricas.html: solo usa RUBROS (nombres de los rubros).
// Si se suma un rubro en el catálogo, copiar el archivo de nuevo.
// ============================================================
//  GrandBar · Catálogo · rubros, buscador y descuento
//  Lo usa catalogo.js. Acá no se dibuja nada: solo se lee cada acción y se saca
//    - a qué rubro pertenece (vodka, whisky, gin, vinos, espumantes…),
//    - con qué palabras tiene que aparecer en el buscador,
//    - cuánto descuento representa, para poder ordenar de mayor a menor.
//
//  Las acciones NO tienen el rubro cargado en la base: se deduce del nombre del
//  producto con el diccionario de abajo. Si entra una marca nueva y no aparece en
//  su rubro, alcanza con sumarla a TERMINOS.
// ============================================================

// Orden en que salen los botones de arriba. `de` = categoría del proveedor a la
// que pertenece el rubro. `buscar` = palabras con las que también se lo encuentra.
export const RUBROS = [
  { id: 'vodka', label: 'Vodka', de: 'spirits', buscar: 'vodka vodkas vodca bodka' },
  { id: 'whisky', label: 'Whisky', de: 'spirits', buscar: 'whisky whiskey whiskys whiskies wisky wiski' },
  { id: 'gin', label: 'Gin', de: 'spirits', buscar: 'gin gins ginebra' },
  { id: 'aperitivos', label: 'Aperitivos', de: 'spirits', buscar: 'aperitivo aperitivos' },
  { id: 'ron', label: 'Ron', de: 'spirits', buscar: 'ron rones rum' },
  { id: 'tequila', label: 'Tequila', de: 'spirits', buscar: 'tequila tequilas' },
  { id: 'licores', label: 'Licores', de: 'spirits', buscar: 'licor licores' },
  // Spirits cuyo nombre no dice de qué rubro son ("Todas las marcas", una marca nueva).
  { id: 'otros', label: 'Otros spirits', de: 'spirits', buscar: '' },
  { id: 'vinos', label: 'Vinos', de: 'vinos', buscar: 'vino vinos' },
  { id: 'espumantes', label: 'Espumantes', de: 'vinos', buscar: 'espumante espumantes champagne champan champana burbujas' },
  { id: 'cervezas', label: 'Cervezas', de: 'cervezas', buscar: 'cerveza cervezas birra birras' },
  { id: 'aceites', label: 'Aceites', de: 'aceites', buscar: 'aceite aceites oliva' },
];
const RUBRO = new Map(RUBROS.map((r) => [r.id, r]));

// Rubro que le toca a una acción cuando su nombre no dice nada más preciso.
const RUBRO_BASE = { spirits: 'otros', vinos: 'vinos', cervezas: 'cervezas', aceites: 'aceites' };

// Qué palabras del nombre delatan el rubro. `mas` = otras formas de escribirlo,
// que se suman al buscador ("J Walker" también se encuentra como "Johnnie Walker").
const TERMINOS = [
  { r: 'vodka', si: ['vodka', 'vodkas'] },
  { r: 'vodka', si: ['smirnoff'] },
  { r: 'vodka', si: ['absolut'] },
  { r: 'vodka', si: ['skyy'] },

  { r: 'whisky', si: ['whisky', 'whiskey', 'whiskies', 'bourbon', 'scotch'] },
  { r: 'whisky', si: ['j walker', 'johnnie walker', 'johnny walker'], mas: 'johnnie johnny walker' },
  { r: 'whisky', si: ['jack daniel', 'jack daniels'], mas: 'jack daniels' },
  { r: 'whisky', si: ['jameson'] },
  { r: 'whisky', si: ['glenlivet'] },
  { r: 'whisky', si: ['deacon'] },
  { r: 'whisky', si: ['chivas'] },
  { r: 'whisky', si: ['ballantine', 'ballantines'], mas: 'ballantines' },

  { r: 'gin', si: ['gin', 'ginebra'] },
  { r: 'gin', si: ['gordon', 'gordons'], mas: 'gordons' },
  { r: 'gin', si: ['tanqueray'] },
  { r: 'gin', si: ['bombay'] },
  { r: 'gin', si: ['beefeater'] },
  { r: 'gin', si: ['brighton'] },
  { r: 'gin', si: ['monkey 47'] },
  { r: 'gin', si: ['malfy'] },

  { r: 'aperitivos', si: ['aperitivo', 'aperitivos'] },
  { r: 'aperitivos', si: ['campari'] },
  { r: 'aperitivos', si: ['aperol'] },
  { r: 'aperitivos', si: ['cynar'] },
  { r: 'aperitivos', si: ['ramazzotti'] },
  { r: 'aperitivos', si: ['lillet'] },
  { r: 'aperitivos', si: ['fernet'] },
  { r: 'aperitivos', si: ['vermut', 'vermouth', 'vermu', 'vermuth'], mas: 'vermut vermouth' },
  { r: 'aperitivos', si: ['cinzano'], mas: 'vermut vermouth' },
  { r: 'aperitivos', si: ['la fuerza'], mas: 'vermut vermouth' },

  { r: 'ron', si: ['ron', 'rum'] },
  { r: 'ron', si: ['havana'] },
  { r: 'ron', si: ['bacardi'] },
  { r: 'ron', si: ['appleton'] },
  { r: 'ron', si: ['malibu'] },

  { r: 'tequila', si: ['tequila'] },
  { r: 'licores', si: ['licor', 'licores'] },

  { r: 'espumantes', si: ['espumante', 'espumantes', 'extra brut', 'brut nature', 'champagne', 'sidra', 'sidras'] },
  { r: 'espumantes', si: ['codorniu'] },

  { r: 'cervezas', si: ['cerveza', 'cervezas'] },

  { r: 'vinos', si: ['vino', 'vinos', 'tinto', 'tintos', 'blanco', 'blancos', 'rosado', 'rosados', 'malbec',
    'cabernet', 'chardonnay', 'varietal', 'varietales', 'torrontes', 'syrah', 'chenin', 'sauvignon', 'bag in box'] },
];

// "Doña Paula" → "dona paula" · "JACK DANIEL´S" → "jack daniel s"
export function normalizar(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Rubros de una acción y palabras extra para el buscador.
export function clasificar(nombre, categoria) {
  // "Todas las marcas menos J Walker": lo que se exceptúa no cuenta.
  const texto = ' ' + normalizar(String(nombre || '').replace(/\b(menos|excepto|salvo)\b.*$/i, '')) + ' ';
  const hallados = TERMINOS.filter((t) => t.si.some((p) => texto.includes(' ' + p + ' ')));

  let ids = [...new Set(hallados.map((t) => t.r))];
  // Si el nombre trae un rubro de la categoría del proveedor, mandan esos:
  // "Aperol + espumante San Telmo" es un aperitivo, no un espumante.
  const propios = ids.filter((id) => RUBRO.get(id).de === categoria);
  if (propios.length) ids = propios;
  if (!ids.length && RUBRO_BASE[categoria]) ids = [RUBRO_BASE[categoria]];

  const extra = new Set();
  ids.forEach((id) => RUBRO.get(id).buscar.split(' ').forEach((p) => extra.add(p)));
  hallados.filter((t) => ids.includes(t.r) && t.mas).forEach((t) => extra.add(t.mas));
  extra.delete('');
  return { rubros: ids, extra: [...extra].join(' ') };
}

// ---------- bonificación ----------
// "5 + 1", "10+2", "1 caja + 1 caja sin cargo", "35% + 4 + 1", "1 facturado + 1 sin cargo"
//   → se compran N y se bonifican M.
// No la toma si lo que se suma es un porcentaje ("25% + 17 % adicional") o un
// regalo que no es el producto ("1 caja + 6 copas de regalo").
const RE_BONIF = new RegExp(
  '(\\d+)\\s*(?:cajas?|botellas?|unidades?|facturad[ao]s?)?\\s*\\+\\s*(\\d+)'
  + '(?![\\d.,]*\\s*%|\\d)'
  + '(?=\\s*(?:$|[-–,.(]|cajas?\\b|botellas?\\b|unidades?\\b|sin\\s+cargo|en\\s+(?:cajas?|todo)\\b|bonificad|gratis))',
  'i',
);
export function bonifDe(mecanica) {
  const m = String(mecanica || '').replace(/\s+/g, ' ').trim().match(RE_BONIF);
  if (!m) return null;
  const n = Number(m[1]);
  const b = Number(m[2]);
  return n > 0 && b > 0 ? { n, m: b } : null;
}

// ---------- descuento, para ordenar de mayor a menor ----------
// Junta lo que la acción trae cargado: el "% OFF", la bonificación (5 + 1 = 1 de
// cada 6), los porcentajes escritos en la mecánica y la diferencia entre el precio
// accionado y el regular. Devuelve un número entre 0 y 1, o null si la acción no
// trae nada con qué calcularlo. Se usa SOLO para ordenar; no se muestra.
export function descuentoDe(a) {
  const mec = String(a.mecanica || '').replace(/\s+/g, ' ').trim();
  const off = Number(a.porcentaje_off);
  const partes = [];
  if (off > 0 && off < 100) partes.push(off / 100);

  let extra = 0;
  const b = bonifDe(mec);
  if (b) extra = b.m / (b.n + b.m);

  const pcts = [...mec.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)]
    .map((m) => Number(m[1].replace(',', '.')))
    .filter((p) => p > 0 && p < 100);
  if (pcts.length) {
    const acum = mec.match(/acumulad[oa]\s*(?:de\s*)?(\d+(?:[.,]\d+)?)\s*%/i);
    let p;
    if (acum) {
      p = Number(acum[1].replace(',', '.')) / 100;       // "20% adicional - acumulado 40%"
    } else if (/comprando|llevando|\b(?:cajas?|botellas?)\s+[a-z]/i.test(mec)) {
      p = Math.max(...pcts) / 100;                        // escalas o productos distintos: vale el mayor
    } else {
      const sumar = pcts.filter((x) => x !== off);        // no contar dos veces el "% OFF"
      p = 1 - sumar.reduce((r, x) => r * (1 - x / 100), 1);
    }
    extra = 1 - (1 - extra) * (1 - p);                    // "35% + 4 + 1": porcentaje y bonificación
  }

  const acc = Number(a.precio_accionado);
  const reg = Number(a.precio_regular);
  if (acc > 0 && reg > acc) extra = Math.max(extra, 1 - acc / reg);

  if (extra > 0) partes.push(extra);
  if (!partes.length) return null;
  return 1 - partes.reduce((r, x) => r * (1 - x), 1);
}

// ---------- buscador ----------
// ¿La palabra `w` (ya normalizada) está en la acción? `pal` = sus palabras, `txt` = todo junto.
export function coincide(w, pal, txt) {
  if (/^\d+$/.test(w)) return pal.includes(w);            // un número suelto: tiene que ser ese
  if (pal.some((t) => t.startsWith(w))) return true;      // "smirn" → smirnoff
  return w.length >= 4 && txt.includes(w);                // "codorniu" en medio de una palabra
}

// Lo mismo, perdonando una letra de más, de menos o cambiada ("wiskey", "absolud").
// Se usa solo cuando la búsqueda exacta no encontró nada.
export function coincideAprox(w, pal) {
  if (w.length < 4 || /^\d+$/.test(w)) return false;
  const tol = w.length >= 8 ? 2 : 1;
  return pal.some((t) => t.length >= 3
    && (distancia(w, t) <= tol || (t.length > w.length && distancia(w, t.slice(0, w.length)) <= tol)));
}

function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = fila;
  }
  return prev[b.length];
}
