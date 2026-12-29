// "Pago efectivo" del panel de Dirección (07/12/2026).
// Son los tres indicadores del Inicio del tablero de Cuentas Corrientes de Luciana (inicio.py),
// con los datos de CUBO al día y el listado de cheques recibidos que ella sube a Drive:
//   1 · Gestión vendedor: días entre el vencimiento de cada factura y el recibo que la cancela,
//       promediados por importe (lo cobrado en fecha cuenta 0).
//   2 · Pago efectivo: lo mismo, pero si se pagó con cheque cuenta la fecha de acreditación.
//   3 · Costo de la deuda vencida: saldo × días de atraso × 35% ÷ 365, sobre lo vencido hoy.
// Fórmulas, equipos, orden y MIN: los de Luciana, tal cual. Diferencias con su Excel:
//   · Recibos e imputaciones: recibos_erp (hay desde el 28/10/2026). CUBO no nos dice cuánto se
//     imputó a cada factura: el total del recibo se reparte de la factura más vieja a la más nueva,
//     cada una hasta su total.
//   · Vencimiento: el real si la factura pasó por la tabla facturas (facturas_vencimiento, lo guarda
//     sync-comprobantes cada 30 min); si no, el plazo habitual del cliente; si no, emisión + 30 días
//     (lo mismo que hace Luciana cuando no lo encuentra).
//   · Cheques: cada uno trae el recibo y el cliente, así que se empareja exacto (Luciana lo adivina
//     por fecha e importe).
//   · Vendedor de cada cliente: el de cuentas_cubo (igual que Mora por equipo).
// Si Luciana cambia una regla en su tablero, hay que cambiarla acá también.

const { EQUIPOS, MIN } = require('./_mora-equipos');

const INFL = 0.35;
const ORD = ['Equipo Mollar', 'Equipo Sebastianelli', 'Equipo San Luis', 'Distribución Mayorista',
  'San Luis Distribución Mayorista', 'Cuentas Corrientes Administración', 'Otras carteras', 'Sin asignar'];

const ms = iso => Date.parse(iso + 'T12:00:00Z');
const dias = (a, b) => Math.round((ms(a) - ms(b)) / 864e5);
const masDias = (iso, n) => { const d = new Date(ms(iso)); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// CSV de Google (gviz). Respeta comillas y saltos de línea dentro de un campo
// (hay nombres de cliente con un salto de línea adentro).
function csv(texto) {
  const s = String(texto || '').replace(/\r/g, '');
  const filas = []; let fila = [], c = '', dentro = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') { if (dentro && s[i + 1] === '"') { c += '"'; i++; } else dentro = !dentro; }
    else if (ch === ',' && !dentro) { fila.push(c); c = ''; }
    else if (ch === '\n' && !dentro) { fila.push(c); filas.push(fila); fila = []; c = ''; }
    else c += ch;
  }
  if (c || fila.length) { fila.push(c); filas.push(fila); }
  return filas;
}
// "2500000,00", "70,281,917.41" o "481000.00" → número
function monto(x) {
  let t = String(x == null ? '' : x).replace(/[^\d.,-]/g, '');
  if (!t) return null;
  const dec = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  if (dec > -1 && t.length - dec - 1 <= 2 && t.length - dec - 1 > 0) t = t.slice(0, dec).replace(/[.,]/g, '') + '.' + t.slice(dec + 1);
  else t = t.replace(/[.,]/g, '');
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
}
// "8/6/2026" → "2026-06-08"
const isoDe = dmy => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(dmy || '')); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; };

// Listado de Cheques Recibidos de CUBO (Fondos › Listados › Cheques › Recibidos).
// Devuelve los cheques agrupados por recibo y cliente: "0011-10013047|05858".
function leerCheques(texto) {
  const f = csv(texto);
  const cab = (f.shift() || []).map(x => String(x).trim().toLowerCase());
  const ix = (re, def) => { const i = cab.findIndex(x => re.test(x)); return i >= 0 ? i : def; };
  const iAcr = ix(/acred/, 2), iImp = ix(/^importe/, 6), iRec = ix(/^recepci/, 9), iComp = ix(/^comp/, 10), iCli = ix(/^c\.\s*cli/, 14);
  const porRecibo = {}; let ultima = null, cantidad = 0;
  f.forEach(r => {
    const imp = monto(r[iImp]); if (imp == null) return;
    const rec = isoDe(r[iRec]); if (rec && (!ultima || rec > ultima)) ultima = rec;
    const m = /REC\s*(\d{4})-(\d{8})/i.exec(String(r[iComp] || ''));
    if (!m) return;
    const cli = String(r[iCli] || '').trim();
    const k = m[1] + '-' + m[2] + '|' + (/^\d+$/.test(cli) ? cli.padStart(5, '0') : cli);
    (porRecibo[k] = porRecibo[k] || []).push({ acr: isoDe(r[iAcr]), imp });
    cantidad++;
  });
  return { porRecibo, ultima, cantidad };
}

const vacio = () => ({ cob: 0, dRec: 0, dEff: 0, chq: 0, chqD: 0, tardeRec: 0, tardeEff: 0 });
const sumar = (a, b) => { for (const k in b) a[k] = (a[k] || 0) + b[k]; };
function cerrar(a) {
  return {
    cob: Math.round(a.cob), tardeRec: Math.round(a.tardeRec), tardeEff: Math.round(a.tardeEff), chq: Math.round(a.chq),
    diasRec: a.cob ? Math.round(a.dRec / a.cob) : 0,
    diasEff: a.cob ? Math.round(a.dEff / a.cob) : 0,
    diasChq: a.chq ? Math.round(a.chqD / a.chq) : 0,
  };
}

// base = cc_pago_efectivo_base(desde) · cheques = leerCheques(...) o null · vendedorDe = { cliente: vendedor }
// saldos = { cliente: saldo } de las cuentas vigentes: para mostrar lo vencido ÷ el saldo total.
function armarPagoEfectivo(base, cheques, vendedorDe, saldos) {
  const porRecibo = (cheques && cheques.porRecibo) || {};
  const POR = {};                                   // cliente → mes → métricas (como inicio.py)
  for (const r of base.recibos || []) {
    const f = r.f, tot = Number(r.t) || 0;
    const chs = porRecibo[r.k + '|' + r.c] || [];
    const chM = Math.min(chs.reduce((s, x) => s + x.imp, 0), tot);
    const chD = chM > 0 ? chs.reduce((s, x) => s + (x.acr ? dias(x.acr, f) * x.imp : 0), 0) / chM : 0;
    const eff = tot > 0 ? masDias(f, Math.round(chD * chM / tot)) : f;
    const mes = f.slice(0, 7);
    const porMes = POR[r.c] = POR[r.c] || {};
    const o = porMes[mes] = porMes[mes] || vacio();
    o.chq += chM; o.chqD += chD * chM;
    let resta = tot;                                // reparto: de la factura más vieja a la más nueva
    for (const [, total, venc] of r.fa || []) {
      if (resta <= 0) break;
      const m = Math.min(Number(total) || 0, resta);
      if (m <= 0 || !venc) continue;
      resta -= m;
      const dr = Math.max(0, dias(f, venc)), de = Math.max(0, dias(eff, venc));
      o.cob += m; o.dRec += dr * m; o.dEff += de * m;
      if (dr > 0) o.tardeRec += m;
      if (de > 0) o.tardeEff += m;
    }
  }

  const eqDe = ven => (EQUIPOS[ven] && EQUIPOS[ven].e) || 'Sin asignar';
  const niveles = { empresa: {}, equipo: {}, vendedor: {} };
  const item = (lvl, k) => niveles[lvl][k] = niveles[lvl][k] || { meses: {}, venc: 0, costoDia: 0, nVenc: 0 };
  const claves = ven => [['empresa', 'Empresa'], ['equipo', eqDe(ven)], ['vendedor', ven]];
  for (const cod in POR) {
    const ven = vendedorDe[cod] || '';
    for (const mes in POR[cod]) for (const [lvl, k] of claves(ven)) {
      const it = item(lvl, k);
      sumar(it.meses[mes] = it.meses[mes] || vacio(), POR[cod][mes]);
    }
  }
  // Deuda vencida de hoy: el saldo a favor descuenta lo vencido; cuenta si queda más de MIN.
  for (const [cod, vb, cd, fav] of base.deuda || []) {
    const venc = Number(vb) - Math.min(Number(fav) || 0, Number(vb));
    if (venc <= MIN) continue;
    for (const [lvl, k] of claves(vendedorDe[cod] || '')) {
      const it = item(lvl, k); it.venc += venc; it.costoDia += Number(cd) || 0; it.nVenc++;
    }
  }
  // El saldo va solo a los renglones que ya existen: no agrega vendedores sin cobros ni deuda.
  for (const cod in saldos || {}) for (const [lvl, k] of claves(vendedorDe[cod] || '')) {
    const it = niveles[lvl][k]; if (it) it.saldo = (it.saldo || 0) + (Number(saldos[cod]) || 0);
  }
  const salida = (lvl, k) => {
    const it = niveles[lvl][k] || { meses: {}, venc: 0, costoDia: 0, nVenc: 0 };
    const meses = {}; for (const m in it.meses) meses[m] = cerrar(it.meses[m]);
    return { meses, venc: Math.round(it.venc), saldo: saldos ? Math.round(it.saldo || 0) : null, costoDia: Math.round(it.costoDia), nVenc: it.nVenc, diasVenc: it.venc ? Math.round(it.costoDia / it.venc) : 0 };
  };
  const equipos = ORD.filter(e => niveles.equipo[e]).map(e => ({ nombre: e, ...salida('equipo', e) }));
  const vendedores = Object.keys(niveles.vendedor).map(ven => ({
    cod: ven, nombre: (EQUIPOS[ven] && EQUIPOS[ven].v) || (ven ? 'Vendedor ' + ven : 'Sin vendedor'), equipo: eqDe(ven), ...salida('vendedor', ven),
  }));
  const meses = [...new Set((base.recibos || []).map(r => r.f.slice(0, 7)))].sort();
  return {
    inflacion: INFL, meses, empresa: salida('empresa', 'Empresa'), equipos, vendedores,
    cheques: cheques ? { al: cheques.ultima, cantidad: cheques.cantidad } : null,
  };
}

module.exports = { armarPagoEfectivo, leerCheques, INFL, ORD };

// El listado lo exporta Luciana de CUBO y lo sube a Drive (ver _finanzas-archivos.js). Se lee
// como CSV de Google, igual que las planillas de Finanzas; 10 minutos de memoria por instancia.
const ARCHIVOS = require('./_finanzas-archivos');
let _cache = null;
async function chequesRecibidos() {
  if (_cache && Date.now() - _cache.t < 10 * 60 * 1000) return _cache.v;
  const r = await fetch('https://docs.google.com/spreadsheets/d/' + ARCHIVOS.chequesRecibidos + '/gviz/tq?tqx=out:csv');
  if (!r.ok) throw new Error('Drive ' + r.status);
  const v = leerCheques(await r.text());
  if (!v.cantidad) throw new Error('El listado de cheques vino vacío');
  _cache = { t: Date.now(), v };
  return v;
}
module.exports.chequesRecibidos = chequesRecibidos;
