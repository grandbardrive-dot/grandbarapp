// ============================================================
//  GrandBar Hub · Function · mermas  (10/12/2026)
//  MERMAS Y ROTURAS del depósito (mermas.html). Hasta hoy no había ningún registro.
//   - carga     (Iván Malvezzi): planilla de carga; ve lo suyo de los últimos 14 días y lo
//                edita/borra mientras Laura no lo haya dado de baja.
//   - bajas     (Laura): lista para dar de baja en el sistema; tilda "dada de baja".
//   - admin     (Sebastián): administra las listas y ve todo (solo mirar carga y bajas).
//   - dashboard: solo el dashboard.
//   - lectura   (Francisco, 11/12/2026): ve carga, bajas y dashboard como Sebastián, pero solo mirar
//                (no tiene ninguna acción de POST: todas piden carga, bajas o admin).
//  Quién entra lo decide la tabla mermas_acceso (por mail). Nadie más tiene acceso.
//  Tablas del Portal con RLS sin políticas (mermas-setup.sql): todo pasa por acá.
//  Costo y unidades despachadas: base del Manual, ventas_articulos (mermas-manual.sql).
//
//  GET  ?vista=yo | productos | carga | bajas | dashboard&desde=&hasta=
//  POST {accion: guardar | editar | borrar | baja | lista-agregar | lista-editar | lista-orden |
//        familia-agregar | familia-editar}
//  11/12/2026 (AJUSTES-MODULO-MERMAS-1): Familia 1 del ERP en cada registro (tabla mermas_familias
//  para el nombre); "Sin dato" solo para el historial (solo_historial, nunca se ofrece al cargar);
//  personas inactivas. Un ítem se desactiva, nunca se borra.
//  12/12/2026: foto de la rotura (hasta 3 por fila). Iván la saca o la elige al cargar; se sube
//  al bucket privado mermas-fotos (carpeta = su id) y Laura la ve en la lista de bajas.
//  POST foto-subir | foto-quitar | fotos-firmar.
//  12/12/2026: cuando Iván guarda mermas nuevas, a quien da de baja (perfil bajas: Laura) le llega un
//  aviso en la campanita de su panel (tabla notificaciones) y al celular si activó las notificaciones.
//  Env: HUB_SERVICE_ROLE
// ============================================================
const HUB_URL = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';
const { traerTodo } = require('./_paginar');
const { pushA } = require('./_notificar');

const LISTAS = ['causa', 'situacion', 'responsable', 'encargado', 'area', 'ruta'];
const BUCKET = 'mermas-fotos';
const MAX_FOTOS = 3;
const CAMPOS_REG = 'id,evento,fecha,sku,producto,familia,unidades,causa_id,origen_id,origen_grupo,encargado_id,area_id,ruta_id,obs,costo_unit,valor,cargado_por,cargado_por_nombre,cargado_en,modificado_por_nombre,modificado_en,baja,baja_por_nombre,baja_en,fotos';

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });
const hoyAR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const fechaOk = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) && !isNaN(Date.parse(f));
const idOk = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const diasAtras = n => new Date(Date.now() - n * 86400000).toISOString();

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    // Link de solo vista que se actualiza (17/12/2026, Francisco): mermas.html?link=TOKEN manda el
    // token en X-Vista-Link. Vale lo que diga vistas_fijas (tipo mermas_vivo, sin vencer): perfil
    // lectura y solo GET. Se da de baja con update vistas_fijas set vence = now() where token = '...'.
    const linkTok = String(event.headers['x-vista-link'] || event.headers['X-Vista-Link'] || '').trim().toLowerCase();
    const sb = (p, o = {}) => fetch(HUB_URL + '/rest/v1/' + p, { ...o, headers: { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json', ...(o.headers || {}) } });
    const leer = async p => { const r = await sb(p); if (!r.ok) throw new Error(p.split('?')[0] + ': ' + (await r.text()).slice(0, 160)); return r.json(); };
    const man = (fn, args) => fetch(MAN_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });

    let user, perfilU = {}, acc;
    if (linkTok && (!token || token === 'null' || token === 'undefined')) {
      if (!/^[a-f0-9]{48,64}$/.test(linkTok)) return json(403, { error: 'Este link ya no está disponible.' });
      const v = (await leer('vistas_fijas?token=eq.' + linkTok + '&tipo=eq.mermas_vivo&vence=gt.' + encodeURIComponent(new Date().toISOString()) + '&select=para'))[0];
      if (!v) return json(403, { error: 'Este link ya no está disponible.' });
      if (event.httpMethod !== 'GET') return json(403, { error: 'Este link es solo para mirar.' });
      user = { id: 'link', email: '' };
      acc = { perfil: 'lectura', nombre: v.para || 'Solo vista' };
    } else {
      if (!token || token === 'null' || token === 'undefined') return json(401, { error: 'Sin sesión' });
      const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
      if (!uRes.ok) return json(401, { error: 'Sesión inválida' });
      user = await uRes.json();
      perfilU = (await leer('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,activo,email'))[0] || {};
      if (perfilU.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
      const email = String(user.email || perfilU.email || '').toLowerCase();
      acc = (await leer('mermas_acceso?email=eq.' + encodeURIComponent(email) + '&select=perfil,nombre'))[0];
      if (!acc) return json(403, { error: 'No tenés acceso a Mermas y roturas.' });
    }
    const email = String(user.email || perfilU.email || '').toLowerCase();
    const perfil = acc.perfil;
    const nombre = acc.nombre || perfilU.nombre || email;
    const esCarga = perfil === 'carga', esBajas = perfil === 'bajas', esAdmin = perfil === 'admin', esDash = perfil === 'dashboard', esLectura = perfil === 'lectura';
    const veTodo = esAdmin || esLectura;   // mira carga, bajas y dashboard
    const qp = event.queryStringParameters || {};

    // Fotos: bucket privado; se muestran con links firmados de 1 hora.
    const st = (p, o = {}) => fetch(HUB_URL + '/storage/v1/' + p, { ...o, headers: { apikey: srole, Authorization: 'Bearer ' + srole, ...(o.headers || {}) } });
    const fotoPropia = f => typeof f === 'string' && f.startsWith(user.id + '/') && /^[\w-]+\/[\w.-]+\.jpg$/.test(f);
    async function firmar(paths) {
      const ps = [...new Set((paths || []).filter(Boolean))], url = {};
      for (let i = 0; i < ps.length; i += 100) {
        try {
          const r = await st('object/sign/' + BUCKET, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600, paths: ps.slice(i, i + 100) }) });
          const l = r.ok ? await r.json() : [];
          (Array.isArray(l) ? l : []).forEach(x => { if (x && x.signedURL) url[x.path] = HUB_URL + '/storage/v1' + x.signedURL; });
        } catch (e) { console.error('mermas firmar:', e && e.message); }
      }
      return url;
    }
    const borrarFotos = ps => ps && ps.length ? st('object/' + BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: ps }) }).catch(() => {}) : null;

    const traerListas = () => leer('mermas_listas?select=id,lista,nombre,orden,activo,pide_ruta,solo_historial&order=lista,orden,id');
    const traerFamilias = () => leer('mermas_familias?select=codigo,nombre&order=codigo');
    // Familia 1 de cada SKU según el ERP ({sku: "01"}). Si el ERP no la tiene (producto nunca vendido),
    // se usa la de los 2 primeros dígitos del SKU, que hoy coincide en el 100% de los casos.
    let _fam = null;
    const familiasERP = async () => {
      if (_fam) return _fam;
      try { const r = await man('mermas_familias', {}); _fam = r.ok ? (await r.json()) || {} : {}; } catch (e) { _fam = {}; }
      return _fam;
    };
    const familiaDe = (mapa, sku) => mapa[sku] || (/^\d{2}/.test(sku) ? sku.slice(0, 2) : null);
    // Códigos de familia que aparecen (ERP o registros) y no están en la tabla: se le avisan a Sebastián.
    async function familiasNuevas(fams) {
      const conocidas = new Set(fams.map(f => f.codigo));
      const mapa = await familiasERP();
      const usadas = new Set(Object.values(mapa));
      (await traerTodo(sb, 'mermas?select=familia&familia=not.is.null&order=id', 200000)).forEach(x => usadas.add(x.familia));
      return [...usadas].filter(c => c && !conocidas.has(c)).sort();
    }

    // ════════ LECTURA ════════
    if (event.httpMethod === 'GET') {
      const vista = qp.vista || 'yo';
      if (vista === 'yo') {
        const familias = await traerFamilias();
        return json(200, { perfil, nombre, hoy: hoyAR(), listas: await traerListas(), familias, familiasNuevas: esAdmin ? await familiasNuevas(familias) : [] });
      }

      if (vista === 'productos') {
        if (!esCarga && !veTodo) return json(403, { error: 'Solo para la carga.' });
        // La lista de productos del ERP (la misma del stock del depósito), sin repetir.
        const filas = await traerTodo(sb, 'stock_sistema?select=sku,articulo,deposito&articulo=not.is.null&order=sku', 30000);
        const m = new Map();
        filas.forEach(f => { const s = String(f.sku || '').trim(), a = String(f.articulo || '').trim(); if (s && a && (!m.has(s) || f.deposito === 'mendoza')) m.set(s, a); });
        const mapa = await familiasERP();
        return json(200, { productos: [...m.entries()].map(([s, a]) => [s, a, familiaDe(mapa, s)]) });
      }

      if (vista === 'carga') {
        if (!esCarga && !veTodo) return json(403, { error: 'Solo para la carga.' });
        // Lo cargado en los últimos 14 días (Iván: lo suyo; Sebastián lo mira todo).
        // La carga inicial del historial (sin usuario) no se muestra acá.
        const filtro = esCarga ? '&cargado_por=eq.' + encodeURIComponent(user.id) : '&cargado_por=not.is.null';
        const regs = await traerTodo(sb, 'mermas?select=' + CAMPOS_REG + '&cargado_en=gte.' + encodeURIComponent(diasAtras(14)) + filtro + '&order=evento,id');
        const ult = await leer('mermas?select=evento&order=evento.desc&limit=1');
        return json(200, { registros: regs, ultimoEvento: (ult[0] && ult[0].evento) || 0, soloMirar: !esCarga, fotosUrl: await firmar(regs.flatMap(x => x.fotos || [])) });
      }

      if (vista === 'bajas') {
        if (!esBajas && !veTodo) return json(403, { error: 'Solo para la lista de bajas.' });
        // TODAS las pendientes, sin importar la antigüedad, y las dadas de baja de los últimos 45 días.
        const pend = await traerTodo(sb, 'mermas?select=' + CAMPOS_REG + '&baja=eq.false&order=cargado_en,id');
        const hechas = await traerTodo(sb, 'mermas?select=' + CAMPOS_REG + '&baja=eq.true&baja_en=gte.' + encodeURIComponent(diasAtras(45)) + '&order=baja_en.desc,id');
        const todas = pend.concat(hechas);
        return json(200, { registros: todas, soloMirar: !esBajas, fotosUrl: await firmar(todas.flatMap(x => x.fotos || [])) });
      }

      if (vista === 'dashboard') {
        if (!esDash && !veTodo) return json(403, { error: 'Solo para el dashboard.' });
        const hasta = fechaOk(qp.hasta) ? qp.hasta : hoyAR();
        let desde = fechaOk(qp.desde) ? qp.desde : hoyAR().slice(0, 8) + '01';
        // Siempre los últimos 12 meses completos (evolución, áreas, meses cerrados) además del rango.
        const h = hoyAR();
        const d12 = new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7) - 1 - 12, 1)).toISOString().slice(0, 10);
        const ini = desde < d12 ? desde : d12;
        const fin = hasta > h ? hasta : h;
        const regs = await traerTodo(sb, 'mermas?select=' + CAMPOS_REG + '&fecha=gte.' + ini + '&fecha=lte.' + fin + '&order=fecha,id', 100000);
        let despachadas = [], despErr = null;
        try {
          const r = await man('mermas_despachadas', { p_desde: ini, p_hasta: fin });
          if (!r.ok) throw new Error((await r.text()).slice(0, 120));
          despachadas = (await r.json()).map(x => [x.fecha, Number(x.unidades) || 0]);
        } catch (e) { despErr = 'No se pudieron leer las unidades despachadas del ERP.'; }
        return json(200, { registros: regs, despachadas, despErr, listas: await traerListas(), familias: await traerFamilias(), desde, hasta, hoy: h });
      }
      return json(400, { error: 'Vista desconocida.' });
    }

    // ════════ ESCRITURA ════════
    let b = {};
    try { b = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Datos inválidos.' }); }
    const ahora = new Date().toISOString();

    // Valida una fila de la planilla contra las listas activas y el catálogo del ERP.
    async function validar(filas) {
      const listas = await traerListas();
      const porId = new Map(listas.map(l => [l.id, l]));
      const de = (id, tipos, campo, previo) => {
        const it = porId.get(idOk(id));
        if (!it || !tipos.includes(it.lista) || it.solo_historial) return { err: campo };
        // Un ítem desactivado no se puede elegir de nuevo, pero un registro que ya lo tenía lo conserva.
        if (!it.activo && previo !== it.id) return { err: campo };
        return { it };
      };
      const skus = [...new Set(filas.map(f => txt(f.sku, 20)).filter(Boolean))];
      const cat = new Map();
      for (let i = 0; i < skus.length; i += 150) {
        const lote = skus.slice(i, i + 150).map(s => '"' + s.replace(/"/g, '') + '"').join(',');
        (await leer('stock_sistema?select=sku,articulo,deposito&sku=in.(' + encodeURIComponent(lote) + ')')).forEach(p => { if (p.articulo && (!cat.has(p.sku) || p.deposito === 'mendoza')) cat.set(p.sku, p.articulo); });
      }
      const hoy = hoyAR();
      const mapaFam = await familiasERP();
      return filas.map(f => {
        const prev = f._prev || {};
        const faltan = [];
        const fecha = String(f.fecha || '');
        if (!fechaOk(fecha) || fecha > hoy) faltan.push('fecha');
        const sku = txt(f.sku, 20);
        if (!sku || !cat.has(sku)) faltan.push('producto');
        const u = Number(f.unidades);
        if (!Number.isInteger(u) || u <= 0) faltan.push('unidades');
        const c = de(f.causa_id, ['causa'], 'causa', prev.causa_id);
        const o = de(f.origen_id, ['situacion', 'responsable'], 'origen', prev.origen_id);
        const e = de(f.encargado_id, ['encargado'], 'encargado', prev.encargado_id);
        const a = de(f.area_id, ['area'], 'area', prev.area_id);
        [c, o, e, a].forEach(x => { if (x.err) faltan.push(x.err); });
        let ruta_id = null;
        if (a.it && a.it.pide_ruta) {
          const r = de(f.ruta_id, ['ruta'], 'ruta', prev.ruta_id);
          if (r.err) faltan.push('ruta'); else ruta_id = r.it.id;
        }
        if (faltan.length) return { faltan };
        return {
          fila: {
            fecha, sku, producto: cat.get(sku), familia: familiaDe(mapaFam, sku), unidades: u,
            causa_id: c.it.id, origen_id: o.it.id, origen_grupo: o.it.lista === 'situacion' ? 'llego' : 'persona',
            encargado_id: e.it.id, area_id: a.it.id, ruta_id, obs: txt(f.obs, 500) || null,
            fotos: [...new Set((Array.isArray(f.fotos) ? f.fotos : []).filter(fotoPropia))].slice(0, MAX_FOTOS),
          },
        };
      });
    }
    async function costos(skus) {
      const m = new Map();
      if (!skus.length) return m;
      try {
        const r = await man('mermas_costos', { p_skus: skus });
        if (r.ok) (await r.json()).forEach(x => m.set(x.sku, Number(x.costo_unit)));
      } catch (e) { console.error('mermas costos:', e && e.message); }
      return m;
    }
    const valor = (u, c) => c == null || !isFinite(c) ? null : Math.round(u * c * 100) / 100;

    // ---------- Fotos de la rotura (solo quien carga) ----------
    if (b.accion === 'foto-subir') {
      if (!esCarga) return json(403, { error: 'Solo Iván carga fotos.' });
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto || ''));
      if (!m) return json(400, { error: 'Esa foto no se pudo leer. Probá de nuevo.' });
      const bytes = Buffer.from(m[1], 'base64');
      if (bytes.length > 3 * 1024 * 1024) return json(400, { error: 'La foto es demasiado pesada.' });
      const path = user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.jpg';
      const r = await st('object/' + BUCKET + '/' + path, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes });
      if (!r.ok) return json(502, { error: 'No se pudo subir la foto: ' + (await r.text()).slice(0, 120) });
      const u = await firmar([path]);
      return json(200, { path, url: u[path] || null });
    }
    if (b.accion === 'fotos-firmar') {
      if (!esCarga) return json(403, { error: 'Solo para la carga.' });
      return json(200, { fotosUrl: await firmar((Array.isArray(b.paths) ? b.paths : []).filter(fotoPropia).slice(0, 300)) });
    }
    if (b.accion === 'foto-quitar') {
      if (!esCarga) return json(403, { error: 'Solo para la carga.' });
      const f = String(b.path || '');
      if (!fotoPropia(f)) return json(400, { error: 'Foto inválida.' });
      // Solo se borra el archivo si no la usa ningún registro guardado (las de una fila guardada se
      // sacan al guardar la edición).
      const usada = await leer('mermas?select=id&fotos=cs.' + encodeURIComponent('{"' + f + '"}') + '&limit=1');
      if (!usada.length) await borrarFotos([f]);
      return json(200, { ok: true });
    }

    // Aviso a quien da de baja (Laura) de las mermas recién guardadas.
    async function avisarBajas(regs) {
      try {
        if (!regs.length) return;
        const acc = await leer('mermas_acceso?perfil=eq.bajas&select=email');
        const ids = [];
        for (const a of acc) {
          const u = (await leer('usuarios?email=ilike.' + encodeURIComponent(a.email) + '&select=id&limit=1'))[0];
          if (u && u.id !== user.id) ids.push(u.id);
        }
        if (!ids.length) return;
        const n = regs.length, u = regs.reduce((t, x) => t + (Number(x.unidades) || 0), 0);
        const conFoto = regs.filter(x => (x.fotos || []).length).length;
        const titulo = nombre + (n === 1 ? ' cargó una merma nueva' : ' cargó ' + n + ' mermas nuevas');
        const lista = regs.slice(0, 3).map(x => x.producto + ' (' + x.unidades + ' u.)').join(', ') + (n > 3 ? ' y ' + (n - 3) + ' más' : '');
        const detalle = lista + ' · ' + u + (u === 1 ? ' unidad' : ' unidades') + (conFoto ? ' · ' + (conFoto === n ? (n === 1 ? 'con foto' : 'todas con foto') : conFoto + ' con foto') : '') + '. Para dar de baja.';
        const link = 'equipo-panel.html#mermas';
        for (const id of ids) {
          try { await sb('notificaciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ destinatario_id: id, icono: '📦', titulo, detalle, link }) }); } catch (e) {}
          try { await pushA(sb, id, { title: titulo, body: detalle, url: '/' + link, tag: 'mermas' }); } catch (e) {}
        }
      } catch (e) { console.error('mermas aviso:', e && e.message); }
    }

    if (b.accion === 'guardar') {
      if (!esCarga) return json(403, { error: 'Solo Iván carga mermas.' });
      const filas = (Array.isArray(b.filas) ? b.filas : []).slice(0, 500);
      if (!filas.length) return json(400, { error: 'No hay filas para guardar.' });
      const val = await validar(filas);
      const malas = val.map((v, i) => v.faltan ? { i, faltan: v.faltan } : null).filter(Boolean);
      const buenas = val.map((v, i) => v.fila ? { i, fila: v.fila, ev: String(filas[i].evento) } : null).filter(Boolean);
      if (!buenas.length) return json(200, { guardadas: [], malas });
      const cst = await costos([...new Set(buenas.map(x => x.fila.sku))]);
      // Número de evento: uno nuevo por cada evento de la planilla (las filas duplicadas comparten).
      const ult = await leer('mermas?select=evento&order=evento.desc&limit=1');
      let sig = ((ult[0] && ult[0].evento) || 0);
      const evMap = new Map();
      // Filas de un evento que ya tiene otras guardadas (se guardó una y la copia quedó incompleta):
      // conservan ese número si el evento es de quien carga.
      const reales = [...new Set(buenas.map(x => Number(filas[x.i].evento_real)).filter(n => Number.isInteger(n) && n > 0))];
      if (reales.length) {
        const propios = new Set((await leer('mermas?select=evento&cargado_por=eq.' + encodeURIComponent(user.id) + '&evento=in.(' + reales.join(',') + ')')).map(x => x.evento));
        buenas.forEach(x => { const n = Number(filas[x.i].evento_real); if (propios.has(n)) evMap.set(x.ev, n); });
      }
      const rows = buenas.map(x => {
        if (!evMap.has(x.ev)) evMap.set(x.ev, ++sig);
        const cu = cst.has(x.fila.sku) ? cst.get(x.fila.sku) : null;
        return { ...x.fila, evento: evMap.get(x.ev), costo_unit: cu, valor: valor(x.fila.unidades, cu), cargado_por: user.id, cargado_por_nombre: nombre, cargado_en: ahora };
      });
      const r = await sb('mermas?select=' + CAMPOS_REG, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar: ' + (await r.text()).slice(0, 160) });
      const ins = await r.json();
      await avisarBajas(ins);
      return json(200, { guardadas: buenas.map((x, k) => ({ i: x.i, registro: ins[k] })), malas });
    }

    if (b.accion === 'editar' || b.accion === 'borrar') {
      if (!esCarga) return json(403, { error: 'Solo Iván edita sus mermas.' });
      const id = idOk(b.id);
      const reg = id && (await leer('mermas?id=eq.' + id + '&select=' + CAMPOS_REG))[0];
      if (!reg) return json(404, { error: 'Ese registro ya no existe.' });
      if (reg.cargado_por !== user.id) return json(403, { error: 'Ese registro no lo cargaste vos.' });
      if (reg.baja) return json(409, { error: 'Laura ya lo dio de baja: no se puede cambiar. Si hay un error, avisale a ella.' });
      if (b.accion === 'borrar') {
        const r = await sb('mermas?id=eq.' + id + '&baja=eq.false', { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!r.ok) return json(502, { error: 'No se pudo borrar.' });
        if (!(await r.json()).length) return json(409, { error: 'Laura ya lo dio de baja: no se puede borrar.' });
        await borrarFotos(reg.fotos || []);
        return json(200, { ok: true });
      }
      const [v] = await validar([{ ...b.fila, _prev: reg }]);
      if (v.faltan) return json(200, { malas: [{ i: 0, faltan: v.faltan }] });
      let cu = reg.costo_unit == null ? null : Number(reg.costo_unit);
      // El costo queda el del momento de la carga; solo se vuelve a buscar si cambió el producto.
      if (v.fila.sku !== reg.sku) { const c = await costos([v.fila.sku]); cu = c.has(v.fila.sku) ? c.get(v.fila.sku) : null; }
      else { v.fila.producto = reg.producto; v.fila.familia = reg.familia; }
      const cambio = { ...v.fila, costo_unit: cu, valor: valor(v.fila.unidades, cu), modificado_por: user.id, modificado_por_nombre: nombre, modificado_en: ahora };
      const r = await sb('mermas?id=eq.' + id + '&baja=eq.false&select=' + CAMPOS_REG, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(cambio) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar el cambio.' });
      const out = await r.json();
      if (!out.length) return json(409, { error: 'Laura ya lo dio de baja: no se puede cambiar.' });
      await borrarFotos((reg.fotos || []).filter(f => !(out[0].fotos || []).includes(f)));
      return json(200, { registro: out[0], fotosUrl: await firmar(out[0].fotos || []) });
    }

    if (b.accion === 'baja') {
      if (!esBajas) return json(403, { error: 'Solo Laura marca las bajas.' });
      const id = idOk(b.id);
      if (!id) return json(400, { error: 'Falta el registro.' });
      const si = !!b.valor;
      const cambio = si ? { baja: true, baja_por: user.id, baja_por_nombre: nombre, baja_en: ahora } : { baja: false, baja_por: null, baja_por_nombre: null, baja_en: null };
      // La carga inicial del historial (sin usuario) queda dada de baja para siempre.
      const r = await sb('mermas?id=eq.' + id + '&cargado_por=not.is.null&select=' + CAMPOS_REG, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(cambio) });
      if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      const out = await r.json();
      if (!out.length) return json(404, { error: 'Ese registro ya no existe.' });
      return json(200, { registro: out[0] });
    }

    if (/^lista-/.test(b.accion || '')) {
      if (!esAdmin) return json(403, { error: 'Las listas las administra Sebastián.' });
      if (b.accion === 'lista-agregar') {
        const lista = String(b.lista || ''), n = txt(b.nombre, 80);
        if (!LISTAS.includes(lista) || !n) return json(400, { error: 'Escribí el nombre.' });
        const ex = await leer('mermas_listas?lista=eq.' + lista + '&select=nombre,orden');
        if (ex.some(x => x.nombre.toLowerCase() === n.toLowerCase())) return json(400, { error: 'Ya está en la lista.' });
        const orden = ex.reduce((m, x) => Math.max(m, x.orden || 0), 0) + 1;
        const r = await sb('mermas_listas', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lista, nombre: n, orden }) });
        if (!r.ok) return json(502, { error: 'No se pudo agregar.' });
      } else if (b.accion === 'lista-editar') {
        const id = idOk(b.id);
        const it = id && (await leer('mermas_listas?id=eq.' + id + '&select=id,lista,solo_historial'))[0];
        if (!it) return json(404, { error: 'Ese ítem no existe.' });
        if (it.solo_historial) return json(400, { error: '"Sin dato" es solo para el historial: no se edita.' });
        const cambio = {};
        if (b.nombre != null) {
          const n = txt(b.nombre, 80);
          if (!n) return json(400, { error: 'El nombre no puede quedar vacío.' });
          const ex = await leer('mermas_listas?lista=eq.' + it.lista + '&id=neq.' + id + '&select=nombre');
          if (ex.some(x => x.nombre.toLowerCase() === n.toLowerCase())) return json(400, { error: 'Ya hay otro con ese nombre.' });
          cambio.nombre = n;
        }
        if (b.activo != null) cambio.activo = !!b.activo;
        if (b.pide_ruta != null && it.lista === 'area') cambio.pide_ruta = !!b.pide_ruta;
        if (!Object.keys(cambio).length) return json(400, { error: 'Nada para cambiar.' });
        const r = await sb('mermas_listas?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(cambio) });
        if (!r.ok) return json(502, { error: 'No se pudo guardar.' });
      } else if (b.accion === 'lista-orden') {
        const lista = String(b.lista || '');
        const ids = (Array.isArray(b.ids) ? b.ids : []).map(idOk).filter(Boolean);
        if (!LISTAS.includes(lista) || !ids.length) return json(400, { error: 'Orden inválido.' });
        const propios = new Set((await leer('mermas_listas?lista=eq.' + lista + '&select=id')).map(x => x.id));
        for (let k = 0; k < ids.length; k++) {
          if (!propios.has(ids[k])) continue;
          await sb('mermas_listas?id=eq.' + ids[k], { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ orden: k + 1 }) });
        }
      } else return json(400, { error: 'Acción desconocida.' });
      return json(200, { listas: await traerListas() });
    }

    if (b.accion === 'familia-agregar' || b.accion === 'familia-editar') {
      if (!esAdmin) return json(403, { error: 'Las familias las administra Sebastián.' });
      const codigo = String(b.codigo || '').trim(), n = txt(b.nombre, 60);
      if (!/^\d{2}$/.test(codigo)) return json(400, { error: 'El código son 2 dígitos (ej. 07).' });
      if (!n) return json(400, { error: 'Escribí el nombre.' });
      const r = b.accion === 'familia-agregar'
        ? await sb('mermas_familias', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ codigo, nombre: n }) })
        : await sb('mermas_familias?codigo=eq.' + codigo, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ nombre: n }) });
      if (!r.ok) return json(r.status === 409 ? 400 : 502, { error: r.status === 409 ? 'Ese código ya está.' : 'No se pudo guardar.' });
      const familias = await traerFamilias();
      return json(200, { familias, familiasNuevas: await familiasNuevas(familias) });
    }

    return json(400, { error: 'Acción desconocida.' });
  } catch (e) {
    console.error('mermas:', e && e.message);
    return json(500, { error: 'Error del servidor: ' + ((e && e.message) || e) });
  }
};
