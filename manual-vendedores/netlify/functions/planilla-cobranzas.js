// ============================================================
//  GrandBar Hub · Function · planilla-cobranzas
//  Planilla de RENDICIÓN DE COBRANZAS del vendedor logueado (réplica de la de papel):
//  recibo, razón social, factura, importe y el detalle por medio (efectivo, cheques,
//  retenciones, transferencia/MercPago, e-cheq: cada e-cheq con su fecha de cobro en
//  echeq_fechas, desde el 30/10/2026), fecha, + dos archivos por fila
//  (comprobante de WhatsApp y recepción). Se completa por día y se ENVÍA a Moni.
//
//  Se identifica por SU token del Hub → usuarios.codigo_vendedor. Todo filtra por él.
//
//  GET  ?fecha=YYYY-MM-DD    → { fecha, filas, totales, envio, nombre }
//  POST { accion:'agregar', ...campos }
//  POST { accion:'editar', id, campos }
//  POST { accion:'borrar', id }
//  POST { accion:'subir', id, tipo:'comprobante'|'recepcion', file_base64, mime, filename }
//  POST { accion:'enviar', fecha }         → la manda al panel de Moni
//  GET  ?que=historial                     → planillas enviadas (solo las suyas)
//  GET  ?que=equipo                        → supervisor: vendedores de su equipo (para el selector)
//  ?como=COD (GET) o { como } (POST)       → supervisor: trabaja sobre la planilla de ese vendedor
//  GET  ?que=clientes&como=COD             → clientes vigentes de ese vendedor (buscador de código)
//  GET  ?que=historial-det&vendedor=&fecha= → detalle de una (solo mirar)
//
//  Env: COBRANZAS_SERVICE_ROLE = service_role de qpaoyfubyaloyhepatlm
// ============================================================

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const BUCKET   = 'comprobantes';
const MAX_BYTES = 5 * 1024 * 1024;
const MONEY = ['importe', 'efectivo', 'cheques', 'retenciones', 'transferencia', 'tarjeta', 'echeq'];
const padCod = v => { const s = String(v == null ? '' : v).trim(); const n = s.replace(/\D/g, ''); return n ? n.padStart(5, '0') : s; };
const compVend = require('./_comp-vendedor');
const { esDelEquipo } = require('./_equipo.js');
const { excluidos, esExcluido } = require('./_vendedores-excluidos');
const { traerTodo } = require('./_paginar.js');
const { corteVigentes } = require('./_cuentas-vigentes');

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}
const hoyAR = () => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = t => (p.find(x => x.type === t) || {}).value;
  return g('year') + '-' + g('month') + '-' + g('day');
};
const okFecha = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || ''));
const num = v => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
const extDe = (mime, filename) => { const m = String(filename || '').match(/\.([a-z0-9]{1,5})$/i); if (m) return m[1].toLowerCase(); return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[String(mime || '').split(';')[0]]) || 'bin'; };

exports.handler = async (event) => {
  try {
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta la variable COBRANZAS_SERVICE_ROLE en Netlify.' });

    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión iniciada.' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Sesión inválida o vencida.' });
    const user = await uRes.json();

    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=codigo_vendedor,nombre,es_supervisor,canal,region', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await pRes.json()) || [])[0] || {};

    // EL SUPERVISOR CARGA LA PLANILLA DE UN VENDEDOR DE SU EQUIPO (10/12/2026, pedido del usuario:
    // "que los supervisores puedan cargar planillas de sus vendedores"; eligió que sea la planilla
    // DEL VENDEDOR, no la propia). Con ?como=COD (GET) o { como } (POST) todo lo de abajo usa el
    // código de ese vendedor: sus clientes y facturas, sus filas, sus comprobantes y el envío, que a
    // tesorería le llega a nombre del vendedor (creado_por guarda quién cargó cada fila). Equipo =
    // misma región y canal (_equipo.js), sin los vendedores excluidos, igual que Mi equipo.
    const qs0 = event.queryStringParameters || {};
    let body0 = {};
    if (event.httpMethod === 'POST') { try { body0 = JSON.parse(event.body || '{}') || {}; } catch (_) { body0 = {}; } }
    const equipoSup = async () => {
      const hubKey = process.env.HUB_SERVICE_ROLE;
      if (!perfil.es_supervisor || !hubKey) return [];
      const r = await fetch(HUB_URL + '/rest/v1/usuarios?rol=eq.ventas&select=nombre,codigo_vendedor,canal,region', { headers: { apikey: hubKey, Authorization: 'Bearer ' + hubKey } });
      const us = r.ok ? await r.json() : [];
      let EX = new Set(); try { EX = await excluidos(); } catch (_) {}
      return (Array.isArray(us) ? us : [])
        .filter(u => u.codigo_vendedor && String(u.codigo_vendedor) !== String(perfil.codigo_vendedor || '') && !esExcluido(EX, u.codigo_vendedor) && esDelEquipo(perfil, u))
        .map(u => ({ codigo: String(u.codigo_vendedor), nombre: u.nombre || ('Vendedor ' + u.codigo_vendedor) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    };
    if (event.httpMethod !== 'POST' && qs0.que === 'equipo') return json(200, { equipo: await equipoSup() });

    let codigo = perfil.codigo_vendedor, nombreDueño = perfil.nombre || null, comoCod = null;
    const como = String(body0.como || qs0.como || '').trim();
    if (como && como !== String(codigo || '')) {
      const v = (await equipoSup()).find(x => x.codigo === como);
      if (!v) return json(403, { error: 'Ese vendedor no es de tu equipo.' });
      codigo = v.codigo; nombreDueño = v.nombre; comoCod = v.codigo;
    }
    if (!codigo) return json(200, { fecha: hoyAR(), filas: [], totales: {}, sinCodigo: true });

    const cob = (p, o = {}) => fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: Object.assign({ apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json' }, o.headers || {}) });

    const sumTotales = (filas) => {
      const t = {}; MONEY.forEach(k => t[k] = 0);
      (filas || []).forEach(f => MONEY.forEach(k => t[k] += Number(f[k]) || 0));
      return t;
    };
    const dueño = async (id) => {
      const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(id) + '&vendedor=eq.' + encodeURIComponent(codigo) + '&select=id,fecha_rendicion');
      const a = r.ok ? await r.json() : []; return a[0] || null;
    };

    if (event.httpMethod === 'POST') {
      let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (_) {}

      if (b.accion === 'borrar') {
        if (!b.id) return json(400, { error: 'Falta la fila.' });
        const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id) + '&vendedor=eq.' + encodeURIComponent(codigo), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        const filas = await r.json();
        if (!r.ok) return json(400, { error: (filas && filas.message) || 'No se pudo borrar.' });
        if (!filas.length) return json(404, { error: 'Esa fila ya no existe.' });
        return json(200, { ok: true });
      }

      if (b.accion === 'editar') {
        if (!b.id) return json(400, { error: 'Falta la fila.' });
        if (!await dueño(b.id)) return json(404, { error: 'Esa fila no es tuya o no existe.' });
        const c = b.campos || {};
        const patch = { updated_at: new Date().toISOString() };
        ['recibo', 'razon_social', 'codigo', 'factura', 'nota'].forEach(k => { if (k in c) patch[k] = c[k] ? String(c[k]).slice(0, 200) : null; });
        MONEY.forEach(k => { if (k in c) patch[k] = num(c[k]); });
        if ('fecha_pago' in c) patch.fecha_pago = okFecha(c.fecha_pago) ? c.fecha_pago : null;
        if ('fecha_cheque' in c) patch.fecha_cheque = okFecha(c.fecha_cheque) ? c.fecha_cheque : null;
        const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id) + '&vendedor=eq.' + encodeURIComponent(codigo), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
        const filas = await r.json();
        if (!r.ok) return json(400, { error: (filas && filas.message) || 'No se pudo guardar.' });
        return json(200, { ok: true, fila: filas[0] || null });
      }

      if (b.accion === 'subir') {
        if (!b.id || !b.file_base64) return json(400, { error: 'Falta la fila o el archivo.' });
        const fr = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id) + '&vendedor=eq.' + encodeURIComponent(codigo) + '&select=id,fecha_rendicion,comprobantes,comprobante_url');
        const fila = (fr.ok ? await fr.json() : [])[0];
        if (!fila) return json(404, { error: 'Esa fila no es tuya o no existe.' });
        let bytes; try { bytes = Buffer.from(String(b.file_base64).replace(/^data:[^,]*,/, ''), 'base64'); } catch (_) { bytes = null; }
        if (!bytes || !bytes.length) return json(400, { error: 'Archivo inválido.' });
        if (bytes.length > MAX_BYTES) return json(413, { error: 'El archivo es muy grande (máx 5 MB).' });
        const mime = String(b.mime || 'application/octet-stream').split(';')[0];
        const path = 'planilla/' + encodeURIComponent(codigo) + '/' + fila.fecha_rendicion + '/' + b.id + '-' + (b.tipo === 'recepcion' ? 'rec' : 'comp') + '-' + Date.now() + '.' + extDe(mime, b.filename);
        const up = await fetch(COB_URL + '/storage/v1/object/' + BUCKET + '/' + path, { method: 'POST', headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': mime, 'x-upsert': 'true' }, body: bytes });
        if (!up.ok) return json(502, { error: 'No se pudo subir: ' + (await up.text()).slice(0, 150) });
        const url = COB_URL + '/storage/v1/object/public/' + BUCKET + '/' + path;
        const nombre = b.filename ? String(b.filename).slice(0, 80) : 'comprobante';
        // Recepción: queda un solo archivo. Comprobante: se SUMA a la lista (varios por fila).
        if (b.tipo === 'recepcion') {
          const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id) + '&vendedor=eq.' + encodeURIComponent(codigo), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ recepcion_url: url, updated_at: new Date().toISOString() }) });
          if (!r.ok) return json(400, { error: 'Se subió pero no se pudo guardar el enlace.' });
          return json(200, { ok: true, url, campo: 'recepcion_url' });
        }
        const lista = Array.isArray(fila.comprobantes) ? fila.comprobantes.slice() : [];
        if (fila.comprobante_url && !lista.some(x => x && x.url === fila.comprobante_url)) lista.unshift({ url: fila.comprobante_url, nombre: 'comprobante' });
        lista.push({ url, nombre });
        const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id) + '&vendedor=eq.' + encodeURIComponent(codigo), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ comprobantes: lista, comprobante_url: null, updated_at: new Date().toISOString() }) });
        if (!r.ok) return json(400, { error: 'Se subió pero no se pudo guardar el enlace.' });
        return json(200, { ok: true, url, campo: 'comprobantes', comprobantes: lista });
      }

      // SUBIR VARIOS (16/11/2026): el vendedor elige todas las fotos/PDF juntos (uno por
      // pedido, el navegador los manda en fila) y el sistema los lee con IA y los reparte
      // solos por fila, igual que los que manda por WhatsApp. Ver comprobantes-wa-background.
      if (b.accion === 'subir-suelto') {
        if (!b.file_base64) return json(400, { error: 'Falta el archivo.' });
        let bytes; try { bytes = Buffer.from(String(b.file_base64).replace(/^data:[^,]*,/, ''), 'base64'); } catch (_) { bytes = null; }
        if (!bytes || !bytes.length) return json(400, { error: 'Archivo inválido.' });
        if (bytes.length > MAX_BYTES) return json(413, { error: 'El archivo es muy grande (máx 5 MB).' });
        const mime = String(b.mime || 'application/octet-stream').split(';')[0];
        if (!/^image\//.test(mime) && mime !== 'application/pdf') return json(400, { error: 'Solo fotos o PDF.' });
        const path = 'planilla/' + encodeURIComponent(codigo) + '/sueltos/' + hoyAR() + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + extDe(mime, b.filename);
        const up = await fetch(COB_URL + '/storage/v1/object/' + BUCKET + '/' + path, { method: 'POST', headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': mime, 'x-upsert': 'true' }, body: bytes });
        if (!up.ok) return json(502, { error: 'No se pudo subir: ' + (await up.text()).slice(0, 150) });
        const url = COB_URL + '/storage/v1/object/public/' + BUCKET + '/' + path;
        const ins = await cob('comprobantes_vendedor', { method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ vendedor: String(codigo), origen: 'planilla', url, mime, nombre: b.filename ? String(b.filename).slice(0, 80) : null, respondido: true }) });
        const fila = (ins.ok ? await ins.json() : [])[0];
        if (!fila) return json(500, { error: 'Se subió pero no se pudo registrar.' });
        if (b.ultimo) await compVend.procesar();
        return json(200, { ok: true, id: fila.id });
      }
      if (b.accion === 'comp-asignar' || b.accion === 'comp-descartar') {
        if (!b.comp_id) return json(400, { error: 'Falta el comprobante.' });
        // Supervisor cargando la planilla de un vendedor: puede asignar/descartar sus PROPIOS
        // comprobantes (los que reenvió por su WhatsApp) además de los del vendedor.
        const permit = (perfil.es_supervisor && comoCod) ? [String(perfil.codigo_vendedor || ''), String(codigo)].filter(Boolean) : null;
        const res = b.accion === 'comp-asignar'
          ? (b.fila_id ? await compVend.asignar(cob, b.comp_id, b.fila_id, perfil.nombre || ('vendedor ' + codigo), codigo, permit) : { error: 'Elegí la fila.', status: 400 })
          : await compVend.descartar(cob, b.comp_id, perfil.nombre || ('vendedor ' + codigo), codigo, permit);
        return res.error ? json(res.status || 400, { error: res.error }) : json(200, res);
      }

      if (b.accion === 'enviar') {
        const fecha = okFecha(b.fecha) ? b.fecha : hoyAR();
        const r = await cob('planilla_cobranzas?select=' + MONEY.join(',') + '&vendedor=eq.' + encodeURIComponent(codigo) + '&fecha_rendicion=eq.' + fecha);
        const filas = r.ok ? await r.json() : [];
        if (!filas.length) return json(400, { error: 'No hay filas cargadas en esta planilla.' });
        const totales = sumTotales(filas);
        // Si tesorería la había anulado y el vendedor la vuelve a enviar con filas, se reactiva.
        const env = { vendedor: codigo, vendedor_nombre: nombreDueño, fecha_rendicion: fecha, enviada_at: new Date().toISOString(), filas: filas.length, totales, anulada_at: null, anulada_por: null, anulada_motivo: null };
        const er = await cob('planilla_envios?on_conflict=vendedor,fecha_rendicion', { method: 'POST', headers: { Prefer: 'return=representation,resolution=merge-duplicates' }, body: JSON.stringify(env) });
        const out = await er.json();
        if (!er.ok) return json(400, { error: (out && out.message) || 'No se pudo enviar.' });
        // Que los comprobantes de WhatsApp se acomoden ya en la planilla que acaba de enviar.
        await compVend.procesar();
        return json(200, { ok: true, envio: out[0] || env });
      }

      // agregar (default)
      const fecha = okFecha(b.fecha_rendicion) ? b.fecha_rendicion : hoyAR();
      // Transferencias y cheques pueden venir con VARIOS importes (detalle).
      const detArr = v => Array.isArray(v) ? v.map(x => num(x)).filter(x => x > 0) : null;
      const tDet = detArr(b.transferencia_detalle), cDet = detArr(b.cheques_detalle), eDet = detArr(b.echeq_detalle);
      // Fecha de cobro de cada e-cheq (30/10/2026), en el mismo orden que los importes.
      // Sin tope de cantidad (16/11/2026, pedido de Nahuel: "e-cheq ilimitados"); antes se cortaba en 30 fechas.
      const eFech = Array.isArray(b.echeq_fechas) ? b.echeq_fechas.map(x => (okFecha(x) ? x : null)) : null;
      const fila = {
        vendedor: codigo, fecha_rendicion: fecha,
        recibo: b.recibo ? String(b.recibo).slice(0, 60) : null,
        razon_social: b.razon_social ? String(b.razon_social).slice(0, 160) : null,
        codigo: b.codigo ? String(b.codigo).slice(0, 30) : null,
        factura: b.factura ? String(b.factura).slice(0, 400) : null,
        importe: num(b.importe), efectivo: num(b.efectivo),
        cheques: (cDet && cDet.length) ? cDet.reduce((a, x) => a + x, 0) : num(b.cheques),
        retenciones: num(b.retenciones),
        transferencia: (tDet && tDet.length) ? tDet.reduce((a, x) => a + x, 0) : num(b.transferencia),
        tarjeta: num(b.tarjeta),
        echeq: (eDet && eDet.length) ? eDet.reduce((a, x) => a + x, 0) : num(b.echeq),
        transferencia_detalle: (tDet && tDet.length) ? tDet : null,
        cheques_detalle: (cDet && cDet.length) ? cDet : null,
        echeq_detalle: (eDet && eDet.length) ? eDet : null,
        echeq_fechas: (eFech && eFech.some(Boolean)) ? eFech : null,
        fecha_pago: okFecha(b.fecha_pago) ? b.fecha_pago : null,
        fecha_cheque: okFecha(b.fecha_cheque) ? b.fecha_cheque : null,
        nota: b.nota ? String(b.nota).slice(0, 300) : null,
        creado_por: user.id,
      };
      if (!fila.codigo && !fila.razon_social && !fila.factura) return json(400, { error: 'Cargá el código del cliente.' });
      const r = await cob('planilla_cobranzas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fila) });
      const ins = await r.json();
      if (!r.ok) return json(400, { error: (ins && ins.message) || 'No se pudo guardar.' });
      return json(200, { ok: true, fila: ins[0] || null });
    }

    const q = event.queryStringParameters || {};

    // Clientes de la cartera del vendedor (10/12/2026): el buscador de código cuando el supervisor
    // carga la planilla de un vendedor. Solo las cuentas vigentes en CUBO (_cuentas-vigentes.js).
    if (q.que === 'clientes') {
      let cl = await traerTodo(cob, 'cuentas_cubo?vendedor=eq.' + encodeURIComponent(codigo) + '&select=codigo,nombre,actualizado&order=codigo.asc');
      try { const corte = await corteVigentes(cob); if (corte) { const t = new Date(corte).getTime(); cl = cl.filter(c => !c.actualizado || new Date(c.actualizado).getTime() >= t); } } catch (_) {}
      return json(200, { clientes: cl.map(c => ({ codigo: c.codigo, nombre: c.nombre })) });
    }

    // GET facturas de un cliente (para desplegarlas al cargar el código en la planilla).
    if (q.que === 'facturas') {
      const cod = padCod(q.codigo);
      if (!cod) return json(400, { error: 'Falta el código de cliente.' });
      const ccR = await cob('cuentas_cubo?codigo=eq.' + encodeURIComponent(cod) + '&select=codigo,nombre,vendedor&limit=1');
      const cc = (ccR.ok ? await ccR.json() : [])[0];
      if (!cc) return json(200, { codigo: cod, razon_social: null, facturas: [], noExiste: true });
      if (String(cc.vendedor || '') !== String(codigo)) return json(200, { codigo: cod, razon_social: cc.nombre || null, facturas: [], ajeno: true });
      const fR = await cob('facturas?codigo=eq.' + encodeURIComponent(cc.codigo) + '&saldo=neq.0&select=numero,tipo,fecha,vencimiento,importe,saldo&order=vencimiento.asc.nullslast&limit=300');
      const facturas = fR.ok ? await fR.json() : [];
      return json(200, { codigo: cc.codigo, razon_social: cc.nombre || null, facturas: Array.isArray(facturas) ? facturas : [] });
    }

    // ── Historial de planillas enviadas (02/11/2026) ──
    // Lo mismo que ve Moni en su panel, pero cada uno SOLO las suyas (también los
    // supervisores: no ven las de sus vendedores). Solo mirar: procesar, corregir y
    // numerar lo hace tesorería.
    // MIS RECIBOS (19/11/2026): todos los recibos del sistema que cobró el vendedor (la
    // sucursal del recibo es su código) o de su cartera, con el link para verlos o
    // reenviárselos al cliente. Salen de recibos_erp (ver recibos-erp-background).
    if (q.que === 'recibos') {
      const link = require('./_recibo-link');
      const c4 = String(codigo).replace(/\D/g, '').padStart(4, '0');
      const desde = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
      const r = await cob('recibos_erp?select=empresa,sucursal,numero,n,cliente,cliente_nombre,fecha,hora,total,facturas&anulado=eq.false&fecha=gte.' + desde
        + '&or=(sucursal.eq.' + c4 + ',vendedor.eq.' + encodeURIComponent(String(codigo)) + ')&order=fecha.desc,numero.desc&limit=1000');
      const rows = r.ok ? await r.json() : [];
      return json(200, { recibos: (Array.isArray(rows) ? rows : []).map(x => ({ ...x, url: link.url(x) })) });
    }

    if (q.que === 'historial' || q.que === 'historial-det') {
      const equipo = [{ codigo: String(codigo), nombre: nombreDueño }];
      const codigos = equipo.map(e => e.codigo);
      const inCods = 'vendedor=in.(' + codigos.map(c => '"' + c.replace(/"/g, '') + '"').join(',') + ')';

      if (q.que === 'historial-det') {
        const vend = String(q.vendedor || ''), fecha = q.fecha;
        if (!codigos.includes(vend) || !okFecha(fecha)) return json(403, { error: 'Esa planilla no es tuya.' });
        const [fr2, er2] = await Promise.all([
          cob('planilla_cobranzas?select=*&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + fecha + '&order=created_at.asc'),
          cob('planilla_envios?select=*&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + fecha),
        ]);
        // Cada recibo del sistema con su link (para abrirlo desde el historial).
        const link = require('./_recibo-link');
        const filasH = (fr2.ok ? await fr2.json() : []).map(f => ({ ...f, recibo_links: (Array.isArray(f.recibo_erp) ? f.recibo_erp : []).map(r => ({ n: r.n, url: link.url(r) })) }));
        return json(200, { filas: filasH, envio: (er2.ok ? await er2.json() : [])[0] || null });
      }

      const er3 = await cob('planilla_envios?select=*&' + inCods + '&order=enviada_at.desc&limit=400');
      let envios = er3.ok ? await er3.json() : [];
      // Igual que el panel de Moni: cuántas filas ya procesó tesorería y cuánto suma lo aprobado.
      const MEDIOS = ['efectivo', 'cheques', 'retenciones', 'transferencia', 'tarjeta', 'echeq'];
      const desde = envios.reduce((m, e) => (!m || e.fecha_rendicion < m) ? e.fecha_rendicion : m, null);
      const det = [];
      if (desde) {
        for (let i = 0; i < 50; i++) {
          const r = await cob('planilla_cobranzas?select=id,vendedor,fecha_rendicion,procesado,' + MEDIOS.join(',') + '&' + inCods + '&fecha_rendicion=gte.' + desde + '&order=id',
            { headers: { 'Range-Unit': 'items', Range: (i * 1000) + '-' + (i * 1000 + 999) } });
          const lote = r.ok ? await r.json() : [];
          if (!Array.isArray(lote) || !lote.length) break;
          det.push(...lote);
          if (lote.length < 1000) break;
        }
      }
      const pc2 = {};
      det.forEach(r => {
        const k = r.vendedor + '|' + r.fecha_rendicion;
        const a = pc2[k] || (pc2[k] = { procesadas: 0, sinAprobar: 0, aprobado: {}, pendiente: 0 });
        if (r.procesado) { a.procesadas++; MEDIOS.forEach(m => { a.aprobado[m] = (a.aprobado[m] || 0) + (Number(r[m]) || 0); }); }
        else { a.sinAprobar++; a.pendiente += MEDIOS.reduce((s, m) => s + (Number(r[m]) || 0), 0); }
      });
      envios = envios.map(e => { const a = pc2[e.vendedor + '|' + e.fecha_rendicion] || {}; return { ...e, procesadas: a.procesadas || 0, aprobado: a.aprobado || {}, sinAprobar: a.sinAprobar || 0, pendiente: a.pendiente || 0 }; });
      return json(200, { filas: envios, equipo, supervisor: false });
    }

    // GET: filas del día pedido + totales + si ya fue enviada.
    const fecha = okFecha(q.fecha) ? q.fecha : hoyAR();
    const [fr, er] = await Promise.all([
      cob('planilla_cobranzas?select=*&vendedor=eq.' + encodeURIComponent(codigo) + '&fecha_rendicion=eq.' + fecha + '&order=created_at.asc'),
      cob('planilla_envios?select=enviada_at,filas&vendedor=eq.' + encodeURIComponent(codigo) + '&fecha_rendicion=eq.' + fecha),
    ]);
    const filas = fr.ok ? await fr.json() : [];
    const envArr = er.ok ? await er.json() : [];
    // A quién le rinde (26/10/2026): los vendedores de San Luis (la mayoría de sus cuentas en
    // los equipos SL / MAY SL, igual que _zona-cobranzas) le mandan la planilla a Romina.
    const cuenta = async filtro => { const r = await cob('cuentas_cubo?select=codigo&vendedor=eq.' + encodeURIComponent(codigo) + filtro, { headers: { Prefer: 'count=exact', Range: '0-0' } }); return Number((r.headers.get('content-range') || '*/0').split('/')[1]) || 0; };
    const [nTot, nSL] = await Promise.all([cuenta(''), cuenta('&equipo=in.(SL,%22MAY%20SL%22)')]);
    const rinde = nSL * 2 > nTot ? 'Romina' : 'Administración';   // 16/11: Mónica y Juana, no solo "Moni"
    // Comprobantes que mandó por WhatsApp o subió juntos y todavía no encontraron su fila.
    let sueltos = await compVend.sinAsignar(cob, String(codigo), null);
    // Supervisor en la planilla de un vendedor: sumar sus propios comprobantes sin asignar (los que
    // reenvió por su WhatsApp), para poder engancharlos acá, que es donde sí tiene los clientes.
    if (perfil.es_supervisor && comoCod && perfil.codigo_vendedor && String(perfil.codigo_vendedor) !== String(codigo)) {
      try {
        const propios = await compVend.sinAsignar(cob, String(perfil.codigo_vendedor), null);
        const ids = new Set(sueltos.map(x => x.id));
        propios.forEach(p => { if (!ids.has(p.id)) sueltos.push(Object.assign({ del_supervisor: true }, p)); });
      } catch (_) {}
    }
    return json(200, { fecha, nombre: nombreDueño, como: comoCod, filas: Array.isArray(filas) ? filas : [], totales: sumTotales(filas), envio: envArr[0] || null, rinde, sueltos });
  } catch (e) {
    return json(500, { error: (e && e.message) || String(e) });
  }
};
