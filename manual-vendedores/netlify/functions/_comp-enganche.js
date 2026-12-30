// ============================================================
//  GrandBar Hub · módulo · _comp-enganche  (30/12/2026)
//  Decide a qué fila de la planilla va cada comprobante que mandan los vendedores.
//  Solo cuentas, sin red: lo usan comprobantes-wa-background y _comp-vendedor.
//
//  Nació de un caso real: Juan Pablo Mollar mandó e-cheqs de Andina ($10.000.000) y escribió
//  "andina" en un mensaje aparte. El PDF no decía quién pagaba, el mensaje no se leía, y por
//  el importe fueron a App Nigth, que ya tenía sus $10.000.000 cubiertos. Tres reglas:
//   1) el cliente que se escribe al lado del archivo manda;
//   2) el importe solo no alcanza si la fila ya tiene el pago cubierto;
//   3) el mismo comprobante mandado dos veces se cuenta una sola.
// ============================================================

const MEDIOS = ['transferencia', 'echeq', 'cheques', 'efectivo', 'tarjeta', 'retenciones'];
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const soloDig = v => String(v == null ? '' : v).replace(/\D/g, '');
const padCod = v => { const d = soloDig(v); return d ? d.padStart(5, '0') : ''; };
const redondo = n => Math.abs(n % 1000) < 0.01;
const limpio = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’´`]/g, '').replace(/[^a-z0-9 ]/g, ' ');

// ---------- Palabras en común (pagador contra cliente) ----------
const VACIAS = new Set(['srl', 'sas', 'sa', 'sociedad', 'anonima', 'responsabilidad', 'limitada', 'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'cia', 'hnos', 'hermanos', 'grupo']);
const palabras = s => limpio(s).split(/\s+/).filter(w => w.length >= 4 && !VACIAS.has(w));
const comparten = (a, b) => { const sb = new Set(palabras(b)); return palabras(a).some(w => sb.has(w)); };

// ---------- El cliente que se escribió al lado del archivo ----------
// Palabras que no nombran a nadie: saludos y lo que se dice de un pago.
const CHARLA = new Set(('hola buen buena buenas buenos dia dias tarde tardes noche noches gracias dale paso pasa pago pagos pagado envio mando adjunto adjunta comprobante comprobantes '
  + 'transferencia transferencias deposito cheque cheques echeq echeqs factura facturas recibo cliente este esta esto estos estas para por con sin que son fue hoy ayer cuenta corriente planilla cobro '
  + 'cobros cobranza cobranzas favor saldo resto total parcial segun mercado mercadopago banco galicia grandbar grand gran bar bares pdf foto fotos otro otra fac nro numero').split(' '));
// Palabras de rubro o de zona: solas no alcanzan ("hotel", "chacras"), pero desempatan.
const RUBRO = new Set(('vinoteca vinotecas vineria restaurant restaurante resto hotel hostel cafe cafeteria bodega bodegon pizzeria pizza distribuidora distribuciones almacen mercadito supermercado '
  + 'club disco discoteca pub brunch coffee food park shopping mendoza chacras palmares dorrego centro ciudad lujan maipu godoy cruz tunuyan uco valle san luis eventos catering kiosco drugstore night').split(' '));
const deTexto = s => limpio(s).split(/\s+/).filter(w => w.length >= 3 && !VACIAS.has(w) && !CHARLA.has(w));

// Una letra de más, de menos, cambiada o dos dadas vuelta ("night" / "nigth").
function casiIguales(a, b) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i), rb = b.slice(i);
  return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1)
    || (ra.length > 1 && rb.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

// Qué clientes nombra un texto. `universo` = [{ clave, nombre, razon_social }]. Devuelve las
// claves de los que mejor coinciden (puede ser más de uno: "Chirolas" son dos locales).
function clientesNombrados(texto, universo) {
  const t = [...new Set(deTexto(texto))];
  const cods = new Set((String(texto || '').match(/\b0\d{4}\b/g) || []));
  if (!t.length && !cods.size) return [];
  const buscar = igual => {
    let mejor = 0, out = [];
    universo.forEach(u => {
      let p = 0;
      if (cods.has(u.clave)) p = 100;
      [u.nombre, u.razon_social].forEach(n => {
        const suyas = [...new Set(deTexto(n))];
        if (!suyas.length) return;
        const en = suyas.filter(w => t.some(x => igual(x, w)));
        const propias = en.filter(w => !RUBRO.has(w)).length;
        // Alcanza con una palabra propia del cliente, o con el nombre completo si es todo rubro.
        if (!propias && !(suyas.length >= 2 && en.length === suyas.length)) return;
        p = Math.max(p, propias * 10 + (en.length - propias) * 3);
      });
      if (p > mejor) { mejor = p; out = [u.clave]; } else if (p && p === mejor) out.push(u.clave);
    });
    return out;
  };
  const exacto = buscar((a, b) => a === b);
  return exacto.length ? exacto : buscar(casiIguales);
}

// Los clientes que quien vende nombró para este comprobante, del dato más firme al más flojo:
//  1° lo escrito en el mismo envío, 2° una respuesta a ese archivo, 3° el mensaje suelto más
//  cercano (hasta 2 minutos antes o después). Un mensaje es del archivo que tiene más cerca:
//  si mandan "La Toscana" + foto + "As de Oros" + foto, cada nombre va con la suya; si mandan
//  tres archivos juntos y un solo "Andina", vale para los tres.
// `mensajes` = [{ created_at, message_id, ctx, body, cap }] del mismo teléfono.
// `otros` = momentos (ms) en que llegaron los demás archivos de ese teléfono.
const CERCA = 120000, JUNTOS = 5000;
function pistaCliente(c, mensajes, otros, universo) {
  if (c.origen && c.origen !== 'whatsapp') return [];
  const t0 = new Date(c.recibido_at).getTime();
  const conCliente = textos => {
    const s = new Set();
    textos.forEach(x => clientesNombrados(x, universo).forEach(k => s.add(k)));
    return [...s];
  };
  const propio = mensajes.filter(m => m.message_id && m.message_id === c.wa_message_id && m.cap).map(m => m.cap);
  const respuesta = mensajes.filter(m => m.body && m.ctx && m.ctx === c.wa_message_id).map(m => m.body);
  for (const g of [propio, respuesta]) { const r = conCliente(g); if (r.length) return r; }
  const suyos = mensajes.filter(m => m.body && !m.ctx).map(m => {
    const t = new Date(m.created_at).getTime();
    return { body: m.body, d: Math.abs(t - t0), otro: Math.min(Infinity, ...otros.map(o => Math.abs(o - t))) };
  }).filter(m => m.d <= CERCA && m.d <= m.otro + JUNTOS).sort((a, b) => a.d - b.d);
  for (const m of suyos) { const r = conCliente([m.body]); if (r.length) return r; }
  return [];
}

// ---------- El mismo comprobante dos veces ----------
const numCheque = v => soloDig(v).replace(/^0+/, '');
const firmaCheque = x => { const n = numCheque(x && x.numero); return n ? n + '|' + num(x.monto).toFixed(2) + '|' + (x.fecha_pago || '') : ''; };
// Dos envíos son el mismo si traen los mismos cheques o, si no son cheques, el mismo número de
// operación por el mismo importe. (Ojo: una operación de Galicia puede ser de varios cheques
// mandados de a uno: ahí el número de operación se repite y los cheques no.)
function firma(c) {
  const ch = (Array.isArray(c.cheques) ? c.cheques : c.ia && Array.isArray(c.ia.cheques) ? c.ia.cheques : []).filter(x => x && num(x.monto) > 0);
  const f = ch.map(firmaCheque);
  if (f.length && f.every(Boolean)) return 'ch:' + f.sort().join(';');
  const op = String(c.nro_operacion || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return op && num(c.monto) ? 'op:' + op + '|' + num(c.monto).toFixed(2) : 'id:' + c.id;
}

// Los cheques de varios comprobantes, sin repetir los que ya vinieron en otro.
function chequesSinRepetir(comps) {
  const vistos = new Set(), enviados = new Set(), out = [];
  comps.forEach(c => {
    const s = firma(c);
    if (enviados.has(s)) return;
    enviados.add(s);
    const ch = (c.ia && Array.isArray(c.ia.cheques) ? c.ia.cheques : []).filter(x => x && num(x.monto) > 0);
    const nuevos = ch.filter(x => { const k = firmaCheque(x); return !k || !vistos.has(k); });
    nuevos.forEach(x => { const k = firmaCheque(x); if (k) vistos.add(k); });
    out.push(...nuevos);
  });
  return out;
}

// ---------- Cuánto le falta cubrir a la fila ----------
function montosDe(f) {
  const out = [num(f.importe)];
  MEDIOS.forEach(m => out.push(num(f[m])));
  ['transferencia_detalle', 'echeq_detalle', 'cheques_detalle'].forEach(k => (Array.isArray(f[k]) ? f[k] : []).forEach(x => out.push(num(x))));
  return out.filter(x => x > 0);
}
// Lo que cargó como cobrado (o el importe, si no cargó ningún medio) menos los comprobantes
// que ya tiene, sin contar repetidos ni este mismo.
// `compsPorId` = los comprobantes ya enganchados, para saber importe y firma.
function falta(c, f, compsPorId) {
  const mia = firma(c), por = new Map();
  (Array.isArray(f.comprobantes) ? f.comprobantes : []).forEach(x => {
    if (!x || !x.comp_id || x.comp_id === c.id) return;
    const o = compsPorId[x.comp_id] || { id: x.comp_id, monto: x.monto_ia };
    const s = firma(o);
    if (s !== mia) por.set(s, num(o.monto));
  });
  const cubierto = [...por.values()].reduce((a, b) => a + b, 0);
  const declarado = MEDIOS.reduce((s, m) => s + num(f[m]), 0);
  return (declarado || num(f.importe)) - cubierto;
}
const entra = (c, f, compsPorId) => { const m = num(c.monto); return falta(c, f, compsPorId) >= m - Math.max(1, m * 0.01); };

// Si un cliente tiene filas de varios días, se dejan afuera las que ya tienen todos sus
// comprobantes: lo que llega ahora es de otro cobro (Andina: el del 29/12 completo y el nuevo
// recién cargado). Si todas están completas, quedan como estaban.
function sinCompletas(c, filas, compsPorId) {
  const completa = f => (Array.isArray(f.comprobantes) ? f.comprobantes : []).some(x => x && x.comp_id && x.comp_id !== c.id) && falta(c, f, compsPorId || {}) < 1;
  const clave = f => padCod(f.codigo) || '#' + f.id;
  const abiertas = new Set(filas.filter(f => !completa(f)).map(clave));
  return filas.filter(f => !abiertas.has(clave(f)) || !completa(f));
}

// Primero los que coinciden justo con un importe cargado: si no, uno más chico les ocupa el lugar.
function exactosPrimero(comps, filas) {
  const montos = filas.flatMap(montosDe);
  const ex = c => montos.some(x => Math.abs(x - num(c.monto)) <= 1);
  return [...comps.filter(ex), ...comps.filter(c => !ex(c))];
}

// ---------- La fila elegida (o null: queda esperando) ----------
function elegirFila(c, filas, clientes, nombrados, compsPorId) {
  if (!filas.length) return null;
  const comps = compsPorId || {};
  const monto = num(c.monto), cuit = soloDig(c.pagador_cuit), pista = String(c.nombre || '');
  const puntaje = filas.map(f => {
    const cli = clientes[padCod(f.codigo)] || {};
    let p = 0, paga = false, exacto = false;
    if (cuit && cuit.length >= 10 && soloDig(cli.cuit) === cuit) { p += 5; paga = true; }
    if (c.pagador && (comparten(c.pagador, f.razon_social) || comparten(c.pagador, cli.nombre) || comparten(c.pagador, cli.razon_social))) { p += 3; paga = true; }
    if (pista && (comparten(pista, f.razon_social) || comparten(pista, cli.nombre) || (padCod(f.codigo) && pista.includes(String(Number(soloDig(f.codigo))))))) p += 3;
    const montos = montosDe(f);
    if (monto && montos.some(x => Math.abs(x - monto) <= 1)) { p += 3; exacto = true; }
    else if (monto && montos.some(x => Math.abs(x - monto) <= x * 0.01)) p += 1;
    return { f, p, paga, exacto };
  }).sort((a, b) => b.p - a.p);

  // Escribió para quién es: va a ese cliente o espera a que cargue el cobro. Solo lo contradice
  // una fila de otro cliente que tiene ese importe justo, y además coincide en quién paga o es un
  // importe con centavos o sueltos (dos iguales por casualidad no hay) que todavía le falta cubrir.
  if (nombrados && nombrados.length) {
    const es = x => nombrados.includes(padCod(x.f.codigo) || '#' + x.f.id);
    const suyas = puntaje.filter(es);
    const firme = puntaje.filter(x => !es(x) && x.exacto && (x.paga || (!redondo(monto) && entra(c, x.f, comps))));
    const mejorSuya = suyas[0];
    if (firme.length && !(mejorSuya && (mejorSuya.exacto || mejorSuya.paga))) {
      return firme.length === 1 || firme[1].p < firme[0].p ? firme[0].f : null;
    }
    const conLugar = suyas.filter(x => x.exacto || entra(c, x.f, comps));
    // Si el nombre puede ser de dos ("Planeador" y "Planeador Forni"), tiene que coincidir algo más.
    if (conLugar.length === 1) return nombrados.length === 1 || conLugar[0].p >= 3 ? conLugar[0].f : null;
    if (conLugar.length > 1) return conLugar[0].p >= 3 && conLugar[1].p < conLugar[0].p ? conLugar[0].f : null;
    // Su fila ya está completa: solo si además paga ese cliente (un comprobante de más de lo suyo).
    if (suyas.length && suyas[0].paga && suyas[0].p >= 5 && !(suyas[1] && suyas[1].p === suyas[0].p)) return suyas[0].f;
    return null;
  }

  // Importe exacto que solo tiene una fila: también alcanza si no es redondo, o si el
  //   comprobante no dice quién pagó (nada lo contradice). 07/12: $1.800.000 de Drink Up quedaba suelto.
  //   30/12: y si a esa fila todavía le falta cubrir ese importe.
  if (monto && (!redondo(monto) || !c.pagador) && puntaje[0].p === 3 && entra(c, puntaje[0].f, comps)) {
    const conEse = filas.filter(f => montosDe(f).some(x => Math.abs(x - monto) <= 1));
    if (conEse.length === 1 && conEse[0] === puntaje[0].f) puntaje[0].p = 5;
  }
  const [a, b] = puntaje;
  if (a.p >= 5 && (!b || b.p < a.p)) return a.f;
  return null;
}

module.exports = { MEDIOS, clientesNombrados, pistaCliente, firma, chequesSinRepetir, falta, sinCompletas, exactosPrimero, elegirFila, padCod };
