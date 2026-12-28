// ============================================================
//  Cheques de clientes en cartera (28/12/2026). Lo usan el Inicio de Dirección (dir-finanzas)
//  y los Indicadores financieros (_indicadores).
//  Antes se leían de "Cheques.xlsx" (Disponibilidad), que Administración mandó a la papelera de
//  Drive. Ahora salen del "Listado de Cheques Recibidos 01-01 a hoy.xlsx" de Luciana, el mismo del
//  Pago efectivo: trae todos los cheques recibidos en el año, con su estado, y se cuentan solo los
//  "En Cartera" (no entregados, depositados, vendidos ni rechazados). Comparado el 28/12: contiene
//  los 284 cheques del archivo anterior más 22 recibidos después.
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================
const ARCHIVOS = require('./_finanzas-archivos');

function partirLinea(l) {
  const out = []; let cur = '', dentro = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (ch === '"') { if (dentro && l[i + 1] === '"') { cur += '"'; i++; } else dentro = !dentro; }
    else if (ch === ',' && !dentro) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
// "2500000,00", "1.250.000,50" o "481000.00" → número
function monto(s) {
  let t = String(s == null ? '' : s).replace(/[^\d.,-]/g, '');
  if (!t) return null;
  const dec = Math.max(t.lastIndexOf(','), t.lastIndexOf('.')), n = t.length - dec - 1;
  t = dec > -1 && n > 0 && n <= 2 ? t.slice(0, dec).replace(/[.,]/g, '') + '.' + t.slice(dec + 1) : t.replace(/[.,]/g, '');
  const v = parseFloat(t);
  return isNaN(v) ? null : v;
}
const isoDe = dmy => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(dmy || '')); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; };

// → { lista: [{ acr: 'aaaa-mm-dd' | null, imp }], ultimaRecepcion: 'aaaa-mm-dd' | null }
async function chequesEnCartera() {
  const r = await fetch('https://docs.google.com/spreadsheets/d/' + ARCHIVOS.chequesRecibidos + '/gviz/tq?tqx=out:csv');
  if (!r.ok) throw new Error('Drive ' + r.status);
  const f = String(await r.text()).replace(/\r/g, '').split('\n').filter(l => l.trim() !== '').map(partirLinea);
  const cab = (f.shift() || []).map(c => String(c).trim().toLowerCase());
  const ix = re => cab.findIndex(c => re.test(c));
  const iAcr = ix(/acred/), iImp = ix(/^importe/), iEst = ix(/^estado/), iRec = ix(/^recepci/);
  // Si cambia el formato es preferible "no se pudo leer" a un total equivocado.
  if (iAcr < 0 || iImp < 0 || iEst < 0) throw new Error('El listado de cheques cambió de formato');
  const lista = []; let ultimaRecepcion = null;
  f.forEach(x => {
    const imp = monto(x[iImp]); if (imp == null) return;
    const rec = isoDe(x[iRec]); if (rec && (!ultimaRecepcion || rec > ultimaRecepcion)) ultimaRecepcion = rec;
    if (/^en cartera$/i.test(String(x[iEst] || '').trim())) lista.push({ acr: isoDe(x[iAcr]), imp });
  });
  if (!lista.length) throw new Error('El listado no trae cheques en cartera');
  return { lista, ultimaRecepcion };
}
module.exports = { chequesEnCartera };
