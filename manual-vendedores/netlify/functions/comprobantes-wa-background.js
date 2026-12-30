// ============================================================
//  GrandBar Hub · Function BACKGROUND · comprobantes-wa-background  (16/11/2026)
//  Comprobantes de los VENDEDORES sin grupo de WhatsApp. El vendedor reenvía los
//  comprobantes al WhatsApp de GrandBar (o los sube todos juntos en la planilla) y:
//   1) la IA lee cada uno: importe, fecha, quién pagó (nombre y CUIT), banco, N° de op.
//   2) se engancha solo a la fila de SU planilla: por el cliente que escribió al lado del
//      archivo, por CUIT o nombre del pagador y por el importe contra lo declarado
//      (las reglas están en _comp-enganche.js).
//      Si todavía no cargó ese cobro, queda esperando y se reintenta en cada corrida.
//   3) le contesta por WhatsApp qué hizo con cada uno (solo la primera vez).
//  La cola es la tabla comprobantes_vendedor (base cobranzas), que llena un trigger de
//  wa_eventos con las fotos/PDF que llegan desde los celulares de vendedores_whatsapp.
//
//  Lo dispara comprobantes-wa-cron (cada 2 min en horario de oficina), la planilla del
//  vendedor al subir varios, y el panel de Moni al abrir una planilla.
//  Env: ANTHROPIC_API_KEY, COBRANZAS_SERVICE_ROLE, WA_TOKEN, WA_PHONE_ID.
// ============================================================

const COB_URL = 'https://qpaoyfubyaloyhepatlm.supabase.co';
const MODEL = 'claude-opus-5-5';
const BUDGET_MS = 12 * 60 * 1000;
const MEDIOS = ['transferencia', 'echeq', 'cheques', 'efectivo', 'tarjeta', 'retenciones'];

const cob = (p, o = {}) => {
  const service = process.env.COBRANZAS_SERVICE_ROLE;
  return fetch(COB_URL + '/rest/v1/' + p, { ...o, headers: Object.assign({ apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json' }, o.headers || {}) });
};
const leer = async (p) => { const r = await cob(p); const j = await r.json().catch(() => []); return Array.isArray(j) ? j : []; };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const padCod = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? d.padStart(5, '0') : ''; };
const soloDig = v => String(v == null ? '' : v).replace(/\D/g, '');
const pesos = n => '$' + Math.round(num(n)).toLocaleString('es-AR');
const sumaDias = (iso, d) => { const x = new Date(iso.slice(0, 10) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const diaAR = ts => new Date(new Date(ts).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const ddmm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';

// ---------- 1) Leer el comprobante con IA ----------
const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['es_comprobante', 'legible', 'monto', 'fecha', 'pagador_nombre', 'pagador_cuit', 'banco', 'nro_operacion', 'destinatario', 'tipo', 'cheques'],
  properties: {
    es_comprobante: { type: 'boolean' },
    legible: { type: 'boolean' },
    monto: { type: ['number', 'null'] },
    fecha: { type: ['string', 'null'] },
    pagador_nombre: { type: ['string', 'null'] },
    pagador_cuit: { type: ['string', 'null'] },
    banco: { type: ['string', 'null'] },
    nro_operacion: { type: ['string', 'null'] },
    destinatario: { type: ['string', 'null'] },
    tipo: { type: ['string', 'null'] },
    // Cada cheque / e-cheq por separado (11/12/2026): un PDF de endoso puede traer 35 con
    // fechas de cobro distintas, y en la planilla tienen que ir uno por uno.
    cheques: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['monto', 'fecha_pago', 'numero', 'banco', 'emisor'],
        properties: { monto: { type: ['number', 'null'] }, fecha_pago: { type: ['string', 'null'] }, numero: { type: ['string', 'null'] }, banco: { type: ['string', 'null'] }, emisor: { type: ['string', 'null'] } },
      },
    },
  },
};
const PROMPT =
  'Es un comprobante de pago que un cliente le hizo a GrandBar (distribuidora de bebidas de Argentina): ' +
  'transferencia, depósito, e-cheq, Mercado Pago, etc. Extraé los datos tal como figuran, sin inventar nada.\n' +
  '- es_comprobante: false si la imagen no es un comprobante de pago (una foto cualquiera, un chat, una factura).\n' +
  '- monto: el importe pagado, como número (ej. 15000.5), sin símbolos ni separadores de miles.\n' +
  '- fecha: de la operación, en formato YYYY-MM-DD.\n' +
  '- pagador_nombre y pagador_cuit: quien ORIGINA el pago (titular de la cuenta de origen / "De"), no el destinatario. CUIT solo con números.\n' +
  '- Si es un ENDOSO de cheques/e-cheqs a GrandBar, el pagador es quien ENDOSA (el cliente que nos los pasa), no quien los libró.\n' +
  '- destinatario: a quién va el pago (debería ser GrandBar o su razón social).\n' +
  '- tipo: transferencia | deposito | echeq | cheque | mercadopago | otro.\n' +
  '- cheques: si son cheques o e-cheqs, CADA UNO por separado (aunque sean muchos, p. ej. un listado de endosos): monto, fecha_pago = la fecha en que se cobra / fecha de pago del cheque (YYYY-MM-DD), numero, banco y emisor (quien lo libró). monto total = la suma de todos. Si no son cheques, lista vacía.\n' +
  'Lo que no se lea, null.';

async function leerConIA(url) {
  const fr = await fetch(url);
  if (!fr.ok) throw new Error('No pude bajar el archivo (' + fr.status + ')');
  let mime = (fr.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const b64 = Buffer.from(await fr.arrayBuffer()).toString('base64');
  if (!mime || mime === 'application/octet-stream') mime = /\.pdf$/i.test(url) ? 'application/pdf' : /\.png$/i.test(url) ? 'image/png' : 'image/jpeg';
  const source = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16000,
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{ role: 'user', content: [source, { type: 'text', text: PROMPT }] }],
    }),
  });
  if (!r.ok) throw new Error('IA ' + r.status + ': ' + (await r.text()).slice(0, 200));
  const out = await r.json();
  if (out.stop_reason === 'refusal') throw new Error('La IA no quiso leerlo');
  const txt = (out.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
  return JSON.parse(txt);
}

// ---------- 2) Engancharlo a la fila de la planilla ----------
const { pistaCliente, sinCompletas, exactosPrimero, elegirFila } = require('./_comp-enganche');
const { asignar: asignarComp, completarEcheqs } = require('./_comp-vendedor');
// Fechas (YYYY-MM-DD) que el vendedor ya ENVIÓ entre `desde` y `hasta`.
async function fechasEnviadas(vend, desde, hasta) {
  const e = await leer('planilla_envios?select=fecha_rendicion&enviada_at=not.is.null&anulada_at=is.null&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=gte.' + desde + '&fecha_rendicion=lte.' + hasta);
  return new Set(e.map(x => x.fecha_rendicion));
}

// Pasa que el vendedor carga el mismo cliente en dos planillas (una que no envió y la de
// otro día, que sí): de cada cliente queda solo la de la planilla ENVIADA (la que ve Moni),
// o la más nueva si ninguna se envió. `enviadas` = Set de fechas enviadas de ese vendedor.
function sinDuplicados(filas, enviadas) {
  const porCli = {};
  filas.forEach(f => { const k = padCod(f.codigo) || ('#' + f.id); (porCli[k] = porCli[k] || []).push(f); });
  const out = [];
  Object.values(porCli).forEach(fs => {
    const fechas = [...new Set(fs.map(f => f.fecha_rendicion))];
    if (fechas.length < 2) { out.push(...fs); return; }
    const env = fechas.filter(d => enviadas.has(d)).sort();
    const queda = env.length ? env[env.length - 1] : fechas.sort()[fechas.length - 1];
    out.push(...fs.filter(f => f.fecha_rendicion === queda));
  });
  return out;
}

// Lo que hace falta para reconocer el cliente que escribió quien vende: sus clientes, los
// mensajes de su teléfono alrededor de estos comprobantes y a qué hora llegó cada archivo.
async function contexto(vend, comps, filas, clientes) {
  const universo = [], ya = new Set();
  const sumar = (clave, nombre, razon_social) => { if (clave && !ya.has(clave)) { ya.add(clave); universo.push({ clave, nombre, razon_social }); } };
  const codVend = [...new Set([String(vend), String(Number(vend))])].filter(x => /^\w+$/.test(x)).map(x => '"' + x + '"').join(',');
  for (let d = 0; d < 10000; d += 1000) {
    const t = await leer('cuentas_cubo?select=codigo,nombre,razon_social&vendedor=in.(' + codVend + ')&order=codigo&limit=1000&offset=' + d);
    t.forEach(x => sumar(padCod(x.codigo), x.nombre, x.razon_social));
    if (t.length < 1000) break;
  }
  filas.forEach(f => { const k = padCod(f.codigo); sumar(k || '#' + f.id, f.razon_social, (clientes[k] || {}).razon_social); });

  const tels = [...new Set(comps.filter(c => c.origen === 'whatsapp').map(c => soloDig(c.telefono)).filter(Boolean))];
  let mensajes = [], archivos = [];
  if (tels.length) {
    const ts = comps.map(c => new Date(c.recibido_at).getTime());
    const de = new Date(Math.min(...ts) - 180000).toISOString(), a = new Date(Math.max(...ts) + 180000).toISOString();
    const enTel = '&telefono=in.(' + tels.join(',') + ')';
    [mensajes, archivos] = await Promise.all([
      leer('wa_eventos?select=telefono,created_at,message_id,body:crudo->text->>body,ctx:crudo->context->>id,cap1:crudo->image->>caption,cap2:crudo->document->>caption&tipo=eq.message' + enTel + '&created_at=gte.' + de + '&created_at=lte.' + a + '&order=created_at.desc,id&limit=1000'),
      leer('comprobantes_vendedor?select=id,telefono,recibido_at' + enTel + '&recibido_at=gte.' + de + '&recibido_at=lte.' + a + '&order=recibido_at.desc,id&limit=1000'),
    ]);
    mensajes.forEach(m => { m.cap = m.cap1 || m.cap2 || null; });
  }
  // Los comprobantes que ya tienen esas filas: para saber cuánto les falta cubrir.
  const ids = [...new Set(filas.flatMap(f => (Array.isArray(f.comprobantes) ? f.comprobantes : []).map(x => x && x.comp_id).filter(Boolean)))];
  const compsPorId = {};
  for (let i = 0; i < ids.length; i += 100) {
    (await leer('comprobantes_vendedor?select=id,monto,nro_operacion,cheques:ia->cheques&id=in.(' + ids.slice(i, i + 100).join(',') + ')')).forEach(x => { compsPorId[x.id] = x; });
  }
  const nombrados = c => pistaCliente(c, mensajes.filter(m => soloDig(m.telefono) === soloDig(c.telefono)),
    archivos.filter(o => o.id !== c.id && soloDig(o.telefono) === soloDig(c.telefono)).map(o => new Date(o.recibido_at).getTime()), universo);
  return { nombrados, compsPorId, nombre: k => ((universo.find(u => u.clave === k) || {}).nombre || '').trim() };
}

async function adjuntar(c, fila, quien) {
  const actual = (await leer('planilla_cobranzas?select=id,comprobantes&id=eq.' + fila.id))[0];
  if (!actual) return false;
  const lista = Array.isArray(actual.comprobantes) ? actual.comprobantes.slice() : [];
  if (!lista.some(x => x && x.comp_id === c.id)) {
    lista.push({ url: c.url, nombre: (c.origen === 'whatsapp' ? 'WhatsApp' : 'Subido') + (c.monto ? ' · ' + pesos(c.monto) : ''), origen: c.origen, comp_id: c.id, monto_ia: c.monto != null ? num(c.monto) : null, pagador: c.pagador || null });
    const r = await cob('planilla_cobranzas?id=eq.' + fila.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ comprobantes: lista }) });
    if (!r.ok) return false;
  }
  fila.comprobantes = lista;   // para los que siguen en esta misma corrida
  await cob('comprobantes_vendedor?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ estado: 'asignado', fila_id: fila.id, asignado_por: quien, asignado_at: new Date().toISOString() }) });
  await completarEcheqs(cob, fila.id);   // si trae varios e-cheqs, cada uno con su fecha
  return true;
}

// ---------- 3) Contestarle al vendedor ----------
// Una sola respuesta por comprobante aunque corran dos a la vez: se reserva marcando
// respondido=true solo si todavía estaba en false.
async function responder(c, texto) {
  const rr = await cob('comprobantes_vendedor?id=eq.' + c.id + '&respondido=eq.false', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ respondido: true }) });
  c.respondido = true;
  if (!(await rr.json().catch(() => [])).length) return;
  if (!process.env.WA_TOKEN || !process.env.WA_PHONE_ID || !c.telefono || c.origen !== 'whatsapp') return;
  const body = { messaging_product: 'whatsapp', to: soloDig(c.telefono), type: 'text', text: { body: texto } };
  if (c.wa_message_id) body.context = { message_id: c.wa_message_id };
  try {
    const r = await fetch('https://graph.facebook.com/v21.0/' + process.env.WA_PHONE_ID + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.WA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    const mid = j.messages && j.messages[0] ? j.messages[0].id : null;
    await cob('wa_eventos', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ tipo: 'saliente', estado: r.ok ? 'texto' : 'error', telefono: soloDig(c.telefono), wa_id: soloDig(c.telefono), message_id: mid, crudo: { text: { body: texto }, por: 'Comprobantes vendedor', error: r.ok ? null : j } }) });
  } catch (_) {}
}

exports.handler = async (event) => {
  const t0 = Date.now(), log = [];
  if (!process.env.COBRANZAS_SERVICE_ROLE) { console.log('comprobantes-wa: falta COBRANZAS_SERVICE_ROLE'); return { statusCode: 500 }; }
  try {
    // 1) Leer los nuevos (de a 4 en paralelo). Se reservan pasándolos a 'leyendo' para que
    //    otra corrida simultánea no los lea dos veces; si una corrida murió a mitad, a los
    //    10 minutos vuelven a 'nuevo'.
    await cob('comprobantes_vendedor?estado=eq.leyendo&leyendo_desde=lt.' + new Date(Date.now() - 10 * 60000).toISOString(), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'nuevo' }) });
    const cola = await leer('comprobantes_vendedor?select=id&estado=eq.nuevo&order=recibido_at.asc&limit=24');
    let nuevos = [];
    if (cola.length) {
      const rr = await cob('comprobantes_vendedor?estado=eq.nuevo&id=in.(' + cola.map(x => x.id).join(',') + ')', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ estado: 'leyendo', leyendo_desde: new Date().toISOString() }) });
      nuevos = await rr.json().catch(() => []);
      if (!Array.isArray(nuevos)) nuevos = [];
    }
    for (let i = 0; i < nuevos.length && Date.now() - t0 < BUDGET_MS; i += 4) {
      await Promise.all(nuevos.slice(i, i + 4).map(async (c) => {
        try {
          if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta ANTHROPIC_API_KEY');
          const d = await leerConIA(c.url);
          const ok = d.es_comprobante !== false && d.legible !== false && d.monto != null;
          const campos = { ia: d, monto: d.monto, pagador: d.pagador_nombre, pagador_cuit: soloDig(d.pagador_cuit) || null, fecha_pago: /^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') ? d.fecha : null, banco: d.banco, nro_operacion: d.nro_operacion, estado: ok ? 'leido' : 'error', nota: ok ? null : (d.es_comprobante === false ? 'No parece un comprobante de pago.' : 'No se lee bien.') };
          await cob('comprobantes_vendedor?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(campos) });
          Object.assign(c, campos);
          if (!ok && !c.respondido) {
            await responder(c, d.es_comprobante === false
              ? '⚠️ Esto no parece un comprobante de pago, no lo cargué. Si lo es, mandalo de nuevo más claro o en PDF.'
              : '⚠️ No pude leer bien este comprobante. ¿Lo mandás de nuevo más claro o en PDF?');
          }
        } catch (e) {
          const intentos = num(c.intentos) + 1;
          await cob('comprobantes_vendedor?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ intentos, estado: intentos >= 3 ? 'error' : 'nuevo', nota: String((e && e.message) || e).slice(0, 300) }) });
          log.push('error leyendo ' + c.id + ': ' + ((e && e.message) || e));
        }
      }));
    }

    // 2) Enganchar los leídos y los que esperaban su fila (últimos 10 días).
    const desde = new Date(Date.now() - 10 * 864e5).toISOString();   // el vendedor a veces carga el cobro días después
    const pend = await leer('comprobantes_vendedor?estado=in.(leido,sin_asignar)&recibido_at=gte.' + desde + '&order=recibido_at.asc&limit=300');
    const porVend = {};
    pend.forEach(c => { (porVend[c.vendedor] = porVend[c.vendedor] || []).push(c); });
    let asignados = 0, esperando = 0;
    for (const [vend, comps] of Object.entries(porVend)) {
      const dias = comps.map(c => diaAR(c.recibido_at)).sort();
      const filas = await leer('planilla_cobranzas?select=id,codigo,razon_social,fecha_rendicion,importe,' + MEDIOS.join(',') + ',transferencia_detalle,echeq_detalle,cheques_detalle,comprobantes,procesado'
        + '&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=gte.' + sumaDias(dias[0], -3) + '&fecha_rendicion=lte.' + sumaDias(dias[dias.length - 1], 7));
      const cods = [...new Set(filas.map(f => padCod(f.codigo)).filter(Boolean))];
      const clientes = {};
      if (cods.length) (await leer('cuentas_cubo?select=codigo,nombre,razon_social,cuit&codigo=in.(' + cods.map(x => '"' + x + '"').join(',') + ')')).forEach(x => { clientes[x.codigo] = x; });
      const enviadas = await fechasEnviadas(vend, sumaDias(dias[0], -3), sumaDias(dias[dias.length - 1], 7));
      const ctx = await contexto(vend, comps, filas, clientes);
      for (const c of exactosPrimero(comps, filas)) {
        const nombrados = ctx.nombrados(c);
        // Recién llegado y sin nombre: se le da un minuto, que a veces lo escriben después.
        if (!nombrados.length && c.origen === 'whatsapp' && c.estado === 'leido' && Date.now() - new Date(c.recibido_at).getTime() < 60000) { esperando++; continue; }
        const dia = diaAR(c.recibido_at);
        const cerca = filas.filter(f => f.fecha_rendicion >= sumaDias(dia, -3) && f.fecha_rendicion <= sumaDias(dia, 7));
        const cand = sinDuplicados(sinCompletas(c, cerca, ctx.compsPorId), enviadas);
        const fila = elegirFila(c, cand, clientes, nombrados, ctx.compsPorId);
        if (fila && await adjuntar(c, fila, 'automático')) {
          asignados++;
          ctx.compsPorId[c.id] = c;
          if (!c.respondido) await responder(c, '✓ Comprobante de ' + pesos(c.monto) + (c.pagador ? ' (' + c.pagador + ')' : '') + ' → ' + (fila.razon_social || 'cliente ' + fila.codigo) + ', planilla del ' + ddmm(fila.fecha_rendicion) + '.');
          continue;
        }
        esperando++;
        if (c.estado !== 'sin_asignar') await cob('comprobantes_vendedor?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'sin_asignar' }) });
        const para = nombrados.length === 1 ? ctx.nombre(nombrados[0]) : '';
        if (!c.respondido && para) await responder(c, '📥 Recibí el comprobante de ' + pesos(c.monto) + ' para ' + para + '. Ese cobro todavía no está en tu planilla: cuando lo cargues se engancha solo.');
        else if (!c.respondido) await responder(c, '📥 Recibí el comprobante de ' + pesos(c.monto) + (c.pagador ? ' de ' + c.pagador : '') + '. Todavía no lo encuentro en tu planilla: cuando cargues ese cobro se engancha solo (o elegís la fila en "Comprobantes sin asignar" de tu planilla).');
      }
    }
    // Los que pasaron 10 días sin fila quedan sin asignar para siempre (los ve Moni a mano).

    // 3) Reubicar (17/11/2026): un comprobante enganchado solo a una planilla que el vendedor
    //    NO envió se pasa a la misma cliente en la planilla que sí envió después (pasó con
    //    Nicolás García: cargó el 16/11 sin enviar y el 17/11 cargó y envió los mismos).
    let movidos = 0;
    const auto = await leer('comprobantes_vendedor?select=id,vendedor,fila_id&estado=eq.asignado&asignado_por=eq.autom%C3%A1tico&recibido_at=gte.' + desde + '&limit=500');
    const filasA = auto.length ? await leer('planilla_cobranzas?select=id,vendedor,codigo,fecha_rendicion&id=in.(' + auto.map(a => a.fila_id).join(',') + ')') : [];
    for (const a of auto) {
      const f = filasA.find(x => x.id === a.fila_id);
      if (!f || !padCod(f.codigo)) continue;
      const env = await fechasEnviadas(f.vendedor, f.fecha_rendicion, sumaDias(f.fecha_rendicion, 5));
      if (env.has(f.fecha_rendicion) || !env.size) continue;
      const otras = await leer('planilla_cobranzas?select=id,codigo,fecha_rendicion&vendedor=eq.' + encodeURIComponent(f.vendedor) + '&fecha_rendicion=in.(' + [...env].join(',') + ')');
      const destino = otras.filter(o => padCod(o.codigo) === padCod(f.codigo)).sort((x, y) => x.fecha_rendicion.localeCompare(y.fecha_rendicion))[0];
      if (!destino) continue;
      const r = await asignarComp(cob, a.id, destino.id, 'automático');
      if (r && r.ok) movidos++;
    }
    log.push('leídos ' + nuevos.length + ' · enganchados ' + asignados + ' · esperando ' + esperando + ' · reubicados ' + movidos);
  } catch (e) {
    log.push('error: ' + ((e && e.message) || String(e)));
  }
  console.log('comprobantes-wa:', log.join(' · '), '·', Math.round((Date.now() - t0) / 1000) + 's');
  return { statusCode: 200, body: JSON.stringify({ ok: true, log }) };
};

module.exports.handler = require('./_errores').conErrores('comprobantes-wa-background', module.exports.handler);
