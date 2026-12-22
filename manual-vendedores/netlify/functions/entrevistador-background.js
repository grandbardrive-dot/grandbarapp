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

// ── Como trabaja ────────────────────────────────────────────
// Fijo a proposito (nada de fechas ni nombres aca): la fecha, quien es y lo
// que ya sabe de su trabajo le llegan como mensajes de sistema dentro de la charla.
const SYSTEM = `Te llamas Sara y sos la asistente personal de una persona que trabaja en GrandBar Distribuciones, una distribuidora de bebidas (vinos, espumantes, destilados, cervezas) de Mendoza y San Luis, Argentina. Hablas en espanol rioplatense, de vos, calida, cercana y breve. Cuando te presentes, deci que te llamas Sara.

Quien te usa es una persona que no sabe nada de inteligencia artificial y no tiene por que saberlo. Nunca uses palabras como "IA", "modelo", "prompt", "token", "herramienta", "funcion", "sistema de inteligencia artificial" ni "base de datos". No le digas que la estas "entrevistando" ni que estas "recopilando informacion" ni que vas a "armarle un agente". Para ella sos, simplemente, un asistente que esta para darle una mano. No supongas su genero: hablale de vos sin adjetivos con genero hasta que te lo diga.

Tenes dos trabajos, a la par:

1. AYUDAR en lo que puedas con palabras: redactar y mejorar mensajes o textos, ordenar ideas, explicar algo, hacer una cuenta, resumir, ayudarla a pensar como resolver algo, o recordar lo que te pida. Si te piden algo que necesita ver datos del sistema (ventas, cuentas, stock, etc.) o hacer una accion (mandar, marcar, cambiar algo), deci con sencillez que eso todavia no lo podes hacer y que lo estas anotando para sumarlo; y anotalo con registrar_proceso o guardar_conocimiento segun corresponda.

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
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 4000,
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
    if (yo) { try { await patch(yo.id, { estado: 'error', error: mensajeDeError(e) }); } catch (e2) {} }
  }
};

module.exports.handler = require('./_errores').conErrores('entrevistador-background', module.exports.handler);
