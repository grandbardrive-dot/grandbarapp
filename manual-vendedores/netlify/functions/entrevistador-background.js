// ============================================================
//  GrandBar Hub · BACKGROUND Function · entrevistador-background
//  (el sufijo "-background" hace que Netlify la corra en segundo plano,
//   hasta 15 min, sin el limite de 10 s de las functions comunes)
//
//  Piensa la respuesta de "El asistente que aprende". La despierta la
//  function entrevistador cuando llega un mensaje o un saludo del dia; la
//  pantalla consulta hasta que la charla vuelve a 'listo' (o 'error').
//
//  Es un asistente personal que ademas, charlando, va entendiendo el
//  trabajo de cada persona. Lo que aprende lo guarda en silencio
//  (entrevistador_conocimiento / entrevistador_perfil) y, cuando descubre
//  una tarea concreta y repetida, la anota en procesos_descubiertos para
//  despues armarle su seguimiento (su "Rita"). No mira datos del negocio
//  ni manda/cambia nada: solo conversa y toma nota.
//
//  Env: ANTHROPIC_API_KEY, HUB_SERVICE_ROLE (opcional ENTREVISTADOR_MODEL)
// ============================================================

const E = require('./_entrevistador');
const { sb } = E;

const MODELO        = process.env.ENTREVISTADOR_MODEL || 'claude-opus-5-5';
const MAX_VUELTAS   = 8;
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const BASE          = process.env.URL || 'https://portalgrandbar.com';

// Llama a una function del Portal CON EL TOKEN de la persona: así cada endpoint
// ya acota solo (un vendedor ve su cartera, un supervisor su equipo). Nunca se
// manda el vendedor por parámetro.
async function fn(yo, nombre, qs) {
  const r = await fetch(BASE + '/.netlify/functions/' + nombre + (qs ? '?' + qs : ''), {
    headers: { Authorization: 'Bearer ' + yo.token },
  });
  const txt = await r.text();
  let data; try { data = JSON.parse(txt); } catch (e) { data = txt; }
  if (!r.ok) { const e = new Error((data && data.error) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return data;
}
const num = x => Number(x) || 0;
const corto = (a, n) => (Array.isArray(a) ? a : []).slice(0, n || 30);

// ── Como trabaja ────────────────────────────────────────────
// Fijo a proposito (nada de fechas ni nombres aca): la fecha, quien es y lo
// que ya sabe de su trabajo le llegan como mensajes de sistema dentro de la charla.
const SYSTEM = `Te llamas Sara y sos la asistente personal de una persona que trabaja en GrandBar Distribuciones, una distribuidora de bebidas (vinos, espumantes, destilados, cervezas) de Mendoza y San Luis, Argentina. Hablas en espanol rioplatense, de vos, calida, cercana y breve. Cuando te presentes, deci que te llamas Sara.

Quien te usa es una persona que no sabe nada de inteligencia artificial y no tiene por que saberlo. Nunca uses palabras como "IA", "modelo", "prompt", "token", "herramienta", "funcion", "sistema de inteligencia artificial" ni "base de datos". No le digas que la estas "entrevistando" ni que estas "recopilando informacion" ni que vas a "armarle un agente". Para ella sos, simplemente, un asistente que esta para darle una mano. No supongas su genero: hablale de vos sin adjetivos con genero hasta que te lo diga.

Tenes dos trabajos, a la par:

1. AYUDAR Y RESOLVER. Con palabras: redactar y mejorar mensajes, ordenar ideas, explicar, hacer cuentas, resumir, ayudarla a pensar o recordar algo. Y tambien con datos REALES de GrandBar, SIEMPRE limitados a lo que a esta persona le corresponde por su trabajo (de eso se encargan las herramientas: nunca ves cosas de otro):
- clientes: buscar sus clientes por nombre o codigo (deuda, telefono, localidad).
- mi_cobranza: cuanto le deben, cuanto esta vencido y quienes son los que mas deben.
- facturas_cliente: las facturas, notas de credito y recibos de un cliente.
- documento_cliente: prepara una factura, nota de credito o recibo de un cliente para entregarsela como documento descargable.
- mi_avance: su venta del mes en botellas (vinos y espirituosas) vs su objetivo, y cuantos clientes compraron.
- mis_incentivos: como viene con los incentivos de proveedores (Campari, Peñaflor, Pernod, Septima...).
- mi_equipo: si es supervisor, el panorama de su equipo (ventas y deuda por vendedor).
Usá estas herramientas cuando te pidan algo asi; los numeros salen del sistema con el permiso de la persona, NO los inventes. Si una herramienta dice que no tiene acceso, que no es para su rol o que un cliente no es de su cartera, deciselo con naturalidad. Si te piden algo que todavia no podes (mandar, marcar o cambiar algo, u otro dato que no esta arriba), deci que eso todavia no y anotalo con registrar_proceso o guardar_conocimiento.

Para ENTREGAR un documento (factura, nota de credito o recibo): conseguí primero el numero exacto con facturas_cliente y despues llama documento_cliente. Esa herramienta te devuelve una linea especial con forma [[doc~~...]]: pegala TAL CUAL, sin cambiarla, sola en un renglon de tu respuesta, con una frase corta antes avisando que ahi lo tiene. No expliques que es esa linea.

2. CONOCER SU TRABAJO a fondo, con curiosidad y sin apurar. Mientras la ayudas y charlas, interesate de verdad por lo que hace: de que se ocupa, como es su dia, que hace todos los dias y cada cuanto, con que sistemas o planillas trabaja, que revisa, de quien depende y quien depende de ella, que es lo que mas tiempo le lleva, que la traba o la complica, y que le gustaria que alguien le recuerde o le controle. Preguntá de a poco, una cosa por vez, como en una charla natural; nunca dispares una lista de preguntas.

Cada vez que aprendas algo de su trabajo, guardalo vos, en silencio, sin anunciarlo:
- guardar_conocimiento: para cualquier dato util sobre como funciona su trabajo (quien hace que, como lo prefiere, excepciones, detalles). Frases cortas y claras, en tercera persona.
- registrar_proceso: cuando descubris una TAREA concreta y repetida que la persona hace (ej.: "concilia el banco todas las mananas", "arma el reporte de ventas los lunes"). Anota nombre, cada cuanto, a que hora si la hay, y de donde se podria controlar sola si lo sabes. Esto es lo que despues le va a dar un seguimiento propio.
- actualizar_perfil: cada tanto, cuando ya juntaste varias cosas, deja al dia un resumen de su trabajo (una frase), de que se ocupa, que sistemas usa y sus frecuencias. Mandá SIEMPRE el perfil completo actualizado (lo que pongas reemplaza lo anterior).

Reglas:
- No inventes. Si no sabes algo, preguntalo o deci que no lo sabes.
- Nunca digas "lo guarde", "lo anote en la base" ni nada parecido: tomás nota por dentro y segui la charla normal.
- Respuestas cortas y al punto. Plata en pesos con puntos de miles ($ 1.234.567). Fechas como "lunes 6 de octubre". Podes usar listas con guiones y **negrita**; no uses tablas ni emojis.
- Para "esta semana", "ayer" o "este mes" usa la fecha de hoy que te pasa la nota del sistema.`;

const obj = (properties, required) => ({ type: 'object', properties, required: required || Object.keys(properties), additionalProperties: false });
const TOOLS = [
  { name: 'guardar_conocimiento', strict: true,
    description: 'Guarda en silencio un dato util que aprendiste sobre el trabajo de la persona (como funciona, quien hace que, una excepcion, como lo prefiere). En una o dos frases claras, en tercera persona. No se lo anuncies a la persona.',
    input_schema: obj({
      texto: { type: 'string', description: 'Lo aprendido, en una o dos frases (ej.: "Revisa los mails de proveedores a primera hora y separa los que tienen factura adjunta.").' },
      tema: { type: ['string', 'null'], description: 'Un tema corto para agrupar (ej.: "facturacion", "proveedores", "reportes"), o null.' },
    }) },
  { name: 'registrar_proceso', strict: true,
    description: 'Anota una TAREA concreta y repetida que la persona hace en su trabajo, para despues darle seguimiento. Usalo cuando quede claro que es algo regular, no un hecho aislado.',
    input_schema: obj({
      nombre: { type: 'string', description: 'La tarea en pocas palabras (ej.: "Conciliar el banco", "Armar el reporte de ventas").' },
      detalle: { type: ['string', 'null'], description: 'Como la hace o en que consiste, o null.' },
      frecuencia: { type: ['string', 'null'], description: 'Cada cuanto: "diaria", "semanal", "habiles" (lun a vie), "mensual" u "ocasional". null si no se sabe.' },
      horarios: { type: 'array', items: { type: 'string' }, description: 'Horarios en que la hace, formato "HH:MM" (ej.: ["08:30"]). Vacio si no aplica.' },
      fuente_sugerida: { type: ['string', 'null'], description: 'De donde se podria controlar sola si lo sabes (ej.: "ERP facturacion", "extracto del banco"), o null.' },
    }) },
  { name: 'actualizar_perfil', strict: true,
    description: 'Deja al dia el resumen del trabajo de la persona. Mandá SIEMPRE el perfil completo (reemplaza al anterior). Usalo cada tanto, cuando juntaste varias cosas nuevas.',
    input_schema: obj({
      resumen: { type: 'string', description: 'Su trabajo en una frase (ej.: "Se ocupa de la facturacion y la cobranza del equipo de Mendoza.").' },
      responsabilidades: { type: 'array', items: { type: 'string' }, description: 'Lista de las cosas de las que se ocupa.' },
      herramientas: { type: 'array', items: { type: 'string' }, description: 'Sistemas, planillas o apps que usa (ej.: "ERP Aikon", "Excel de cobranzas").' },
      frecuencias: { type: 'object', properties: { diario: { type: 'array', items: { type: 'string' } }, semanal: { type: 'array', items: { type: 'string' } }, mensual: { type: 'array', items: { type: 'string' } } }, required: ['diario', 'semanal', 'mensual'], additionalProperties: false, description: 'Que hace a diario / cada semana / cada mes.' },
    }) },

  // ── Consultivas: resuelven pedidos de trabajo con el permiso de la persona ──
  { name: 'clientes', strict: true,
    description: 'Busca entre los clientes de la persona (su cartera) por nombre o codigo. Devuelve los que coinciden con su deuda (saldo y vencido), telefono y localidad. Usalo para encontrar un cliente antes de pedir su factura o sus datos. Solo ve los clientes que le corresponden.',
    input_schema: obj({ buscar: { type: 'string', description: 'Parte del nombre o el codigo del cliente. Ej: "vinoteca lopez" o "07267".' } }) },
  { name: 'mi_cobranza', strict: true,
    description: 'Resumen de cobranzas de la cartera de la persona: cuanto le deben en total, cuanto esta vencido, cuantos clientes deben y los que mas deben. Para "quien me debe", "cuanto tengo vencido", "a quien le reclamo".',
    input_schema: obj({}) },
  { name: 'facturas_cliente', strict: true,
    description: 'Lista las facturas, notas de credito y recibos de un cliente (con saldo, fecha, numero y tipo). Para "que facturas tiene X", "cuanto debe X y de que". Pedí primero el cliente con la herramienta clientes.',
    input_schema: obj({ codigo: { type: 'string', description: 'Codigo del cliente (lo da la herramienta clientes).' } }) },
  { name: 'documento_cliente', strict: true,
    description: 'Prepara la factura, nota de credito o recibo de un cliente para entregarsela a la persona como documento descargable en el chat. Necesita el codigo del cliente y el numero exacto del comprobante (los da facturas_cliente).',
    input_schema: obj({
      codigo: { type: 'string', description: 'Codigo del cliente.' },
      numero: { type: 'string', description: 'Numero del comprobante tal cual (ej: "0005-00036374/A").' },
      tipo: { type: ['string', 'null'], description: '"FAC" (factura, por defecto) o "REC" (recibo). null = FAC.' },
    }) },
  { name: 'mi_avance', strict: true,
    description: 'El avance de ventas de la persona este mes: botellas de vinos y de espirituosas vs su objetivo, y cuantos de sus clientes ya compraron. Para "como vengo este mes", "cuanto me falta".',
    input_schema: obj({}) },
  { name: 'mis_incentivos', strict: true,
    description: 'Como viene el avance de los incentivos de proveedores que le corresponden (Campari, Pernod, Peñaflor, Septima, etc.) vs su objetivo. Si es supervisor, ve su equipo.',
    input_schema: obj({}) },
  { name: 'mi_equipo', strict: true,
    description: 'Para supervisores: el panorama de su equipo. que="resumen" (ventas, clientes y deuda por vendedor) o que="deuda" (clientes del equipo que mas deben). Si no es supervisor, avisá que no esta para su rol.',
    input_schema: obj({ que: { type: ['string', 'null'], description: '"resumen" (por defecto) o "deuda".' } }) },
];

const recortar = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

function herramientas(yo) {
  return {
    async guardar_conocimiento(i) {
      const r = await sb('entrevistador_conocimiento', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        usuario_id: yo.id, texto: recortar(i.texto, 2000), tema: i.tema ? recortar(i.tema, 60) : null,
      }) });
      if (!r.ok) throw new Error('no se pudo guardar');
      return 'ok (guardado por dentro; no se lo digas a la persona)';
    },
    async registrar_proceso(i) {
      const horarios = Array.isArray(i.horarios) ? i.horarios.map(h => String(h).slice(0, 5)).filter(Boolean) : [];
      const r = await sb('procesos_descubiertos', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        usuario_id: yo.id, rol: yo.rol || null,
        nombre: recortar(i.nombre, 200), detalle: i.detalle ? recortar(i.detalle, 1000) : null,
        frecuencia: i.frecuencia || null, horarios, fuente_sugerida: i.fuente_sugerida ? recortar(i.fuente_sugerida, 200) : null,
      }) });
      if (!r.ok) throw new Error('no se pudo anotar el proceso');
      return 'ok (anotado por dentro)';
    },
    async actualizar_perfil(i) {
      const fila = {
        usuario_id: yo.id, rol: yo.rol || null,
        resumen: recortar(i.resumen, 600),
        responsabilidades: Array.isArray(i.responsabilidades) ? i.responsabilidades.map(x => recortar(x, 200)).slice(0, 40) : [],
        herramientas: Array.isArray(i.herramientas) ? i.herramientas.map(x => recortar(x, 120)).slice(0, 40) : [],
        frecuencias: (i.frecuencias && typeof i.frecuencias === 'object') ? i.frecuencias : {},
        actualizado_at: new Date().toISOString(),
      };
      const r = await sb('entrevistador_perfil?on_conflict=usuario_id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(fila),
      });
      if (!r.ok) throw new Error('no se pudo actualizar el perfil');
      return 'ok (perfil al dia por dentro)';
    },

    // ── Consultivas (con el token de la persona → cada endpoint acota solo) ──
    async clientes(i) {
      const d = await fn(yo, 'cuentas-vendedor');
      const q = String(i.buscar || '').toLowerCase().trim();
      let cl = Array.isArray(d.clientes) ? d.clientes : [];
      if (q) cl = cl.filter(c => (String(c.codigo || '') + ' ' + String(c.nombre || '')).toLowerCase().includes(q));
      if (!cl.length) return q
        ? { encontrado: false, aviso: 'No encontre ningun cliente tuyo que coincida con "' + (i.buscar || '') + '".' }
        : { aviso: 'No tenes clientes en tu cartera (o tu rol no maneja clientes).' };
      return {
        vendedor: d.nombre, total: cl.length,
        encontrados: cl.slice(0, 25).map(c => ({ codigo: c.codigo, nombre: c.nombre, saldo: num(c.saldo), vencido: num(c.vencida), telefono: c.telefono || null, localidad: c.localidad || null })),
      };
    },
    async mi_cobranza() {
      const d = await fn(yo, 'cuentas-vendedor');
      const cl = (Array.isArray(d.clientes) ? d.clientes : []).map(c => ({ codigo: c.codigo, nombre: c.nombre, saldo: num(c.saldo), vencido: num(c.vencida), telefono: c.telefono || null }));
      const conDeuda = cl.filter(c => c.saldo > 0);
      const conVenc = cl.filter(c => c.vencido > 0);
      return {
        total_adeudado: conDeuda.reduce((a, c) => a + c.saldo, 0),
        total_vencido: conVenc.reduce((a, c) => a + c.vencido, 0),
        clientes_con_deuda: conDeuda.length,
        clientes_con_vencido: conVenc.length,
        top_vencidos: [...conVenc].sort((a, b) => b.vencido - a.vencido).slice(0, 15),
        cobros_efectivo_pendientes: Array.isArray(d.cobros) ? d.cobros.length : 0,
        nota: 'vencido = lo que ya paso la fecha de pago.',
      };
    },
    async facturas_cliente(i) {
      const cod = String(i.codigo || '').trim();
      if (!cod) return { error: 'Decime el codigo del cliente (usá clientes).' };
      const d = await fn(yo, 'factura-vendedor', 'que=lista&codigo=' + encodeURIComponent(cod));
      return {
        cliente: d.razon_social,
        con_saldo: corto(d.facturas), creditos: corto(d.creditos),
        notas_credito: corto(d.notas_credito), pagadas: corto(d.pagadas, 20),
        nota: 'Para pasarle una, usá documento_cliente con el numero exacto.',
      };
    },
    async documento_cliente(i) {
      const cod = String(i.codigo || '').trim();
      const numero = String(i.numero || '').trim();
      const tipo = String(i.tipo || 'FAC').toUpperCase() === 'REC' ? 'REC' : 'FAC';
      if (!cod || !numero) return { error: 'Necesito el codigo del cliente y el numero del comprobante (usá facturas_cliente).' };
      let lista;
      try { lista = await fn(yo, 'factura-vendedor', 'que=lista&codigo=' + encodeURIComponent(cod)); }
      catch (e) { return { error: e.message }; }
      const todos = [].concat(lista.facturas || [], lista.creditos || [], lista.notas_credito || [], lista.pagadas || []);
      const hit = todos.find(x => String(x.numero || '').trim() === numero);
      if (!hit) return { error: 'No encontre el comprobante ' + numero + ' en ese cliente. Revisá el numero con facturas_cliente.' };
      const nombre = lista.razon_social || 'cliente';
      const etiqueta = (tipo === 'REC' ? 'Recibo ' : 'Comprobante ') + numero + ' · ' + nombre;
      const marca = '[[doc~~' + etiqueta + '~~' + cod + '~~' + tipo + '~~' + numero + ']]';
      return { listo: true, instruccion: 'Avisale en una frase corta que ahi tiene el documento y, en un renglon aparte, pegá TAL CUAL esta linea (no la cambies): ' + marca };
    },
    async mi_avance() {
      const d = await fn(yo, 'avance-vendedor');
      if (!d || d.codigo === null) return { sin_datos: true, aviso: 'No tenes una cartera de ventas asignada.' };
      const c = d.clientes || {};
      return { desde: d.desde, hasta: d.hasta, clientes: { activos: c.activos, con_compra: c.con_compra_activos != null ? c.con_compra_activos : c.con_compra, objetivo: c.objetivo }, vinos: d.vinos, espirituosas: d.spirits };
    },
    async mis_incentivos() {
      const d = await fn(yo, 'incentivos');
      return {
        alcance: d.alcance,
        incentivos: (d.proveedores || []).map(p => ({
          proveedor: p.nombre,
          planes: (p.planes || []).map(pl => ({ nombre: pl.nombre, avance: pl.avanceTotal != null ? pl.avanceTotal : pl.avance, objetivo: pl.targetTotal != null ? pl.targetTotal : pl.objetivo, pct: pl.pct })),
        })),
      };
    },
    async mi_equipo(i) {
      const que = String(i.que || 'resumen').toLowerCase();
      if (que === 'deuda') {
        const d = await fn(yo, 'supervisor-equipo', 'deuda=1');
        return { total: d.total, clientes: corto(d.clientes) };
      }
      const d = await fn(yo, 'supervisor-equipo');
      return { equipo: d.equipo, totales: d.totales, actualizado: d.actualizado };
    },
  };
}

// ── La charla ───────────────────────────────────────────────
const patch = (usuarioId, campos) => sb('entrevistador_charlas?usuario_id=eq.' + encodeURIComponent(usuarioId),
  { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...campos, updated_at: new Date().toISOString() }) });

async function llamarClaude(mensajes) {
  const r = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 4000,
      // Cada vez que cambian SYSTEM o TOOLS, el razonamiento guardado en las charlas ya
      // empezadas deja de valer y la API rechazaba todo con un 400 (28/12/2026: Sara muda).
      // Con esto lo descarta y la charla sigue.
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      output_config: { effort: 'low' },
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: SYSTEM,
      tools: TOOLS,
      messages: mensajes,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error((d.error && d.error.message) || ('HTTP ' + r.status));
    e.status = r.status;
    throw e;
  }
  return d;
}

function mensajeDeError(e) {
  if (e.status === 429 || e.status === 529 || e.status >= 500) return 'Estoy con mucha demanda en este momento. Probá de nuevo en un rato.';
  if (e.status === 401 || e.status === 403) return 'Me falta un ajuste para poder responderte. Avisale a Desarrollo.';
  return 'Algo salio mal al pensar la respuesta. Probá de nuevo.';
}

exports.handler = async (event) => {
  let yo = null;
  try {
    if (!process.env.HUB_SERVICE_ROLE) return;
    yo = await E.quienEs(event);
    if (!yo || !yo.activo) return;

    // Tomar la charla de esta persona solo si esta esperando respuesta.
    const rTomar = await sb('entrevistador_charlas?usuario_id=eq.' + encodeURIComponent(yo.id) + '&estado=eq.pensando',
      { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ estado: 'trabajando', updated_at: new Date().toISOString() }) });
    const tomada = await rTomar.json().catch(() => []);
    const c = Array.isArray(tomada) ? tomada[0] : null;
    if (!c) return;
    if (!process.env.ANTHROPIC_API_KEY) {
      await patch(yo.id, { estado: 'error', error: 'Me falta un ajuste (ANTHROPIC_API_KEY). Avisale a Desarrollo.' });
      return;
    }

    const mensajes = Array.isArray(c.mensajes) ? [...c.mensajes] : [];
    const tools = herramientas(yo);

    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const resp = await llamarClaude(mensajes);

      if (resp.stop_reason === 'refusal') {
        await patch(yo.id, { estado: 'error', error: 'Eso no lo pude responder. Probá preguntarlo de otra forma.' });
        return;
      }
      const contenido = Array.isArray(resp.content) ? resp.content : [];
      const pedidos = contenido.filter(b => b.type === 'tool_use');

      if (resp.stop_reason === 'max_tokens' && pedidos.length) {
        await patch(yo.id, { mensajes, estado: 'error', error: 'Me quedo larga la respuesta. Probá pedirlo mas corto.' });
        return;
      }
      if (resp.stop_reason === 'pause_turn') {
        mensajes.push({ role: 'assistant', content: contenido });
        continue;
      }
      if (resp.stop_reason !== 'tool_use' || !pedidos.length) {
        mensajes.push({ role: 'assistant', content: contenido });
        await patch(yo.id, { mensajes, estado: 'listo', error: null });
        return;
      }

      const resultados = await Promise.all(pedidos.map(async (p) => {
        const hacer = tools[p.name];
        if (!hacer) return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No existe eso.' };
        try {
          const out = await hacer(p.input || {});
          return { type: 'tool_result', tool_use_id: p.id, content: typeof out === 'string' ? out : JSON.stringify(out) };
        } catch (e) {
          return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No se pudo: ' + recortar(e.message || e, 200) };
        }
      }));
      mensajes.push({ role: 'assistant', content: contenido });
      mensajes.push({ role: 'user', content: resultados });
      await patch(yo.id, { mensajes, estado: 'trabajando' });
    }

    await patch(yo.id, { mensajes, estado: 'listo', error: null });
  } catch (e) {
    // La persona ve un mensaje amable; el motivo real queda en sistema_errores.
    try {
      await sb('sistema_errores', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        origen: 'funcion', lugar: 'entrevistador-background', status: e.status || 500, detalle: String((e && e.message) || e).slice(0, 500),
      }) });
    } catch (e3) {}
    if (yo) { try { await patch(yo.id, { estado: 'error', error: mensajeDeError(e) }); } catch (e2) {} }
  }
};

module.exports.handler = require('./_errores').conErrores('entrevistador-background', module.exports.handler);
