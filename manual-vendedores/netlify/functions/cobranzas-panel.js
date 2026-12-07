// ============================================================
//  GrandBar Hub · Function · cobranzas-panel
//  Los datos de la sección Cobranzas del Portal.
//
//  Las tablas viven en el proyecto de Cobranzas (qpaoyfubyaloyhepatlm) y están
//  protegidas con una regla es_admin() de ESE sistema: desde el navegador no se
//  leen. Acá se leen del lado del servidor con la llave de servicio, y antes de
//  responder se verifica quién pregunta con su token del Portal y su rol.
//
//  Los nombres de las columnas salen de los esquemas reales
//  (APP COBRANZAS/app/db/*.sql), no de suponer:
//    cuentas_cubo    codigo, nombre, saldo, vencida, vendedor, equipo, actualizado
//    clientes        id, nombre, comercio, cuit, whatsapp, estado, limite_credito,
//                    saldo_cc, deuda_vencida, tope_deuda_vencida, created_at
//    facturas        codigo, numero, tipo, fecha, vencimiento, importe, saldo
//    cobros_efectivo id, codigo, cliente_nombre, monto, facturas, vendedor,
//                    telefono, estado, nota, created_at, cobrado_at
//    comprobantes    id, cliente_id, concepto, archivo_url, estado, created_at
//    reclamos        id, asunto, factura, estado, updated_at, cliente_id
//
//    GET  ?que=resumen | clientes | cliente&codigo= | bloquear | efectivo
//                      | supervision | reclamos | whatsapp | estadisticas
//                      | por-supervisor (solo Dirección)
//    POST {accion:'bloquear'|'desbloquear', id}
//         {accion:'cobro-cobrado'|'cobro-cancelado', id}
//         {accion:'reclamo-estado', id, estado}
//  Sobre comprobantes no hay ninguna accion: aceptarlos o rechazarlos lo opera
//  tesoreria desde cobranzas-tesoreria. Aca la revision solo se supervisa.
//
//  Env: COBRANZAS_SERVICE_ROLE (ya usada por cuentas-vendedor y cobranzas-tesoreria)
//
//  Zona (19/10/2026): un usuario con región en su perfil ve solo esa zona
//  (Romina, administración de San Luis = tesorería + región san_luis). Sin
//  región se ve todo, como siempre. Ver _zona-cobranzas.js.
//
//  Rol reclamos (03/11/2026): Agostina cubre a Brenda solo en Reclamos. Lee el
//  resumen (solo reclamos abiertos) y los reclamos, y puede responder y cambiar
//  el estado; desde el 12/11/2026 también lee la bandeja de WhatsApp y desde el
//  07/12/2026 Supervisión de cobranzas (solo lectura). Cualquier otra lectura o
//  acción le devuelve 403.
// ============================================================

const { zonaDe, armarZona } = require('./_zona-cobranzas');
const compVend = require('./_comp-vendedor');
const { miraDireccion } = require('./_ver-direccion');   // Sebastián: panel de Dirección solo para mirar (01/12/2026)
const { filtroVigentes } = require('./_cuentas-vigentes');
const { regionDe } = require('./_equipo');
const { armarMoraEquipos } = require('./_mora-equipos');
const { armarPagoEfectivo, chequesRecibidos } = require('./_pago-efectivo');
// Cuentas de gestión, no son vendedores: en el cuadro por supervisor van aparte (07/12/2026).
const GESTION_COB = { '021': 'Gestión judicial', '022': 'Incobrables', '023': 'Gestión administrativa' };

const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const COB_URL  = 'https://qpaoyfubyaloyhepatlm.supabase.co';
// El manual: de acá salen los NOMBRES de los vendedores (comprobantes guarda el código).
const MAN_URL  = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_ANON = 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const ROLES_OK = ['tesoreria', 'administracion', 'admin', 'desarrollo', 'diseno', 'direccion', 'reclamos'];
// Rol reclamos (03/11/2026): Agostina, que cubre a Brenda, tiene solo Reclamos. Ahí hace lo
// mismo que Brenda (ver, responder, cambiar el estado); el resto del panel no se le sirve.
const SOLO_RECLAMOS_ACC = ['reclamo-estado', 'reclamo-responder'];
// Dirección (Fernando, rol admin) mira y no toca: ni reclamos, ni bloqueos, ni planillas (23/10/2026).
const SOLO_MIRA = ['admin', 'direccion', 'duenio'];
const POR_PAGINA = 50;

const json = (s, b) => ({
  statusCode: s,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(b),
});

exports.handler = async (event) => {
  try {
    const service = process.env.COBRANZAS_SERVICE_ROLE;
    if (!service) return json(500, { error: 'Falta configurar COBRANZAS_SERVICE_ROLE en Netlify.' });

    // ── Quién pregunta (no se confía en nada que mande el navegador) ──
    const token = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return json(401, { error: 'Sin sesión.' });

    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión. Volvé a entrar al Portal.' });
    const user = await uRes.json();

    const pRes = await fetch(HUB_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=rol,nombre,region',
      { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    const perfil = ((await pRes.json()) || [])[0] || {};
    const rol = miraDireccion(user.email) ? 'direccion' : String(perfil.rol || '').toLowerCase();
    if (!ROLES_OK.includes(rol)) return json(403, { error: 'Esta sección es del área de administración y cobranzas.' });

    const cob = (path, opts = {}) => fetch(COB_URL + '/rest/v1/' + path, {
      ...opts,
      headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const leer = async (path) => { const r = await cob(path); return r.ok ? await r.json() : []; };

    // La base corta en 1000 filas por consulta y NO avisa: contesta 200 con las
    // primeras 1000. Un "limit=2000" no sirve de nada. Para lo que se suma entero
    // —la cartera, la deuda vencida— hay que pedirlo por páginas, o los totales
    // salen cortados sin que nada falle.
    const leerTodo = async (path, tope = 20000) => {
      const filas = [], tam = 1000;
      for (let desde = 0; desde < tope; desde += tam) {
        const r = await cob(path, { headers: { 'Range-Unit': 'items', Range: desde + '-' + (desde + tam - 1) } });
        if (!r.ok) break;
        const lote = await r.json();
        if (!Array.isArray(lote) || !lote.length) break;
        filas.push(...lote);
        if (lote.length < tam) break;
      }
      return filas;
    };
    // Ojo: cada tabla tiene su propia clave. cuentas_cubo no tiene columna 'id'
    // (su clave es el codigo), asi que pedir 'select=id' devolvia un error y el
    // contador quedaba en cero sin que se notara.
    const contar = async (tabla, filtro, clave) => {
      const r = await cob(tabla + '?select=' + (clave || 'id') + (filtro ? '&' + filtro : ''), { headers: { Prefer: 'count=exact', Range: '0-0' } });
      return Number((r.headers.get('content-range') || '*/0').split('/')[1]) || 0;
    };

    // Zona del usuario: null = ve todo. Con zona, cada lectura se recorta y cada
    // escritura se controla (no se puede tocar un cliente de la otra zona).
    const Z = await armarZona(zonaDe(perfil), leerTodo);
    // Dirección (Fernando) cuenta solo las cuentas que CUBO sigue devolviendo, las activas
    // (17/11/2026, _cuentas-vigentes.js). El resto de los roles sigue viendo todas.
    const VIG = SOLO_MIRA.includes(rol) ? await filtroVigentes(cob) : '';
    const conVig = f => (VIG ? (f ? f + '&' : '') + VIG : f);
    const fuera = () => json(403, { error: 'Eso no es de ' + Z.nombre + '.' });
    // Planillas de rendición (26/10/2026): las de los vendedores de San Luis las procesa solo
    // Romina. Tesorería sin región (Mónica) ve las de Mendoza; Brenda, Dirección y Desarrollo,
    // todas. Se arma solo cuando se piden planillas (leer la cartera entera tarda).
    let _zp;
    const zonaPlanillas = async () => (_zp !== undefined ? _zp : (_zp = Z || (rol === 'tesoreria' ? await armarZona('mendoza', leerTodo) : null)));

    // ══════════ ESCRITURA ══════════
    if (event.httpMethod === 'POST') {
      if (SOLO_MIRA.includes(rol)) return json(403, { error: 'Desde el panel de Dirección se mira, no se modifica.' });
      const b = JSON.parse(event.body || '{}');
      if (rol === 'reclamos' && !SOLO_RECLAMOS_ACC.includes(b.accion)) return json(403, { error: 'Tu usuario tiene solo la sección Reclamos.' });
      const patch = async (tabla, filtro, campos, queEs) => {
        const r = await cob(tabla + '?' + filtro, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(campos) });
        const filas = await r.json();
        if (!r.ok) return json(400, { error: filas.message || 'No se pudo guardar.' });
        if (!filas.length) return json(404, { error: queEs + ' ya no existe.' });
        return json(200, { ok: true, fila: filas[0] });
      };

      // Con zona: la fila tiene que ser de esa zona (se mira en la base, no lo que manda el navegador).
      const deLaZona = async (tabla, id) => {
        if (!Z) return true;
        if (tabla === 'clientes') return Z.cliOk(id);
        const f0 = (await leer(tabla + '?select=codigo,cliente_id&id=eq.' + encodeURIComponent(id)))[0];
        return !f0 || Z.filaOk(f0);
      };

      if (b.accion === 'bloquear' || b.accion === 'desbloquear') {
        if (!b.id) return json(400, { error: 'Falta el cliente.' });
        if (!(await deLaZona('clientes', b.id))) return fuera();
        return patch('clientes', 'id=eq.' + encodeURIComponent(b.id),
          { estado: b.accion === 'bloquear' ? 'bloqueado' : 'aprobado' }, 'Ese cliente');
      }
      if (b.accion === 'cobro-cobrado' || b.accion === 'cobro-cancelado') {
        if (!b.id) return json(400, { error: 'Falta el cobro.' });
        if (!(await deLaZona('cobros_efectivo', b.id))) return fuera();
        return patch('cobros_efectivo', 'id=eq.' + encodeURIComponent(b.id),
          b.accion === 'cobro-cobrado' ? { estado: 'cobrado', cobrado_at: new Date().toISOString() } : { estado: 'cancelado' },
          'Ese cobro');
      }
      if (b.accion === 'reclamo-estado') {
        if (!b.id || !b.estado) return json(400, { error: 'Falta el reclamo o el estado.' });
        if (!(await deLaZona('reclamos', b.id))) return fuera();
        return patch('reclamos', 'id=eq.' + encodeURIComponent(b.id),
          { estado: b.estado, updated_at: new Date().toISOString() }, 'Ese reclamo');
      }
      // Responderle al cliente en su reclamo: se guarda como mensaje nuestro
      // (autor='admin') y el cliente lo ve en su portal, en el mismo chat.
      if (b.accion === 'reclamo-responder') {
        const texto = String(b.texto || '').trim();
        if (!b.id) return json(400, { error: 'Falta el reclamo.' });
        if (!(await deLaZona('reclamos', b.id))) return fuera();
        if (!texto && !b.archivo_base64) return json(400, { error: 'Escribí un mensaje o adjuntá un archivo.' });
        // Adjunto opcional: lo subimos al bucket público con la llave del servidor.
        let archivo_url = null;
        if (b.archivo_base64) {
          let bytes; try { bytes = Buffer.from(String(b.archivo_base64).replace(/^data:[^,]*,/, ''), 'base64'); } catch (_) { bytes = null; }
          if (!bytes || !bytes.length) return json(400, { error: 'El archivo adjunto es inválido.' });
          if (bytes.length > 5 * 1024 * 1024) return json(413, { error: 'El adjunto es muy grande (máx 5 MB).' });
          const mime = String(b.archivo_mime || 'application/octet-stream').split(';')[0];
          const m = String(b.archivo_nombre || '').match(/\.([a-z0-9]{1,5})$/i);
          const ext = m ? m[1].toLowerCase() : ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime] || 'bin');
          const path = 'reclamos/' + encodeURIComponent(b.id) + '/' + Date.now() + '.' + ext;
          const up = await fetch(COB_URL + '/storage/v1/object/comprobantes/' + path, {
            method: 'POST', headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': mime, 'x-upsert': 'true' }, body: bytes });
          if (!up.ok) return json(502, { error: 'No se pudo subir el adjunto: ' + (await up.text()).slice(0, 150) });
          archivo_url = COB_URL + '/storage/v1/object/public/comprobantes/' + path;
        }
        const ins = await cob('reclamos_mensajes', { method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ reclamo_id: b.id, autor: 'admin', texto: texto || null, archivo_url }) });
        const filas = await ins.json();
        if (!ins.ok) return json(400, { error: (filas && filas.message) || 'No se pudo enviar la respuesta.' });
        // Bump de updated_at (para que suba en la lista) y, si estaba 'abierto', pasa a 'en_curso'.
        await cob('reclamos?id=eq.' + encodeURIComponent(b.id), { method: 'PATCH', body: JSON.stringify({ updated_at: new Date().toISOString() }) });
        await cob('reclamos?id=eq.' + encodeURIComponent(b.id) + '&estado=eq.abierto', { method: 'PATCH', body: JSON.stringify({ estado: 'en_curso' }) });
        return json(200, { ok: true, mensaje: filas[0] || null });
      }
      // Moni marca una fila de la planilla de rendición como procesada y/o deja observaciones.
      if (b.accion === 'planilla-marcar') {
        if (!b.id) return json(400, { error: 'Falta la fila.' });
        // Con zona, la fila tiene que ser de una planilla de un vendedor de esa zona.
        const ZP = await zonaPlanillas();
        if (ZP) {
          const fila = (await leer('planilla_cobranzas?select=vendedor&id=eq.' + encodeURIComponent(b.id)))[0];
          if (fila && !ZP.vendOk(fila.vendedor)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        }
        const campos = {};
        if ('procesado' in b) {
          campos.procesado = !!b.procesado;
          campos.procesado_at = b.procesado ? new Date().toISOString() : null;
          campos.procesado_por = b.procesado ? (perfil.nombre || null) : null;
        }
        if ('observaciones' in b) campos.observaciones = b.observaciones ? String(b.observaciones).slice(0, 500) : null;
        // El recibo lo completa solo recibos-erp-background; si Moni lo escribe o lo borra a
        // mano, queda como suyo y el automático no lo vuelve a tocar.
        if ('recibo' in b) {
          campos.recibo = b.recibo ? String(b.recibo).trim().slice(0, 120) : null;
          campos.recibo_auto = false;
          campos.recibo_erp = null;
        }
        if (!Object.keys(campos).length) return json(400, { error: 'Nada para guardar.' });
        return patch('planilla_cobranzas', 'id=eq.' + encodeURIComponent(b.id), campos, 'Esa fila');
      }
      // Moni/administración CORRIGE los montos de una fila (cuando el vendedor se confundió
      // y el arqueo no da). Mismos permisos y zona que marcar. Queda registrado quién editó.
      // El envío guarda una foto (cantidad de filas y totales) que muestra la tarjeta de la
      // lista: al corregir o borrar una fila se vuelve a calcular desde las filas reales.
      const recalcEnvio = async (vend, fecha) => {
        const MONEY_P = ['importe', 'efectivo', 'cheques', 'retenciones', 'transferencia', 'tarjeta', 'echeq'];
        const rows = await leer('planilla_cobranzas?select=' + MONEY_P.join(',') + '&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha));
        const totales = {}; MONEY_P.forEach(k => { totales[k] = 0; });
        rows.forEach(r => MONEY_P.forEach(k => { totales[k] += Number(r[k]) || 0; }));
        await cob('planilla_envios?vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha),
          { method: 'PATCH', body: JSON.stringify({ filas: rows.length, totales }) });
      };
      // Moni/administración BORRA una fila (ej. cargada dos veces). Antes de borrarla se guarda
      // una copia completa en planilla_borradas (respaldo: qué se borró, quién y cuándo).
      // N° de planilla (29/10/2026): lo cargan Mónica y Romina para después buscarla por ese
      // número. Va en el envío (una planilla = vendedor + fecha). Vacío = se borra.
      if (b.accion === 'planilla-numero') {
        const vend = String(b.vendedor || '').trim(), fecha = String(b.fecha || '').trim();
        if (!vend || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return json(400, { error: 'Falta el vendedor o la fecha de la planilla.' });
        const ZP = await zonaPlanillas();
        if (ZP && !ZP.vendOk(vend)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        const numero = String(b.numero == null ? '' : b.numero).trim().slice(0, 40) || null;
        // Si ya hay otra planilla con ese número, se avisa (no se bloquea: puede ser a propósito).
        let repetida = null;
        if (numero) {
          const otras = await leer('planilla_envios?select=vendedor,vendedor_nombre,fecha_rendicion&numero=ilike.' + encodeURIComponent(numero.replace(/[%*_]/g, '')) + '&limit=5');
          repetida = otras.find(o => !(String(o.vendedor) === vend && String(o.fecha_rendicion) === fecha)) || null;
        }
        const r = await cob('planilla_envios?vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha),
          { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ numero, numero_por: numero ? (perfil.nombre || null) : null, numero_at: numero ? new Date().toISOString() : null }) });
        const filas = await r.json();
        if (!r.ok) return json(400, { error: (filas && filas.message) || 'No se pudo guardar el número.' });
        if (!filas.length) return json(404, { error: 'Esa planilla todavía no fue enviada.' });
        return json(200, { ok: true, numero, repetida });
      }
      // APROBAR EN EL PORTAL desde la planilla (16/11/2026): Moni ya procesó el cobro; con un
      // clic acepta el pago que el cliente cargó en su portal (lo mismo que "Aceptar" en
      // Revisión de cobranzas, ver cobranzas-tesoreria) y marca la fila como procesada.
      if (b.accion === 'planilla-portal-aprobar') {
        if (!['tesoreria', 'administracion', 'desarrollo'].includes(rol)) return json(403, { error: 'Aprobar pagos del portal es de tesorería.' });
        if (!b.id || !Array.isArray(b.comprobantes) || !b.comprobantes.length) return json(400, { error: 'Falta la fila o el pago.' });
        const ZP = await zonaPlanillas();
        const fila0 = (await leer('planilla_cobranzas?select=id,vendedor,codigo&id=eq.' + encodeURIComponent(b.id)))[0];
        if (!fila0) return json(404, { error: 'Esa fila ya no existe.' });
        if (ZP && !ZP.vendOk(fila0.vendedor)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        const cod = String(fila0.codigo || '').replace(/\D/g, '').padStart(5, '0');
        const cli = (await leer('clientes?select=id&codigo_cubo=eq.' + encodeURIComponent(cod)))[0];
        if (!cli) return json(404, { error: 'Ese cliente no usa el portal.' });
        const ahora = new Date().toISOString(), quien = perfil.nombre || user.email || 'Tesorería';
        const ids = b.comprobantes.map(String).slice(0, 20);
        const comps = await leer('comprobantes?select=id,estado,cliente_id&cliente_id=eq.' + encodeURIComponent(cli.id) + '&id=in.(' + ids.map(i => '"' + i.replace(/"/g, '') + '"').join(',') + ')');
        let aceptados = 0;
        for (const c of comps) {
          if (!['pendiente', 'procesado'].includes(c.estado)) continue;
          // Si el vendedor todavía no lo había confirmado, se completa ese paso con su código.
          const campos = { estado: 'aceptado', revisado_por: quien, revisado_at: ahora };
          if (c.estado === 'pendiente') { campos.procesado_por = fila0.vendedor || null; campos.procesado_at = ahora; }
          const up = await cob('comprobantes?id=eq.' + encodeURIComponent(c.id) + '&estado=eq.' + c.estado, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(campos) });
          if (up.ok && (await up.json()).length) {
            aceptados++;
            try { await cob('nc_usos?comprobante_id=eq.' + encodeURIComponent(c.id) + '&estado=eq.pendiente', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'aplicado', aplicado_at: ahora }) }); } catch (_) {}
          }
        }
        if (!aceptados) return json(409, { error: 'Ese pago ya estaba aceptado o rechazado. Recargá la planilla.' });
        await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ procesado: true, procesado_at: ahora, procesado_por: quien }) });
        return json(200, { ok: true, aceptados, revisado_por: quien });
      }
      // Comprobantes que mandó el vendedor por WhatsApp y no encontraron su fila: Moni los
      // asigna a mano o los descarta (16/11/2026). Ver _comp-vendedor.js.
      if (b.accion === 'comp-asignar' || b.accion === 'comp-descartar') {
        if (!b.comp_id) return json(400, { error: 'Falta el comprobante.' });
        const ZP = await zonaPlanillas();
        const c0 = (await leer('comprobantes_vendedor?select=vendedor&id=eq.' + encodeURIComponent(b.comp_id)))[0];
        if (!c0) return json(404, { error: 'Ese comprobante ya no existe.' });
        if (ZP && !ZP.vendOk(c0.vendedor)) return json(403, { error: 'Ese comprobante es de ' + (ZP.zona === 'mendoza' ? 'San Luis.' : 'Mendoza.') });
        const res = b.accion === 'comp-asignar'
          ? (b.fila_id ? await compVend.asignar(cob, b.comp_id, b.fila_id, perfil.nombre || 'Tesorería') : { error: 'Elegí la fila.', status: 400 })
          : await compVend.descartar(cob, b.comp_id, perfil.nombre || 'Tesorería');
        return res.error ? json(res.status || 400, { error: res.error }) : json(200, res);
      }
      // ENVIAR EL RECIBO AL VENDEDOR por WhatsApp (19/11/2026): el recibo oficial (link firmado,
      // ver _recibo-link) al celular del vendedor de la fila, para que se lo pase al cliente.
      // WhatsApp solo deja mandar texto libre si el vendedor escribió al número de GrandBar en
      // las últimas 24 hs; si no, va con la plantilla recibo_cobranza (aprobada por Meta).
      if (b.accion === 'recibo-enviar') {
        if (!b.fila_id) return json(400, { error: 'Falta la fila.' });
        const ZP = await zonaPlanillas();
        const f = (await leer('planilla_cobranzas?select=id,vendedor,codigo,razon_social,recibo,recibo_erp,fecha_rendicion&id=eq.' + encodeURIComponent(b.fila_id)))[0];
        if (!f) return json(404, { error: 'Esa fila ya no existe.' });
        if (ZP && !ZP.vendOk(f.vendedor)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis.' : 'Mendoza.') });
        // Los recibos de la fila: los que enganchó el sistema o, si Moni lo escribió a mano,
        // se buscan por número y cliente entre los recibos del ERP.
        let recs = Array.isArray(f.recibo_erp) ? f.recibo_erp : [];
        if (!recs.length && f.recibo) {
          const ns = String(f.recibo).match(/\d{3,8}/g) || [];
          const cod = String(f.codigo || '').replace(/\D/g, '').padStart(5, '0');
          if (ns.length) recs = await leer('recibos_erp?select=empresa,sucursal,numero,n,total,fecha&cliente=eq.' + cod + '&n=in.(' + ns.map(Number).join(',') + ')');
        }
        if (!recs.length) return json(404, { error: 'No encontré ese recibo en el sistema (si es de talonario de papel, no se puede enviar desde acá).' });
        const vw = (await leer('vendedores_whatsapp?select=telefono,nombre&vendedor=eq.' + encodeURIComponent(f.vendedor) + '&limit=1'))[0];
        if (!vw) return json(400, { error: 'No tengo cargado el WhatsApp de ese vendedor.' });
        if (!process.env.WA_TOKEN || !process.env.WA_PHONE_ID) return json(500, { error: 'Falta configurar WhatsApp en el servidor.' });
        const link = require('./_recibo-link');
        const to = '549' + String(vw.telefono).replace(/\D/g, '').slice(-10);
        const pesosAR = n => '$' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const cliente = f.razon_social || ('cliente ' + f.codigo);
        const enviarWA = async (payload) => {
          const r = await fetch('https://graph.facebook.com/v21.0/' + process.env.WA_PHONE_ID + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.WA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, ...payload }) });
          const j = await r.json().catch(() => ({}));
          return { ok: r.ok, j };
        };
        const enviados = [];
        for (const r of recs) {
          const nro = String(r.n || Number(String(r.numero).slice(-5)));
          const texto = '🧾 Recibo N° ' + nro + ' · ' + cliente + ' · ' + pesosAR(r.total) + (r.fecha ? ' (' + String(r.fecha).slice(8, 10) + '/' + String(r.fecha).slice(5, 7) + ')' : '')
            + '\nPara verlo, descargarlo o reenviárselo al cliente: ' + link.url(r);
          let res = await enviarWA({ type: 'text', text: { body: texto, preview_url: false } });
          let via = 'texto';
          // Fuera de las 24 hs (131047) → plantilla.
          const code = res.j && res.j.error && res.j.error.code;
          if (!res.ok && (code === 131047 || code === 131026)) {
            res = await enviarWA({ type: 'template', template: { name: 'recibo_cobranza', language: { code: 'es' }, components: [
              { type: 'body', parameters: [{ type: 'text', text: String(vw.nombre || 'equipo').split(' ')[0] }, { type: 'text', text: nro }, { type: 'text', text: cliente.slice(0, 60) }, { type: 'text', text: pesosAR(r.total) }] },
              { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: encodeURIComponent(link.token(r)) }] },
            ] } });
            via = 'plantilla';
          }
          const mid = res.j && res.j.messages && res.j.messages[0] ? res.j.messages[0].id : null;
          await cob('wa_eventos', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ tipo: 'saliente', estado: res.ok ? (via === 'texto' ? 'texto' : 'plantilla') : 'error', telefono: to, wa_id: to, message_id: mid, crudo: { text: { body: texto }, por: 'Recibo al vendedor (' + (perfil.nombre || 'tesorería') + ')', error: res.ok ? null : res.j } }) });
          if (!res.ok) {
            const m = (res.j && res.j.error && (res.j.error.error_data && res.j.error.error_data.details || res.j.error.message)) || 'error';
            return json(502, { error: via === 'plantilla' ? 'No se pudo enviar: el vendedor no le escribió al WhatsApp de GrandBar en las últimas 24 hs y la plantilla todavía no está aprobada por Meta (' + m + ').' : 'No se pudo enviar por WhatsApp: ' + m, enviados });
          }
          enviados.push(nro);
        }
        const ahora = new Date().toISOString();
        await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(f.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ recibo_enviado_at: ahora, recibo_enviado_por: perfil.nombre || null }) });
        return json(200, { ok: true, enviados, a: vw.nombre || f.vendedor, enviado_at: ahora });
      }
      if (b.accion === 'planilla-borrar') {
        if (!b.id) return json(400, { error: 'Falta la fila.' });
        const ZP = await zonaPlanillas();
        const fila0 = (await leer('planilla_cobranzas?select=*&id=eq.' + encodeURIComponent(b.id)))[0];
        if (!fila0) return json(404, { error: 'Esa fila ya no existe.' });
        if (ZP && !ZP.vendOk(fila0.vendedor)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        const resp = await cob('planilla_borradas', { method: 'POST', body: JSON.stringify({
          fila_id: String(fila0.id), vendedor: fila0.vendedor, fecha_rendicion: fila0.fecha_rendicion, datos: fila0, borrado_por: perfil.nombre || null }) });
        if (!resp.ok) return json(500, { error: 'No se pudo guardar el respaldo; no borré nada.' });
        const r = await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(b.id), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        const borradas = await r.json();
        if (!r.ok) return json(400, { error: (borradas && borradas.message) || 'No se pudo borrar.' });
        if (!borradas.length) return json(404, { error: 'Esa fila ya no existe.' });
        await recalcEnvio(fila0.vendedor, fila0.fecha_rendicion);
        // Si se le borraron todas las filas, la planilla queda anulada (no cuenta como pendiente).
        const quedan = await leer('planilla_cobranzas?select=id&vendedor=eq.' + encodeURIComponent(fila0.vendedor) + '&fecha_rendicion=eq.' + encodeURIComponent(fila0.fecha_rendicion) + '&limit=1');
        if (!quedan.length) await cob('planilla_envios?vendedor=eq.' + encodeURIComponent(fila0.vendedor) + '&fecha_rendicion=eq.' + encodeURIComponent(fila0.fecha_rendicion) + '&anulada_at=is.null',
          { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ anulada_at: new Date().toISOString(), anulada_por: perfil.nombre || null, anulada_motivo: 'Se borraron todas las filas' }) });
        return json(200, { ok: true, anulada: !quedan.length });
      }
      // ANULAR una planilla entera (18/11/2026), p. ej. la que el vendedor mandó repetida: cada
      // fila se respalda en planilla_borradas y se borra, y la planilla queda "Anulada" (en gris,
      // fuera de los pendientes). Si el vendedor la vuelve a enviar, se reactiva.
      if (b.accion === 'planilla-anular') {
        const vend = String(b.vendedor || '').trim(), fecha = String(b.fecha || '').trim();
        if (!vend || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return json(400, { error: 'Falta el vendedor o la fecha de la planilla.' });
        const ZP = await zonaPlanillas();
        if (ZP && !ZP.vendOk(vend)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        const motivo = String(b.motivo || '').trim().slice(0, 200) || 'Repetida';
        const rows = await leer('planilla_cobranzas?select=*&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha));
        for (const f of rows) {
          const resp = await cob('planilla_borradas', { method: 'POST', body: JSON.stringify({ fila_id: String(f.id), vendedor: f.vendedor, fecha_rendicion: f.fecha_rendicion, datos: f, borrado_por: (perfil.nombre || '') + ' (anuló la planilla: ' + motivo + ')' }) });
          if (!resp.ok) return json(500, { error: 'No se pudo guardar el respaldo; no anulé nada más.' });
          await cob('planilla_cobranzas?id=eq.' + encodeURIComponent(f.id), { method: 'DELETE' });
        }
        await recalcEnvio(vend, fecha);
        const r = await cob('planilla_envios?vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha), { method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ anulada_at: new Date().toISOString(), anulada_por: perfil.nombre || null, anulada_motivo: motivo }) });
        const env = r.ok ? await r.json() : [];
        if (!env.length) return json(404, { error: 'Esa planilla no fue enviada.' });
        return json(200, { ok: true, borradas: rows.length });
      }
      if (b.accion === 'planilla-editar') {
        if (!b.id) return json(400, { error: 'Falta la fila.' });
        const ZP = await zonaPlanillas();
        const fila0 = (await leer('planilla_cobranzas?select=vendedor,fecha_rendicion&id=eq.' + encodeURIComponent(b.id)))[0];
        if (!fila0) return json(404, { error: 'Esa fila ya no existe.' });
        if (ZP && !ZP.vendOk(fila0.vendedor)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
        const c = b.campos || {};
        const n = v => { const x = Number(v); return isFinite(x) ? x : 0; };
        const MONEY = ['importe', 'efectivo', 'cheques', 'retenciones', 'transferencia', 'tarjeta', 'echeq'];
        const DET = { transferencia: 'transferencia_detalle', cheques: 'cheques_detalle', echeq: 'echeq_detalle' };
        const campos = {};
        // Al corregir el total de un medio con desglose, se borra el desglose (queda el total corregido).
        MONEY.forEach(k => { if (k in c) { campos[k] = n(c[k]); if (DET[k]) campos[DET[k]] = null; } });
        ['factura', 'razon_social', 'codigo'].forEach(k => { if (k in c) campos[k] = c[k] ? String(c[k]).slice(0, 200) : null; });
        if ('fecha_pago' in c) campos.fecha_pago = /^\d{4}-\d{2}-\d{2}$/.test(c.fecha_pago) ? c.fecha_pago : null;
        if ('fecha_cheque' in c) campos.fecha_cheque = /^\d{4}-\d{2}-\d{2}$/.test(c.fecha_cheque) ? c.fecha_cheque : null;
        if (!Object.keys(campos).length) return json(400, { error: 'Nada para editar.' });
        campos.editado_por = perfil.nombre || null;
        campos.editado_at = new Date().toISOString();
        campos.updated_at = new Date().toISOString();
        const res = await patch('planilla_cobranzas', 'id=eq.' + encodeURIComponent(b.id), campos, 'Esa fila');
        if (res.statusCode === 200) await recalcEnvio(fila0.vendedor, fila0.fecha_rendicion);
        return res;
      }
      return json(400, { error: 'Acción desconocida: ' + b.accion });
    }

    // ══════════ LECTURA ══════════
    const p = event.queryStringParameters || {};
    const que = p.que || 'resumen';

    // Rol reclamos: del resumen, solo los reclamos abiertos; de las lecturas, solo Reclamos.
    if (rol === 'reclamos') {
      if (que === 'resumen') {
        const reclAbiertos = Z
          ? (await leerTodo('reclamos?select=codigo,cliente_id&estado=eq.abierto&order=id')).filter(Z.filaOk).length
          : await contar('reclamos', 'estado=eq.abierto');
        return json(200, { rol, nombre: perfil.nombre, zona: Z ? Z.nombre : undefined, reclAbiertos });
      }
      // 12/11/2026: también la bandeja de WhatsApp, igual que Brenda (las respuestas salen por
      // las funciones del Portal del Cliente, que controlan el rol por su lado).
      // 07/12/2026: también Supervisión de cobranzas, que solo se mira (no tiene acciones).
      if (que !== 'reclamos' && que !== 'whatsapp' && que !== 'supervision') return json(403, { error: 'Tu usuario tiene solo Reclamos, WhatsApp y Supervisión de cobranzas.' });
    }

    // Deuda de cada cliente del portal para decidir bloqueos. Sale de cuentas_cubo,
    // que la sincronización actualiza cada hora con la misma regla que ve el cliente
    // (el saldo a favor se descuenta primero de lo vencido). Antes se usaban
    // clientes.deuda_vencida/saldo_cc, que se calculaban con otra regla (sin restar el
    // saldo a favor) y por eso no coincidían con lo que ve el cliente ni con Clientes.
    const clientesConDeuda = async (campos) => {
      const [fichas, cuentas] = await Promise.all([
        leerTodo('clientes?select=' + campos + '&codigo_cubo=not.is.null&order=id'),
        leerTodo('cuentas_cubo?select=codigo,saldo,vencida&or=(vencida.gt.0,saldo.gt.0)&order=codigo'),
      ]);
      const porCodigo = {};
      cuentas.forEach(c => { porCodigo[c.codigo] = c; });
      return fichas.map(f => {
        const cc = porCodigo[f.codigo_cubo] || {};
        return { ...f, deuda_vencida: Math.max(0, Number(cc.vencida || 0)), saldo_cc: Math.max(0, Number(cc.saldo || 0)) };
      });
    };
    const pasadoDeTope = c => Number(c.deuda_vencida || 0) > Number(c.tope_deuda_vencida || 0);

    if (que === 'resumen' && Z) {
      // Con zona no alcanza con contar en la base: hay que ver de quién es cada fila.
      const [cuentas, comps, recl, cobros, clientes] = await Promise.all([
        contar('cuentas_cubo', conVig(Z.filtroEquipo), 'codigo'),
        leerTodo('comprobantes?select=cliente_id&estado=eq.pendiente&tipo=eq.cliente&order=id'),
        leerTodo('reclamos?select=codigo,cliente_id&estado=eq.abierto&order=id'),
        leerTodo('cobros_efectivo?select=codigo,cliente_id&estado=eq.pendiente&order=id'),
        clientesConDeuda('id,estado,tope_deuda_vencida,codigo_cubo'),
      ]);
      return json(200, {
        rol, nombre: perfil.nombre, zona: Z.nombre, cuentas,
        compPend: comps.filter(c => Z.cliOk(c.cliente_id)).length,
        reclAbiertos: recl.filter(Z.filaOk).length,
        cobrosPend: cobros.filter(Z.filaOk).length,
        aBloquear: clientes.filter(c => Z.codOk(c.codigo_cubo) && pasadoDeTope(c) && c.estado !== 'bloqueado').length,
      });
    }

    if (que === 'resumen') {
      const [cuentas, compPend, reclAbiertos, cobrosPend, clientes] = await Promise.all([
        contar('cuentas_cubo', conVig(''), 'codigo'),
        contar('comprobantes', 'estado=eq.pendiente&tipo=eq.cliente'),
        contar('reclamos', 'estado=eq.abierto'),
        contar('cobros_efectivo', 'estado=eq.pendiente'),
        clientesConDeuda('id,estado,tope_deuda_vencida,codigo_cubo'),
      ]);
      // Pasados de tope: hay que comparar dos columnas entre sí, así que se cuenta acá.
      const aBloquear = clientes.filter(c => pasadoDeTope(c) && c.estado !== 'bloqueado').length;
      return json(200, { rol, nombre: perfil.nombre, cuentas, compPend, reclAbiertos, cobrosPend, aBloquear });
    }

    // Clientes por supervisor (07/12/2026, pedido de Fernando): los clientes que deben, separados
    // por el equipo de cada supervisor, de mayor a menor deuda vencida, con su vendedor y el total
    // del equipo. Decisiones del usuario (07/12/2026):
    //  · Equipo = la misma regla que el panel del supervisor (supervisor-equipo): los vendedores
    //    con usuario de su región y canal, él incluido. No sale del equipo que trae CUBO.
    //  · Gestión judicial, Incobrables y Gestión administrativa van en un bloque aparte, aunque
    //    en CUBO estén cargadas dentro de ON, OFF o San Luis.
    //  · Lo que no es de ningún supervisor (mayoristas, Fernando, Atamisque, proveedores…) no va.
    //  Como el resto de Cobranzas de Dirección: solo cuentas vigentes en CUBO (VIG), sin excluir
    //  vendedores. Solo lo pide Dirección.
    if (que === 'por-supervisor') {
      if (!SOLO_MIRA.includes(rol)) return json(403, { error: 'Este cuadro es del panel de Dirección.' });
      const hubKey = process.env.HUB_SERVICE_ROLE;
      if (!hubKey) return json(500, { error: 'Falta configurar HUB_SERVICE_ROLE en Netlify.' });
      const uRes2 = await fetch(HUB_URL + '/rest/v1/usuarios?rol=eq.ventas&codigo_vendedor=not.is.null&select=nombre,codigo_vendedor,canal,region,es_supervisor',
        { headers: { apikey: hubKey, Authorization: 'Bearer ' + hubKey } });
      if (!uRes2.ok) return json(502, { error: 'No se pudo leer el equipo de cada supervisor.' });
      const vendedores = (await uRes2.json()) || [];
      const cod = v => String(v == null ? '' : v).trim();
      const canal = u => String(u.canal || '').toLowerCase();
      const nombreDe = {}; vendedores.forEach(u => { nombreDe[cod(u.codigo_vendedor)] = u.nombre; });

      const tomados = new Set();
      const equipos = vendedores.filter(u => u.es_supervisor).map(s => {
        const reg = regionDe(s), pc = canal(s);
        // Si un vendedor entrara en dos equipos (canal 'ambos' en la misma región), cuenta en uno solo.
        const codigos = vendedores.filter(u => {
          const c = cod(u.codigo_vendedor);
          if (!c || tomados.has(c) || GESTION_COB[c]) return false;
          if (reg && regionDe(u) !== reg) return false;
          const uc = canal(u);
          return !pc || pc === 'ambos' || uc === 'ambos' || pc === uc;
        }).map(u => cod(u.codigo_vendedor));
        codigos.forEach(c => tomados.add(c));
        const equipo = reg === 'san_luis' ? 'San Luis' : ((pc && pc !== 'ambos') ? pc.toUpperCase() + ' ' : '') + 'Mendoza';
        return { id: 'sup-' + cod(s.codigo_vendedor), titulo: s.nombre, equipo, codigos };
      });

      const todos = [...new Set([...equipos.flatMap(e => e.codigos), ...Object.keys(GESTION_COB)])];
      const cuentas = todos.length ? (await leerTodo('cuentas_cubo?select=codigo,nombre,saldo,vencida,vendedor'
        + '&vendedor=in.(' + todos.map(c => '"' + c + '"').join(',') + ')'
        + '&or=(saldo.gt.0,vencida.gt.0)&order=codigo' + (VIG ? '&' + VIG : '')))
        .filter(c => !Z || Z.codOk(c.codigo)) : [];

      const num = v => Number(v || 0);
      const bloque = (b, codigos, etiqueta) => {
        const set = new Set(codigos);
        const clientes = cuentas.filter(c => set.has(cod(c.vendedor)))
          .map(c => ({ codigo: c.codigo, nombre: c.nombre, vendedor: etiqueta(cod(c.vendedor)), saldo: num(c.saldo), vencida: Math.max(0, num(c.vencida)) }))
          .sort((a, b2) => (b2.vencida - a.vencida) || (b2.saldo - a.saldo));
        return { ...b, clientes, total: {
          clientes: clientes.length,
          conVencida: clientes.filter(c => c.vencida > 0).length,
          saldo: clientes.reduce((a, c) => a + c.saldo, 0),
          vencida: clientes.reduce((a, c) => a + c.vencida, 0),
        } };
      };
      const bloques = equipos.map(e => bloque({ id: e.id, titulo: e.titulo, equipo: e.equipo }, e.codigos, c => nombreDe[c] || c))
        .sort((a, b) => b.total.vencida - a.total.vencida);
      bloques.push(bloque({ id: 'gestion', titulo: 'Gestión judicial, administrativa e incobrables', equipo: null },
        Object.keys(GESTION_COB), c => GESTION_COB[c]));
      return json(200, { bloques });
    }

    // "Mora por equipo": el detalle por vendedor del tablero de Cuentas Corrientes de Luciana
    // (el que usa Agostina), con los datos de CUBO al día. Solo Dirección (07/12/2026).
    if (que === 'mora-equipos') {
      if (!SOLO_MIRA.includes(rol)) return json(403, { error: 'Este cuadro es del panel de Dirección.' });
      const [rDet, cuentas] = await Promise.all([
        cob('rpc/cc_detalle_clientes', { method: 'POST', body: '{}' }),
        leerTodo('cuentas_cubo?select=codigo,vendedor&order=codigo'),
      ]);
      const det = rDet.ok ? await rDet.json() : null;
      if (!det || !Array.isArray(det.clientes) || !cuentas.length) return json(502, { error: 'No se pudo leer la cartera.' });
      const vendedorDe = {};
      cuentas.forEach(c => { vendedorDe[String(c.codigo || '').trim()] = String(c.vendedor || '').trim(); });
      return json(200, { hoy: det.hoy, ...armarMoraEquipos(det.clientes, vendedorDe) });
    }

    // "Pago efectivo": los tres indicadores del Inicio del tablero de Cuentas Corrientes de Luciana
    // (gestión vendedor, pago efectivo y costo de la deuda vencida), con los recibos de CUBO y el
    // listado de cheques recibidos que ella sube a Drive. Solo Dirección (07/12/2026).
    if (que === 'pago-efectivo') {
      if (!SOLO_MIRA.includes(rol)) return json(403, { error: 'Este cuadro es del panel de Dirección.' });
      // El mes en curso y los dos anteriores; recibos con facturas hay desde el 28/10/2026.
      const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
      const d0 = new Date(hoy.slice(0, 7) + '-01T12:00:00Z'); d0.setUTCMonth(d0.getUTCMonth() - 2);
      const desde = d0.toISOString().slice(0, 10) < '2026-11-01' ? '2026-11-01' : d0.toISOString().slice(0, 10);
      const [rBase, cuentas, cheques] = await Promise.all([
        cob('rpc/cc_pago_efectivo_base', { method: 'POST', body: JSON.stringify({ p_desde: desde }) }),
        leerTodo('cuentas_cubo?select=codigo,vendedor&order=codigo'),
        chequesRecibidos().catch(() => null),
      ]);
      const base = rBase.ok ? await rBase.json() : null;
      if (!base || !Array.isArray(base.recibos) || !cuentas.length) return json(502, { error: 'No se pudieron leer los recibos.' });
      const vendedorDe = {};
      cuentas.forEach(c => { vendedorDe[String(c.codigo || '').trim()] = String(c.vendedor || '').trim(); });
      return json(200, { hoy: base.hoy, ...armarPagoEfectivo(base, cheques, vendedorDe) });
    }

    if (que === 'clientes') {
      const pagina = Math.max(0, parseInt(p.pagina || '0', 10) || 0);
      const desde = pagina * POR_PAGINA;
      const q = (p.q || '').trim();
      // Entre comillas: un nombre con coma o paréntesis rompía la consulta y salía
      // "Ningún cliente coincide" (19/10/2026).
      const lk = encodeURIComponent('"*' + q.replace(/[\\"]/g, '\\$&') + '*"');
      const filtro = q ? '&or=(codigo.ilike.' + lk + ',nombre.ilike.' + lk + ')' : '';
      const soloDeuda = p.deuda === '1' ? '&vencida=gt.0' : '';
      const deZona = Z ? '&' + Z.filtroEquipo : '';
      const r = await cob('cuentas_cubo?select=*' + filtro + soloDeuda + deZona + (VIG ? '&' + VIG : '') + '&order=vencida.desc.nullslast,saldo.desc.nullslast',
        { headers: { Prefer: 'count=exact', Range: desde + '-' + (desde + POR_PAGINA - 1) } });
      const filas = r.ok ? await r.json() : [];
      const total = Number((r.headers.get('content-range') || '*/0').split('/')[1]) || 0;
      return json(200, { filas, total, pagina, porPagina: POR_PAGINA });
    }

    // Ficha de un cliente: su cuenta + las facturas con saldo pendiente.
    if (que === 'cliente') {
      if (!p.codigo) return json(400, { error: 'Falta el código.' });
      if (Z && !Z.codOk(p.codigo)) return fuera();
      const cod = encodeURIComponent(p.codigo);
      const [cuenta, facturas, ficha, cobros] = await Promise.all([
        leer('cuentas_cubo?select=*&codigo=eq.' + cod),
        leer('facturas?select=*&codigo=eq.' + cod + '&order=vencimiento.asc&limit=300'),
        leer('clientes?select=*&codigo_cubo=eq.' + cod).catch(() => []),
        leer('cobros_efectivo?select=*&codigo=eq.' + cod + '&order=created_at.desc&limit=20').catch(() => []),
      ]);
      const cli = (ficha && ficha[0]) || null;

      // Lo que subió y lo que reclamó este cliente cuelga de su ficha del portal,
      // no del código del cubo: sin ficha no hay nada que traer.
      let comprobantes = [], reclamos = [];
      if (cli && cli.id) {
        const id = encodeURIComponent(cli.id);
        [comprobantes, reclamos] = await Promise.all([
          leer('comprobantes?select=id,concepto,archivo_url,archivos,monto,fecha_pago,estado,tipo,factura,created_at,procesado_por,revisado_por'
             + '&cliente_id=eq.' + id + '&order=created_at.desc&limit=20'),
          leer('reclamos?select=id,asunto,factura,estado,updated_at&cliente_id=eq.' + id + '&order=updated_at.desc&limit=20'),
        ]);
      }
      return json(200, { cuenta: cuenta[0] || null, facturas, ficha: cli, comprobantes, reclamos, cobros });
    }

    if (que === 'bloquear') {
      const todos = (await clientesConDeuda('id,estado,tope_deuda_vencida,codigo_cubo,comercio,nombre,cuit'))
        .filter(c => !Z || Z.codOk(c.codigo_cubo))
        .sort((a, b) => b.deuda_vencida - a.deuda_vencida);
      return json(200, {
        filas: todos.filter(c => pasadoDeTope(c) && c.estado !== 'bloqueado'),
        bloqueados: todos.filter(c => c.estado === 'bloqueado'),
      });
    }

    if (que === 'efectivo') {
      const filas = await leer('cobros_efectivo?select=*&order=created_at.desc&limit=' + (Z ? 1000 : 300));
      return json(200, { filas: Z ? filas.filter(Z.filaOk).slice(0, 300) : filas });
    }

    // Planillas de rendición que envían los vendedores (lista de envíos).
    if (que === 'planillas') {
      const ZP = await zonaPlanillas();
      // Búsqueda (29/10/2026): por N° de planilla o por vendedor, en todas las fechas.
      const q = String(p.buscar || '').replace(/[^\p{L}\p{N} .\/-]/gu, '').trim().slice(0, 40);
      const filtroQ = q ? '&or=(numero.ilike.*' + encodeURIComponent(q) + '*,vendedor_nombre.ilike.*' + encodeURIComponent(q) + '*)' : '';
      let filas = await leer('planilla_envios?select=*' + filtroQ + '&order=enviada_at.desc&limit=' + (ZP ? 1000 : 400));
      if (ZP) filas = filas.filter(x => ZP.vendOk(x.vendedor)).slice(0, 400);
      // Filas actuales de cada planilla: cuántas marcó Moni como procesadas (para el verde/rojo)
      // y cuánto suman por medio de pago. El total del día suma SOLO lo que Moni aprobó
      // (procesado); lo demás va aparte como "falta aprobar" (22/10/2026).
      const MEDIOS = ['efectivo', 'cheques', 'retenciones', 'transferencia', 'tarjeta', 'echeq'];
      const desde = filas.reduce((m, e) => (!m || e.fecha_rendicion < m) ? e.fecha_rendicion : m, null);
      const det = desde ? await leerTodo('planilla_cobranzas?select=id,vendedor,fecha_rendicion,procesado,' + MEDIOS.join(',') + '&fecha_rendicion=gte.' + desde + '&order=id', 50000) : [];
      const pc = {};
      (Array.isArray(det) ? det : []).forEach(r => {
        const k = r.vendedor + '|' + r.fecha_rendicion;
        const a = pc[k] || (pc[k] = { procesadas: 0, sinAprobar: 0, aprobado: {}, pendiente: 0 });
        if (r.procesado) { a.procesadas++; MEDIOS.forEach(m => { a.aprobado[m] = (a.aprobado[m] || 0) + (Number(r[m]) || 0); }); }
        else { a.sinAprobar++; a.pendiente += MEDIOS.reduce((s, m) => s + (Number(r[m]) || 0), 0); }
      });
      filas = filas.map(e => { const a = pc[e.vendedor + '|' + e.fecha_rendicion] || {}; return { ...e, procesadas: a.procesadas || 0, aprobado: a.aprobado || {}, sinAprobar: a.sinAprobar || 0, pendiente: a.pendiente || 0 }; });
      return json(200, { filas });
    }
    // Detalle de una planilla (filas + envío) de un vendedor y día.
    if (que === 'planilla-det') {
      const vend = p.vendedor, fecha = p.fecha;
      if (!vend || !fecha) return json(400, { error: 'Falta el vendedor o la fecha.' });
      const ZP = await zonaPlanillas();
      if (ZP && !ZP.vendOk(vend)) return json(403, { error: 'Esa planilla es de ' + (ZP.zona === 'mendoza' ? 'San Luis: la procesa Romina.' : 'Mendoza.') });
      // Buscar recibos nuevos del ERP ya (sin esperar al cron): la background responde 202
      // al toque y tiene su propio freno si corrió hace menos de 2 min.
      if (!p.sinrecibos) {
        const ctl = new AbortController(); const tt = setTimeout(() => ctl.abort(), 2500);
        await fetch((process.env.URL || 'https://portalgrandbar.com') + '/.netlify/functions/recibos-erp-background', { method: 'POST', signal: ctl.signal }).catch(() => {});
        clearTimeout(tt);
        await compVend.procesar();
      }
      const [filas, env] = await Promise.all([
        leer('planilla_cobranzas?select=*&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha) + '&order=created_at.asc'),
        leer('planilla_envios?select=*&vendedor=eq.' + encodeURIComponent(vend) + '&fecha_rendicion=eq.' + encodeURIComponent(fecha)),
      ]);
      // Clientes que usan el PORTAL (16/11/2026): su pago también está cargado en el portal
      // y hay que aceptarlo para que se le actualice al cliente. Se marca la fila y se mandan
      // sus pagos sin cerrar (y los aceptados de esos días), así Moni lo aprueba desde acá.
      const padC = v => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d ? d.padStart(5, '0') : ''; };
      const cods = [...new Set(filas.map(f => padC(f.codigo)).filter(Boolean))];
      if (cods.length) {
        const clis = await leer('clientes?select=id,codigo_cubo&codigo_cubo=in.(' + cods.map(c => '"' + c + '"').join(',') + ')');
        if (clis.length) {
          // Pagos subidos al portal en los días de esta rendición (una semana antes hasta dos
          // días después): un pago de otra semana es de otra planilla.
          const dia0 = new Date(fecha + 'T12:00:00Z').getTime();
          const desdeP = new Date(dia0 - 7 * 864e5).toISOString().slice(0, 10), hastaP = new Date(dia0 + 3 * 864e5).toISOString().slice(0, 10);
          const comps = await leer('comprobantes?tipo=eq.cliente&estado=in.(pendiente,procesado,aceptado)&created_at=gte.' + desdeP + '&created_at=lt.' + hastaP
            + '&cliente_id=in.(' + clis.map(c => '"' + c.id + '"').join(',') + ')&select=id,cliente_id,estado,monto,concepto,created_at,procesado_por,revisado_por,revisado_at&order=created_at.asc');
          // Solo se marca la fila si ese pago está en el portal: muchos clientes tienen
          // cuenta pero pagan por fuera, y esos no le dan trabajo extra a Moni.
          filas.forEach(f => {
            const cli = clis.find(c => c.codigo_cubo === padC(f.codigo));
            const pagos = cli ? comps.filter(c => c.cliente_id === cli.id) : [];
            if (pagos.length) f.portal = { pagos };
          });
        }
      }
      // Link a cada recibo del sistema de la fila (para verlo desde la planilla).
      const linkRec = require('./_recibo-link');
      filas.forEach(f => { f.recibo_links = (Array.isArray(f.recibo_erp) ? f.recibo_erp : []).map(r => ({ n: r.n, url: linkRec.url(r) })); });
      const sueltos = await compVend.sinAsignar(cob, vend, fecha);
      return json(200, { filas, envio: (env || [])[0] || null, sueltos });
    }

    if (que === 'reclamos') {
      if (p.id) {
        const [rec, mensajes] = await Promise.all([
          leer('reclamos?select=*,cliente:clientes(comercio,nombre,whatsapp)&id=eq.' + encodeURIComponent(p.id)),
          leer('reclamos_mensajes?select=*&reclamo_id=eq.' + encodeURIComponent(p.id) + '&order=created_at.asc'),
        ]);
        if (Z && rec[0] && !Z.filaOk(rec[0])) return fuera();
        return json(200, { reclamo: rec[0] || null, mensajes });
      }
      const filas = await leer('reclamos?select=*,cliente:clientes(comercio,nombre,whatsapp)&order=updated_at.desc&limit=' + (Z ? 1000 : 200));
      return json(200, { filas: Z ? filas.filter(Z.filaOk).slice(0, 200) : filas });
    }

    // ── Cómo viene la revisión de comprobantes ──────────────
    // El circuito real, según lo que escribe cada pantalla:
    //   1) el cliente sube el comprobante   → estado 'pendiente'
    //   2) el vendedor lo confirma          → 'procesado'  + procesado_por (su código) / procesado_at
    //   3) tesorería lo cruza con el banco  → 'aceptado' o 'rechazado' + revisado_por / revisado_at
    // Con eso se puede medir cada tramo por separado: lo que tarda el vendedor en
    // confirmar y lo que tarda tesorería en cerrar.
    if (que === 'supervision') {
      const desdeDias = Math.max(1, parseInt(p.dias || '30', 10) || 30);
      const desde = new Date(Date.now() - desdeDias * 86400000).toISOString();
      const comps = (await leerTodo('comprobantes?select=id,cliente_id,estado,monto,fecha_pago,procesado_por,procesado_at,revisado_por,revisado_at,created_at,tipo'
        + '&tipo=eq.cliente&created_at=gte.' + desde + '&order=created_at.desc'))
        .filter(c => !Z || Z.cliOk(c.cliente_id));

      const num  = v => Number(v || 0);
      const prom = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
      const hrs  = (a, b) => (new Date(b) - new Date(a)) / 3600000;
      const ahora = Date.now();

      const porEstado = {};
      comps.forEach(c => {
        const e = c.estado || 'pendiente';
        porEstado[e] = porEstado[e] || { estado: e, cantidad: 0, monto: 0 };
        porEstado[e].cantidad++; porEstado[e].monto += num(c.monto);
      });

      // Dónde está parado cada uno: esperando al vendedor o esperando a tesorería.
      const conVendedor  = comps.filter(c => (c.estado || 'pendiente') === 'pendiente');
      const conTesoreria = comps.filter(c => c.estado === 'procesado');

      // Tramo 1: lo que tarda el vendedor en confirmar.
      const pasados = comps.filter(c => c.procesado_at && c.created_at);
      const horasVend = pasados.map(c => hrs(c.created_at, c.procesado_at)).filter(h => h >= 0);

      // Tramo 2: lo que tarda tesorería en cerrar, desde que el vendedor lo pasó.
      // Solo cuentan los que se cerraron con las columnas nuevas; lo anterior no
      // tiene registro y se informa aparte para no falsear el promedio.
      const cerrados    = comps.filter(c => ['aceptado', 'rechazado'].includes(c.estado));
      const conRegistro = cerrados.filter(c => c.revisado_at);
      const horasTeso   = conRegistro
        .map(c => hrs(c.procesado_at || c.created_at, c.revisado_at)).filter(h => h >= 0);

      // Los que siguen frenados, con hace cuánto esperan a quien los tiene.
      const trabados = [...conVendedor, ...conTesoreria].map(c => {
        const espera = c.estado === 'procesado' ? (c.procesado_at || c.created_at) : c.created_at;
        return {
          id: c.id, cliente_id: c.cliente_id, estado: c.estado || 'pendiente', monto: c.monto,
          created_at: c.created_at, procesado_por: c.procesado_por,
          esperaA: c.estado === 'procesado' ? 'tesoreria' : 'vendedor',
          dias: Math.floor((ahora - new Date(espera)) / 86400000),
        };
      }).sort((a, b) => b.dias - a.dias).slice(0, 20);

      // De quién es cada uno: un supervisor mira el nombre, no el id.
      const ids = [...new Set(trabados.map(c => c.cliente_id).filter(Boolean))];
      if (ids.length) {
        const cl = await leer('clientes?select=id,nombre,comercio&id=in.(' + ids.join(',') + ')');
        const porId = {};
        cl.forEach(c => { porId[c.id] = c.comercio || c.nombre; });
        trabados.forEach(c => { c.cliente = porId[c.cliente_id] || null; });
      }

      // procesado_por guarda el CÓDIGO del vendedor. Los nombres están en el
      // proyecto del manual, que sí se lee con la clave pública.
      // Cobranzas no excluye vendedores (25/11/2026): cada uno con lo suyo.
      const porVendedor = {};
      pasados.forEach(c => {
        const k = c.procesado_por || 'sin-codigo';
        porVendedor[k] = porVendedor[k] || { codigo: k, nombre: null, cantidad: 0, monto: 0, _h: [] };
        porVendedor[k].cantidad++; porVendedor[k].monto += num(c.monto);
        const h = hrs(c.created_at, c.procesado_at);
        if (h >= 0) porVendedor[k]._h.push(h);
      });
      const codigos = Object.keys(porVendedor).filter(k => k !== 'sin-codigo');
      if (codigos.length) {
        try {
          const r = await fetch(MAN_URL + '/rest/v1/vendedores?select=codigo,nombre&codigo=in.('
            + codigos.map(encodeURIComponent).join(',') + ')',
            { headers: { apikey: MAN_ANON, Authorization: 'Bearer ' + MAN_ANON } });
          if (r.ok) (await r.json()).forEach(v => {
            if (porVendedor[v.codigo]) porVendedor[v.codigo].nombre = v.nombre;
          });
        } catch (e) { /* si no se puede, queda el código solo */ }
      }
      const vendedores = Object.values(porVendedor).map(v => ({
        codigo: v.codigo === 'sin-codigo' ? null : v.codigo,
        nombre: v.nombre, cantidad: v.cantidad, monto: v.monto, horas: prom(v._h),
      })).sort((a, b) => b.cantidad - a.cantidad);

      // revisado_por ya guarda el nombre de la persona del Portal.
      const porRevisor = {};
      conRegistro.forEach(c => {
        const k = c.revisado_por || 'Sin identificar';
        porRevisor[k] = porRevisor[k] || { quien: k, cantidad: 0, monto: 0, aceptados: 0, rechazados: 0, _h: [] };
        const v = porRevisor[k];
        v.cantidad++; v.monto += num(c.monto);
        if (c.estado === 'aceptado') v.aceptados++; else v.rechazados++;
        const h = hrs(c.procesado_at || c.created_at, c.revisado_at);
        if (h >= 0) v._h.push(h);
      });
      const revisores = Object.values(porRevisor).map(v => ({
        quien: v.quien, cantidad: v.cantidad, monto: v.monto,
        aceptados: v.aceptados, rechazados: v.rechazados, horas: prom(v._h),
      })).sort((a, b) => b.cantidad - a.cantidad);

      return json(200, {
        dias: desdeDias,
        total: comps.length,
        porEstado: Object.values(porEstado).sort((a, b) => b.cantidad - a.cantidad),
        esperandoVendedor: conVendedor.length,
        esperandoTesoreria: conTesoreria.length,
        horasVendedor: prom(horasVend),
        horasTesoreria: prom(horasTeso),
        cerrados: cerrados.length,
        cerradosSinRegistro: cerrados.length - conRegistro.length,
        trabados,
        vendedores,
        revisores,
      });
    }

    if (que === 'estadisticas') {
      // Se recorre la cartera para sacar los totales: la función stats_cuentas_cubo
      // del otro sistema exige ser admin DE ESE sistema, y acá entramos con la llave
      // de servicio, así que se calcula del lado nuestro.
      const cuentas = (await leerTodo('cuentas_cubo?select=codigo,saldo,vencida,equipo,vendedor&order=codigo' + (VIG ? '&' + VIG : '')))
        .filter(c => !Z || Z.codOk(c.codigo));
      const num = v => Number(v || 0);
      const cartera = cuentas.reduce((a, c) => a + num(c.saldo), 0);
      const vencida = cuentas.reduce((a, c) => a + num(c.vencida), 0);
      const conVencida = cuentas.filter(c => num(c.vencida) > 0).length;
      const porEquipo = {};
      cuentas.forEach(c => {
        const k = (c.equipo || 'Sin equipo').toUpperCase();
        porEquipo[k] = porEquipo[k] || { equipo: k, cuentas: 0, cartera: 0, vencida: 0 };
        porEquipo[k].cuentas++; porEquipo[k].cartera += num(c.saldo); porEquipo[k].vencida += num(c.vencida);
      });

      // "Sin equipo" no es un equipo: son las cuentas que vienen con esa celda
      // vacía en el Excel de CUBO. Para poder arreglarlo hay que saber de quién
      // son: si tienen vendedor, el equipo se completa mirando qué equipo tiene
      // ese mismo vendedor en sus otras cuentas.
      const equipoDe = {};                       // vendedor -> equipo, sacado de las cuentas que sí lo traen
      cuentas.forEach(c => {
        const e = (c.equipo || '').trim(), v = (c.vendedor || '').trim();
        if (e && v && !equipoDe[v]) equipoDe[v] = e.toUpperCase();
      });
      const huerfanas = cuentas.filter(c => !(c.equipo || '').trim());
      const porArreglar = {};
      let seDeduce = 0, sinVendedor = 0;
      huerfanas.forEach(c => {
        const v = (c.vendedor || '').trim();
        if (!v) { sinVendedor++; return; }
        const k = v + (equipoDe[v] ? ' → ' + equipoDe[v] : '');
        porArreglar[k] = porArreglar[k] || { vendedor: v, equipo: equipoDe[v] || null, cuentas: 0, cartera: 0, vencida: 0 };
        porArreglar[k].cuentas++; porArreglar[k].cartera += num(c.saldo); porArreglar[k].vencida += num(c.vencida);
        if (equipoDe[v]) seDeduce++;
      });
      const sinEquipo = {
        total: huerfanas.length,
        cartera: huerfanas.reduce((a, c) => a + num(c.saldo), 0),
        vencida: huerfanas.reduce((a, c) => a + num(c.vencida), 0),
        sinVendedor, seDeduce,
        // Separar las que tienen plata de las que no: una cuenta vieja en cero no es
        // el mismo problema que una cuenta con deuda real sin clasificar.
        conSaldo:  huerfanas.filter(c => num(c.saldo) !== 0).length,
        enCero:    huerfanas.filter(c => num(c.saldo) === 0).length,
        vendedores: Object.values(porArreglar).sort((a, b) => b.cuentas - a.cuentas).slice(0, 25),
      };
      // Cobranzas no excluye vendedores (25/11/2026): cada cartera con su vendedor real.
      const porVendedor = {};
      cuentas.forEach(c => {
        const k = c.vendedor || 'Sin asignar';
        porVendedor[k] = porVendedor[k] || { vendedor: k, cuentas: 0, cartera: 0, vencida: 0 };
        porVendedor[k].cuentas++; porVendedor[k].cartera += num(c.saldo); porVendedor[k].vencida += num(c.vencida);
      });
      return json(200, {
        total: cuentas.length, cartera, vencida, conVencida, sinEquipo,
        equipos: Object.values(porEquipo).sort((a, b) => b.vencida - a.vencida),
        vendedores: Object.values(porVendedor).sort((a, b) => b.vencida - a.vencida).slice(0, 20),
      });
    }

    // ── Bandeja de WhatsApp: respuestas de clientes + estado de envíos ──
    // Los mensajes los guarda el webhook (wa-webhook) en wa_eventos, en el mismo
    // proyecto de cobranzas. Acá se agrupan por teléfono y se matchea el cliente.
    if (que === 'whatsapp') {
      const soloDig = v => String(v == null ? '' : v).replace(/\D/g, '');
      const last10 = v => { const d = soloDig(v); return d.length > 10 ? d.slice(-10) : d; };
      const textoDe = c => {
        if (!c || typeof c !== 'object') return '';
        if (c.text && c.text.body) return c.text.body;
        if (c.button && c.button.text) return c.button.text;
        if (c.interactive) { const i = c.interactive; return (i.button_reply && i.button_reply.title) || (i.list_reply && i.list_reply.title) || '[respuesta]'; }
        if (c.reaction) return c.reaction.emoji ? ('Reaccionó con ' + c.reaction.emoji) : 'Quitó su reacción';
        if (c.image) return '📷 Imagen'; if (c.document) return '📎 ' + ((c.document && c.document.filename) || 'Documento'); if (c.audio) return '🎤 Audio'; if (c.video) return '🎬 Video';
        if (Array.isArray(c.contacts) && c.contacts.length) return '👤 Contacto: ' + c.contacts.map(k => (k.name && k.name.formatted_name) || ((k.phones && k.phones[0] && k.phones[0].phone) || 'sin nombre')).join(', ');
        if (c.location) return '📍 Ubicación' + (c.location.name ? ': ' + c.location.name : '');
        if (c.sticker) return 'Sticker';
        return '[' + (c.type || 'mensaje') + ']';
      };
      // Contacto que compartió el cliente (21/10/2026): nombre, teléfonos y vCard, para
      // poder escribirle, guardarlo o abrir la ficha si el número ya es de un cliente.
      const contactosDe = c => {
        if (!c || !Array.isArray(c.contacts) || !c.contacts.length) return null;
        return c.contacts.map(k => ({
          nombre: (k.name && k.name.formatted_name) || null,
          empresa: (k.org && k.org.company) || null,
          telefonos: (k.phones || []).map(p => {
            const info = dir[last10(p.wa_id || p.phone)] || null;
            const cliente = info && info.codigo && (!Z || Z.codOk(info.codigo)) ? { nombre: info.nombre, codigo: info.codigo } : null;
            return { numero: p.phone || p.wa_id || null, wa: p.wa_id ? soloDig(p.wa_id) : null, tipo: p.type || null, cliente };
          }),
          emails: (k.emails || []).map(m => m && m.email).filter(Boolean),
          vcard: typeof k.vcard === 'string' ? k.vcard.slice(0, 4000) : null,
        }));
      };
      const ubicacionDe = c => {
        const l = c && c.location; if (!l || l.latitude == null || l.longitude == null) return null;
        return { lat: Number(l.latitude), lng: Number(l.longitude), nombre: l.name || null, direccion: l.address || null };
      };
      // Archivo (imagen/documento) que mandó el cliente. Si el webhook ya lo guardó
      // en el bucket (_media_url), se linkea directo; si no, se baja con wa-media por id.
      const mediaDe = c => {
        if (!c || typeof c !== 'object') return null;
        const o = c.image ? { tipo: 'image', d: c.image } : c.document ? { tipo: 'document', d: c.document } : c.audio ? { tipo: 'audio', d: c.audio } : c.video ? { tipo: 'video', d: c.video } : c.sticker ? { tipo: 'image', d: c.sticker } : null;
        if (!o) return null;
        return { id: (o.d && o.d.id) || null, tipo: o.tipo, mime: (o.d && o.d.mime_type) || null, filename: (o.d && o.d.filename) || 'comprobante', url: c._media_url || null };
      };
      const tsDe = (c, f) => { const t = c && c.timestamp ? Number(c.timestamp) * 1000 : null; return t && !isNaN(t) ? new Date(t).toISOString() : f; };

      const eventos = await leerTodo('wa_eventos?select=tipo,estado,telefono,message_id,error_titulo,error_detalle,crudo,created_at&order=created_at.desc', 5000);
      const dir = {};
      for (const c of await leerTodo('cuentas_cubo?select=codigo,nombre,telefono&telefono=not.is.null&order=codigo')) { const k = last10(c.telefono); if (k && !dir[k]) dir[k] = { nombre: c.nombre, codigo: c.codigo }; }
      for (const c of await leerTodo('clientes?select=comercio,nombre,whatsapp,codigo_cubo&whatsapp=not.is.null&order=id')) { const k = last10(c.whatsapp); if (k && !dir[k]) dir[k] = { nombre: c.comercio || c.nombre, codigo: c.codigo_cubo }; }

      const conv = new Map();
      for (const e of (Array.isArray(eventos) ? eventos : [])) {
        const k = last10(e.telefono); if (!k) continue;
        if (!conv.has(k)) conv.set(k, { telefono: e.telefono, key: k, mensajes: [], entrantes: 0, ultimoEstado: null, error: null, ultimaFecha: null, ultimoTexto: null });
        const c = conv.get(k);
        if (e.tipo === 'message') {
          const fecha = tsDe(e.crudo, e.created_at);
          c.mensajes.push({ dir: 'in', texto: textoDe(e.crudo), fecha, media: mediaDe(e.crudo), contactos: contactosDe(e.crudo), ubicacion: ubicacionDe(e.crudo) });
          c.entrantes++;
          if (!c.ultimaFecha || fecha > c.ultimaFecha) { c.ultimaFecha = fecha; c.ultimoTexto = textoDe(e.crudo); }
        } else if (e.tipo === 'saliente') {
          // Respuesta que mandamos nosotros desde la bandeja (o plantilla registrada).
          const fecha = e.created_at;
          // Si fue una foto/archivo que mandamos, lo guardamos con _media_url para mostrarlo.
          const cr = e.crudo || {};
          const mediaOut = cr._media_url ? { url: cr._media_url, tipo: cr._media_tipo || 'document', mime: cr._media_mime || null, filename: cr._media_filename || 'archivo', id: null } : null;
          c.mensajes.push({ dir: 'out', texto: textoDe(e.crudo), fecha, media: mediaOut });
          if (!c.ultimaFecha || fecha > c.ultimaFecha) { c.ultimaFecha = fecha; }
          // Nombre/código de respaldo: si el teléfono no está vinculado en la base,
          // usamos el que guardó el envío de la plantilla.
          if (e.crudo && e.crudo.nombre && !c.nombreFallback) c.nombreFallback = e.crudo.nombre;
          if (e.crudo && e.crudo.codigo && !c.codigoFallback) c.codigoFallback = e.crudo.codigo;
        } else if (e.tipo === 'status') {
          if (!c.ultimoEstado) c.ultimoEstado = e.estado;
          if (e.estado === 'failed' && !c.error) c.error = e.error_titulo || e.error_detalle || 'Falló el envío';
          if (!c.ultimaFecha) c.ultimaFecha = e.created_at;
        }
      }
      const conversaciones = [...conv.values()].map(c => {
        const info = dir[c.key] || {};
        c.mensajes.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
        return { telefono: c.telefono, cliente: info.nombre || c.nombreFallback || null, codigo: info.codigo || c.codigoFallback || null, entrantes: c.entrantes, ultimoTexto: c.ultimoTexto, ultimaFecha: c.ultimaFecha, ultimoEstado: c.ultimoEstado, error: c.error, mensajes: c.mensajes };
      }).sort((a, b) => String(b.ultimaFecha || '').localeCompare(String(a.ultimaFecha || '')))
        .filter(c => !Z || (c.codigo ? Z.codOk(c.codigo) : Z.zona !== 'san_luis'));
      return json(200, { conversaciones });
    }

    return json(400, { error: 'No sé qué es "' + que + '".' });

  } catch (e) {
    return json(500, { error: e.message || String(e) });
  }
};

// Estado del sistema (11/10/2026): los errores internos quedan en sistema_errores (ver _errores.js).
module.exports.handler = require('./_errores').conErrores('cobranzas-panel', module.exports.handler);
