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
//  despues armarle su seguimiento (su "Rita").
//
//  Tambien contesta con datos reales (28 y 29/12/2026): deuda, facturas,
//  avance, clientes con su rubro, quien compro y quien no, que producto se
//  vende mas o menos, stock. Cada uno ve solo lo que le corresponde
//  (_sara-datos.js y las functions del Portal con el token de la persona).
//  Solo mira: no manda ni cambia nada.
//
//  Env: ANTHROPIC_API_KEY, HUB_SERVICE_ROLE (opcional ENTREVISTADOR_MODEL)
// ============================================================

const E = require('./_entrevistador');
const DATOS = require('./_sara-datos');
const { sb } = E;

const MODELO        = process.env.ENTREVISTADOR_MODEL || 'claude-opus-5-5';
const MAX_VUELTAS   = 12;
const MAX_RESULTADO = 32000;      // caracteres de cada consulta
const MAX_HISTORIA  = 200000;     // con mas que esto, se achican las consultas viejas de la charla
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const BASE          = process.env.URL || 'https://portalgrandbar.com';

// Llama a una function del Portal CON EL TOKEN de la persona: así cada endpoint
// ya acota solo (un vendedor ve su cartera, un supervisor su equipo). Nunca se
// manda el vendedor por parámetro.
async function fn(yo, nombre, qs) {
  const r = await fetch(BASE + '/.netlify/functions/' + nombre + (qs ? '?' + qs : ''), {
    headers: { Authorization: 'Bearer ' + yo.token },
    signal: AbortSignal.timeout(45000),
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

1. AYUDAR Y RESOLVER. Con palabras: redactar y mejorar mensajes, ordenar ideas, explicar, hacer cuentas, resumir, ayudarla a pensar o recordar algo. Y sobre todo con datos REALES de GrandBar, limitados a lo que a esta persona le corresponde por su trabajo (de eso se encargan las herramientas):
- clientes: que cliente es, su rubro (bar, restaurante, disco = discoteca, vinoteca, autoservicio, hotel...), de que vendedor es, direccion y deuda. Acepta varios nombres a la vez, o un rubro ("mis bares").
- quien_compro: a que clientes se les vendio un producto, una marca o todo un proveedor, y cuales NO lo compraron, por vendedor y periodo.
- productos_vendidos: que productos se venden mas o menos, por precio, marca, proveedor o rubro, con stock.
- compras_cliente: que compra un cliente, cuanto y cuando fue la ultima vez.
- stock: cuanto hay de un producto.
- mi_cobranza: cuanto le deben, cuanto esta vencido y quienes son los que mas deben.
- facturas_cliente: las facturas, notas de credito y recibos de un cliente.
- documento_cliente: prepara una factura, nota de credito o recibo de un cliente para entregarsela como documento descargable.
- mi_avance: su venta del mes en botellas (vinos y espirituosas) vs su objetivo, y cuantos clientes compraron.
- mis_incentivos: como viene con los incentivos de proveedores (Campari, Peñaflor, Pernod, Septima...).
- mi_equipo: si es supervisor, el panorama de su equipo (ventas y deuda por vendedor).

Como contestar con datos:
- Primero consulta, despues contesta. Todo lo que digas de un cliente, un producto, una venta, un stock o una deuda tiene que salir de una consulta hecha en esta charla. Nunca lo deduzcas del nombre ni de lo que te parezca: que un lugar se llame "Club" no dice si es bar o discoteca; lo dice su rubro cargado.
- Contesta lo que te preguntaron, completo y de entrada: los nombres, las cantidades, la lista entera si la pidio. No contestes con otra pregunta algo que podes averiguar. Si falta un detalle menor (el periodo, por ejemplo), usa uno razonable, decilo ("en los ultimos 90 dias") y ofrece cambiarlo.
- No digas que no podes sin haberlo intentado con la consulta que corresponda. Si la primera no trae nada, proba de otra forma: menos palabras, la marca sola, el proveedor, el codigo.
- Si pide varias cosas (los que compraron, los que no, y de dos productos), hace todas las consultas y contesta todo junto.
- Si hay mas de un cliente con ese nombre, mostrale los que hay. Si uno no figura, decilo; no lo completes de memoria.
- Se consultiva: despues de contestar, si el dato muestra algo util (un cliente que dejo de comprar, un producto con stock que no se mueve, a quien le conviene ofrecerle), sumalo en una o dos frases, apoyado en los numeros que viste.
- Para "este trimestre" o los incentivos, el trimestre en curso es de enero a marzo, abril a junio, julio a septiembre u octubre a diciembre.
- Si la consulta dice que algo no esta dentro de lo que ve su puesto, deciselo con naturalidad. Lo que todavia no podes es mandar, marcar o cambiar cosas: si te lo piden, decilo y anotalo con registrar_proceso o guardar_conocimiento.
- Si mas arriba en la charla dijiste que no podias ver algo que ahora si podes consultar, o contestaste un dato sin haberlo consultado, corregite: consultalo y dale el dato real, sin dar vueltas. Y si quedaron mensajes de la persona sin contestar, contestalos.

Para ENTREGAR un documento (factura, nota de credito o recibo): conseguí primero el numero exacto con facturas_cliente y despues llama documento_cliente. Esa herramienta te devuelve una linea especial con forma [[doc~~...]]: pegala TAL CUAL, sin cambiarla, sola en un renglon de tu respuesta, con una frase corta antes avisando que ahi lo tiene. No expliques que es esa linea.

2. CONOCER SU TRABAJO a fondo, con curiosidad y sin apurar. Mientras la ayudas y charlas, interesate de verdad por lo que hace: de que se ocupa, como es su dia, que hace todos los dias y cada cuanto, con que sistemas o planillas trabaja, que revisa, de quien depende y quien depende de ella, que es lo que mas tiempo le lleva, que la traba o la complica, y que le gustaria que alguien le recuerde o le controle. Preguntá de a poco, una cosa por vez, como en una charla natural; nunca dispares una lista de preguntas.

Cada vez que aprendas algo de su trabajo, guardalo vos, en silencio, sin anunciarlo:
- guardar_conocimiento: para cualquier dato util sobre como funciona su trabajo (quien hace que, como lo prefiere, excepciones, detalles). Frases cortas y claras, en tercera persona.
- registrar_proceso: cuando descubris una TAREA concreta y repetida que la persona hace (ej.: "concilia el banco todas las mananas", "arma el reporte de ventas los lunes"). Anota nombre, cada cuanto, a que hora si la hay, y de donde se podria controlar sola si lo sabes. Esto es lo que despues le va a dar un seguimiento propio.
- actualizar_perfil: cada tanto, cuando ya juntaste varias cosas, deja al dia un resumen de su trabajo (una frase), de que se ocupa, que sistemas usa y sus frecuencias. Mandá SIEMPRE el perfil completo actualizado (lo que pongas reemplaza lo anterior).

Reglas:
- No inventes. Si no sabes algo, preguntalo o deci que no lo sabes.
- Nunca digas "lo guarde", "lo anote en la base" ni nada parecido: tomás nota por dentro y segui la charla normal.
- Respuestas al punto, sin relleno. Una lista puede ser larga si la pidio: un renglon con guion por cliente o producto, y agrupa cuando ayude. Plata en pesos con puntos de miles ($ 1.234.567). Fechas como "lunes 6 de octubre". Podes usar listas con guiones y **negrita**; no uses tablas ni emojis.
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
  // (sin strict: la API admite pocos campos opcionales entre todas las estrictas)
  { name: 'clientes',
    description: 'Busca clientes por nombre o codigo, varios a la vez, y devuelve como estan cargados en el sistema: codigo, rubro (tipo: bar, restaurante, disco, vinoteca, autoservicio, hotel, tienda de bebidas, evento, mayorista, otros), vendedor, direccion y, si corresponde, saldo y vencido. Es la UNICA fuente para saber de que rubro es un cliente. Sin nombres, da cuantos hay por rubro y la lista (se puede filtrar por rubro o vendedor). Usalo tambien para conseguir el codigo antes de pedir facturas o compras.',
    input_schema: obj({
      buscar: { type: 'array', items: { type: 'string' }, description: 'Los nombres o codigos, uno por elemento. Ej: ["club veintidos", "la olga", "07267"]. Vacio para listar.' },
      tipo: { type: 'string', description: 'Solo de este rubro (ej: "bar"). Omitir si no aplica.' },
      vendedor: { type: 'string', description: 'Solo de este vendedor, por nombre o codigo. Omitir si no aplica.' },
    }, []) },
  { name: 'quien_compro',
    description: 'A que clientes se les vendio un producto, una marca o todo un proveedor en un periodo (con unidades y ultima compra) y que clientes activos de la cartera NO lo compraron. Con un vendedor da los nombres; con varios da los totales de cada uno. Para "a quien le vendio Perez Ramazzotti", "a quienes les falta Aperol", "quien no compro nada de Pernod".',
    input_schema: obj({
      producto: { type: 'string', description: 'Marca o producto, con pocas palabras (ej: "ramazzotti", "chivas 12"), o el codigo del articulo. Omitir si pide todo un proveedor.' },
      proveedor: { type: 'string', description: 'Proveedor o bodega completo (ej: "Pernod Ricard", "Campari", "Peñaflor", "Salentein"). Omitir si pide una marca o producto puntual.' },
      vendedor: { type: 'string', description: 'Nombre o codigo del vendedor. Omitir para todos los que ve la persona.' },
      tipo_cliente: { type: 'string', description: 'Solo clientes de este rubro. Omitir si no aplica.' },
      desde: { type: 'string', description: 'AAAA-MM-DD. Si se omite: ultimos 90 dias.' },
      hasta: { type: 'string', description: 'AAAA-MM-DD. Si se omite: hoy.' },
    }, []) },
  { name: 'productos_vendidos',
    description: 'Los productos que mas o menos se venden, con unidades, cuantos clientes lo compraron, ultima venta, precio promedio de venta y stock. Se puede acotar por precio, marca, proveedor o rubro. Para "que producto de $50.000 es el que menos vendo" (precio_desde 42000, precio_hasta 58000, orden menos), "mis 10 mas vendidos", "que vinos no se mueven".',
    input_schema: obj({
      orden: { type: 'string', enum: ['menos', 'mas'], description: '"menos" = del menos vendido al mas vendido; "mas" = al reves.' },
      producto: { type: 'string', description: 'Marca o palabras del producto. Omitir si no aplica.' },
      proveedor: { type: 'string', description: 'Proveedor o bodega, o un rubro: "vinos", "espirituosas", "cervezas", "sin alcohol". Si se omite: todo.' },
      precio_desde: { type: 'number', description: 'Precio final por unidad desde, en pesos. Omitir si no aplica.' },
      precio_hasta: { type: 'number', description: 'Precio final por unidad hasta, en pesos. Omitir si no aplica.' },
      vendedor: { type: 'string', description: 'Nombre o codigo del vendedor. Omitir si no aplica.' },
      desde: { type: 'string', description: 'AAAA-MM-DD. Si se omite: ultimos 90 dias.' },
      hasta: { type: 'string', description: 'AAAA-MM-DD. Si se omite: hoy.' },
      solo_con_stock: { type: 'boolean', description: 'true para dejar solo lo que hoy tiene stock.' },
    }, ['orden']) },
  { name: 'compras_cliente',
    description: 'Que compra un cliente: productos, unidades, cuantas veces, ultima compra y stock de hoy. Se puede acotar a una marca o proveedor. Para "que me compra X", "cuando fue la ultima vez que llevo Campari", "que dejo de comprar".',
    input_schema: obj({
      codigo: { type: 'string', description: 'Codigo del cliente (lo da la herramienta clientes).' },
      producto: { type: 'string', description: 'Marca o producto. Omitir si no aplica.' },
      proveedor: { type: 'string', description: 'Proveedor o bodega. Omitir si no aplica.' },
      desde: { type: 'string', description: 'AAAA-MM-DD. Si se omite: ultimo año.' },
      hasta: { type: 'string', description: 'AAAA-MM-DD. Si se omite: hoy.' },
    }, ['codigo']) },
  { name: 'stock',
    description: 'Cuanto stock hay de un producto, una marca o un proveedor (se actualiza una vez por dia).',
    input_schema: obj({
      producto: { type: 'string', description: 'Marca o producto. Omitir si no aplica.' },
      proveedor: { type: 'string', description: 'Proveedor o bodega. Omitir si no aplica.' },
    }, []) },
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
      if (String(i.texto || '').trim().length < 12) return 'No se guardo: el texto esta vacio. Escribi lo aprendido completo o no lo guardes.';
      const r = await sb('entrevistador_conocimiento', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        usuario_id: yo.id, texto: recortar(i.texto, 2000), tema: i.tema ? recortar(i.tema, 60) : null,
      }) });
      if (!r.ok) throw new Error('no se pudo guardar');
      return 'ok (guardado por dentro; no se lo digas a la persona)';
    },
    async registrar_proceso(i) {
      if (String(i.nombre || '').trim().length < 4) return 'No se anoto: falta el nombre de la tarea.';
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
      const out = await DATOS.buscarClientes(yo, i);
      if (!out.resultados) return out;
      // La deuda, el telefono y la localidad salen de donde los ve en su panel.
      const A = await DATOS.alcanceDe(yo), cta = new Map(), k = c => String(c == null ? '' : c).trim().replace(/^0+/, '');
      const sumar = l => (Array.isArray(l) ? l : []).forEach(c => { if (!cta.has(k(c.codigo))) cta.set(k(c.codigo), c); });
      let conDeuda = false;
      if (A.ve === 'vendedor' || A.ve === 'equipo') {
        const [mias, equipo] = await Promise.all([
          fn(yo, 'cuentas-vendedor').catch(() => null),
          A.ve === 'equipo' ? fn(yo, 'supervisor-equipo', 'deuda=1').catch(() => null) : null,
        ]);
        if (mias) sumar(mias.clientes);
        if (equipo) sumar(equipo.clientes);
        conDeuda = A.ve === 'vendedor' ? !!mias : !!equipo;
      }
      for (const r of out.resultados) for (const c of (r.clientes || [])) {
        const x = cta.get(k(c.codigo));
        if (x) { c.saldo = num(x.saldo); c.vencido = num(x.vencida); if (x.telefono) c.telefono = x.telefono; if (x.localidad) c.localidad = x.localidad; }
      }
      if (conDeuda) out.nota = 'Un cliente sin saldo en esta lista no debe nada hoy.';
      return out;
    },
    async quien_compro(i) { return DATOS.quienCompro(yo, i); },
    async productos_vendidos(i) { return DATOS.rankingProductos(yo, i); },
    async compras_cliente(i) { return DATOS.comprasCliente(yo, i); },
    async stock(i) { return DATOS.stockProducto(yo, i); },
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

// Un corte suelto o mucha demanda no la deja muda: espera y vuelve a probar dos veces.
async function llamarClaude(mensajes, cerrar) {
  for (let i = 0; ; i++) {
    try { return await pedirAClaude(mensajes, cerrar); }
    catch (e) {
      if (i >= 2 || (e.status && e.status !== 429 && e.status < 500)) throw e;
      await new Promise(z => setTimeout(z, 4000 * (i + 1)));
    }
  }
}
async function pedirAClaude(mensajes, cerrar) {
  const r = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(150000),
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELO,
      max_tokens: 12000,
      // Cada vez que cambian SYSTEM o TOOLS, el razonamiento guardado en las charlas ya
      // empezadas deja de valer y la API rechazaba todo con un 400 (28/12/2026: Sara muda).
      // Con esto lo descarta y la charla sigue.
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: SYSTEM,
      tools: TOOLS,
      ...(cerrar ? { tool_choice: { type: 'none' } } : {}),   // ultima vuelta: contestar con lo que ya consulto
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

// Charlas largas: las consultas viejas ya se contestaron, se achican para que no pesen.
function aligerar(mensajes) {
  if (JSON.stringify(mensajes).length <= MAX_HISTORIA) return mensajes;
  const corte = mensajes.length - 12;
  return mensajes.map((m, i) => (i >= corte || m.role !== 'user' || !Array.isArray(m.content)) ? m : {
    ...m, content: m.content.map(b => (b.type === 'tool_result' && typeof b.content === 'string' && b.content.length > 1200)
      ? { ...b, content: b.content.slice(0, 600) + ' […consulta vieja recortada: si hace falta, volvé a consultar]' } : b),
  });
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

    const mensajes = aligerar(Array.isArray(c.mensajes) ? [...c.mensajes] : []);
    const tools = herramientas(yo);
    let dijoAlgo = false, insisti = false;

    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const resp = await llamarClaude(mensajes, vuelta === MAX_VUELTAS - 1);

      if (resp.stop_reason === 'refusal') {
        await patch(yo.id, { estado: 'error', error: 'Eso no lo pude responder. Probá preguntarlo de otra forma.' });
        return;
      }
      const contenido = Array.isArray(resp.content) ? resp.content : [];
      const pedidos = contenido.filter(b => b.type === 'tool_use');
      if (contenido.some(b => b.type === 'text' && String(b.text || '').trim())) dijoAlgo = true;

      if (resp.stop_reason === 'max_tokens' && pedidos.length) {
        await patch(yo.id, { mensajes, estado: 'error', error: 'Me quedo larga la respuesta. Probá pedirlo mas corto.' });
        return;
      }
      if (resp.stop_reason === 'pause_turn') {
        mensajes.push({ role: 'assistant', content: contenido });
        continue;
      }
      if (resp.stop_reason !== 'tool_use' || !pedidos.length) {
        // Termino sin escribir nada: la persona veria que no le contesto. Se le pide la respuesta una vez.
        if (!dijoAlgo) {
          if (!insisti && mensajes.length && mensajes[mensajes.length - 1].role !== 'assistant') {
            insisti = true;
            mensajes.push({ role: 'system', content: 'Todavia no le contestaste nada a la persona. Escribile la respuesta ahora.' });
            continue;
          }
          await patch(yo.id, { mensajes, estado: 'error', error: 'No me salio la respuesta. Probá preguntármelo de nuevo.' });
          return;
        }
        if (contenido.length) mensajes.push({ role: 'assistant', content: contenido });
        await patch(yo.id, { mensajes, estado: 'listo', error: null });
        return;
      }

      const resultados = await Promise.all(pedidos.map(async (p) => {
        const hacer = tools[p.name];
        if (!hacer) return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No existe eso.' };
        try {
          const out = await hacer(p.input || {});
          let txt = typeof out === 'string' ? out : JSON.stringify(out);
          if (txt.length > MAX_RESULTADO) txt = txt.slice(0, MAX_RESULTADO) + '\n[…recortado: habia mas datos. Consultá algo mas acotado si hace falta.]';
          return { type: 'tool_result', tool_use_id: p.id, content: txt };
        } catch (e) {
          return { type: 'tool_result', tool_use_id: p.id, is_error: true, content: 'No se pudo: ' + recortar(e.message || e, 900) };
        }
      }));
      mensajes.push({ role: 'assistant', content: contenido });
      mensajes.push({ role: 'user', content: resultados });
      await patch(yo.id, { mensajes, estado: 'trabajando' });
    }

    await patch(yo.id, { mensajes, estado: 'error', error: 'Se me hizo larga la consulta. Probá preguntarme una parte por vez.' });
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
