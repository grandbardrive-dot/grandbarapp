// ============================================================
//  GrandBar Hub · Function · gastos  (Análisis de gastos, 03/12/2026)
//  Reemplaza el Excel mensual de gastos de Kathy (contadora). CONFIDENCIAL: lo ven solo tres
//  personas, por mail (no por rol: ningún vendedor, supervisor ni otra persona de
//  administración, tampoco Diseño y Desarrollo):
//    · kolivares@  Kathy — administra: sube el balance, edita el plan de cuentas y sus listas,
//                  escribe observaciones y corrige la inflación.
//    · fmalanca@   Fernando — solo lectura.
//    · sbertoldi@  Sebastián — solo lectura.
//  Las tablas gastos_* no tienen reglas para la clave pública: solo se llega acá.
//
//  GET  → todo lo que necesita la pantalla (meses, montos, plan, listas, observaciones, IPC,
//         registro de cargas). La pantalla calcula los reportes (la clasificación vive en el
//         plan y se aplica a todo el historial).
//         Si a algún mes cargado le falta la inflación, la busca en la serie oficial del IPC
//         nivel general nacional del INDEC (datos.gob.ar) y la guarda con dos decimales.
//  POST → solo Kathy: { accion: cargar | plan | lista_agregar | lista_renombrar | lista_activo |
//         observacion | ipc }.
//  Env: HUB_SERVICE_ROLE
// ============================================================
const HUB_URL  = 'https://xqhyemccbwmzxqzkrtwa.supabase.co';
const HUB_ANON = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';
const { traerTodo } = require('./_paginar');

const ACCESO = {
  'kolivares@grandbar.com.ar': 'admin',
  'fmalanca@grandbar.com.ar': 'lectura',
  'sbertoldi@grandbar.com.ar': 'lectura',
};
// IPC nivel general, total nacional (base dic-2016), serie mensual de INDEC en datos.gob.ar.
const IPC_SERIE = '148.3_INIVELNAL_DICI_M_26';
const CODIGO = /^\d{2}(,\d{2})+$/;

const json = (s, b) => ({ statusCode: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(b) });

exports.handler = async (event) => {
  try {
    const srole = process.env.HUB_SERVICE_ROLE;
    if (!srole) return json(500, { error: 'Falta HUB_SERVICE_ROLE' });
    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json(401, { error: 'Sin sesión.' });
    const uRes = await fetch(HUB_URL + '/auth/v1/user', { headers: { apikey: HUB_ANON, Authorization: 'Bearer ' + token } });
    if (!uRes.ok) return json(401, { error: 'Se venció la sesión.' });
    const user = await uRes.json();
    const email = String(user.email || '').trim().toLowerCase();
    const acceso = ACCESO[email];
    if (!acceso) return json(403, { error: 'No tenés acceso a este módulo.' });

    const h = { apikey: srole, Authorization: 'Bearer ' + srole, 'Content-Type': 'application/json' };
    const fetcher = (path, opts = {}) => fetch(HUB_URL + '/rest/v1/' + path, { ...opts, headers: { ...h, ...(opts.headers || {}) } });
    const perfil = ((await fetcher('usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=nombre,activo').then(r => r.json()).catch(() => [])) || [])[0] || {};
    if (perfil.activo === false) return json(403, { error: 'Tu usuario está desactivado.' });
    const quien = perfil.nombre || email;

    if (event.httpMethod === 'GET') {
      let [meses, montos, plan, listas, obs, ipc, cargas] = await Promise.all([
        traerTodo(fetcher, 'gastos_meses?select=anio,mes,origen,venta_neta,ventas,total,cuentas,cargado_at,cargado_por&order=anio,mes'),
        traerTodo(fetcher, 'gastos_montos?select=anio,mes,codigo,monto&order=anio,mes,codigo', 200000),
        traerTodo(fetcher, 'gastos_plan?select=codigo,nombre,departamento_id,tipo_id,sucursal_id&order=codigo'),
        traerTodo(fetcher, 'gastos_listas?select=id,tipo,valor,activo,orden&order=tipo,orden,valor'),
        traerTodo(fetcher, 'gastos_observaciones?select=codigo,anio,mes,texto,actualizado_por,actualizado_at'),
        traerTodo(fetcher, 'gastos_ipc?select=anio,mes,valor,fuente,actualizado_por&order=anio,mes'),
        fetcher('gastos_cargas?select=*&order=cargado_at.desc&limit=60').then(r => r.ok ? r.json() : []),
      ]);
      const faltaIpc = meses.some(m => !ipc.some(i => i.anio === m.anio && i.mes === m.mes));
      if (faltaIpc) {
        const nuevos = await ipcIndec(meses);
        const tiene = new Set(ipc.map(i => i.anio * 12 + i.mes));
        const guardar = nuevos.filter(n => !tiene.has(n.anio * 12 + n.mes));
        if (guardar.length) {
          await fetcher('gastos_ipc', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify(guardar.map(n => ({ ...n, fuente: 'INDEC' }))) }).catch(() => {});
          ipc = ipc.concat(guardar.map(n => ({ ...n, fuente: 'INDEC' })));
        }
      }
      return json(200, { acceso, quien, meses, montos, plan, listas, observaciones: obs, ipc, cargas });
    }

    if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido.' });
    if (acceso !== 'admin') return json(403, { error: 'Solo lectura.' });
    let b; try { b = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Pedido inválido.' }); }
    const ahora = new Date().toISOString();
    const escribir = async (path, method, body, prefer) => {
      const r = await fetcher(path, { method, headers: prefer ? { Prefer: prefer } : {}, body: body == null ? undefined : JSON.stringify(body) });
      if (!r.ok) { const t = await r.text(); throw new Error(t.includes('duplicate') ? 'Ese valor ya existe en la lista.' : 'No se pudo guardar (' + r.status + ').'); }
      return r;
    };
    const anioMes = () => {
      const anio = Number(b.anio), mes = Number(b.mes);
      if (!Number.isInteger(anio) || anio < 2000 || anio > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) throw new Error('Mes inválido.');
      return { anio, mes };
    };

    switch (b.accion) {
      case 'cargar': {
        const { anio, mes } = anioMes();
        const filas = Array.isArray(b.filas) ? b.filas : [];
        const vistos = new Set();
        for (const f of filas) {
          const c = String(f.codigo || '');
          if (!CODIGO.test(c) || !c.startsWith('05,') || c.startsWith('05,01')) return json(400, { error: 'Código de gasto inválido: ' + c });
          if (vistos.has(c)) return json(400, { error: 'El código ' + c + ' está repetido en el archivo.' });
          vistos.add(c);
          if (!Number.isFinite(Number(f.monto))) return json(400, { error: 'Monto inválido en ' + c });
        }
        const vn = b.venta_neta == null ? null : Number(b.venta_neta);
        const r = await fetcher('rpc/gastos_cargar', { method: 'POST', body: JSON.stringify({ p: {
          anio, mes, reemplazar: !!b.reemplazar, origen: 'balance', usuario: quien,
          archivo: String(b.archivo || '').slice(0, 200),
          total_archivo: Number.isFinite(Number(b.total_archivo)) ? Number(b.total_archivo) : null,
          venta_neta: Number.isFinite(vn) ? vn : null, ventas: b.ventas || null,
          filas: filas.map(f => ({ codigo: String(f.codigo), nombre: String(f.nombre || '').trim().slice(0, 120), monto: Number(f.monto) })),
        } }) });
        const t = await r.json().catch(() => ({}));
        if (!r.ok) {
          const msg = String(t.message || t.error || '');
          if (msg.includes('MES_EXISTE')) return json(409, { error: 'Ese mes ya está cargado.' });
          return json(400, { error: msg || 'No se pudo cargar el balance.' });
        }
        return json(200, { ok: true, resultado: t });
      }
      case 'plan': {
        const c = String(b.codigo || '');
        if (!CODIGO.test(c)) return json(400, { error: 'Código inválido.' });
        const cambio = { actualizado_at: ahora, actualizado_por: quien };
        for (const k of ['departamento_id', 'tipo_id', 'sucursal_id']) {
          if (k in b) cambio[k] = b[k] == null || b[k] === '' ? null : Number(b[k]);
        }
        await escribir('gastos_plan?codigo=eq.' + encodeURIComponent(c), 'PATCH', cambio);
        return json(200, { ok: true });
      }
      case 'lista_agregar': {
        if (!['departamento', 'tipo', 'sucursal'].includes(b.tipo)) return json(400, { error: 'Lista inválida.' });
        const valor = String(b.valor || '').trim().slice(0, 60);
        if (!valor) return json(400, { error: 'Escribí el valor.' });
        await escribir('gastos_listas', 'POST', { tipo: b.tipo, valor, orden: 999 });
        return json(200, { ok: true });
      }
      case 'lista_renombrar': {
        const valor = String(b.valor || '').trim().slice(0, 60);
        if (!valor) return json(400, { error: 'Escribí el valor.' });
        await escribir('gastos_listas?id=eq.' + Number(b.id), 'PATCH', { valor });
        return json(200, { ok: true });
      }
      case 'lista_activo': {
        await escribir('gastos_listas?id=eq.' + Number(b.id), 'PATCH', { activo: !!b.activo });
        return json(200, { ok: true });
      }
      case 'observacion': {
        const { anio, mes } = anioMes();
        const c = String(b.codigo || '');
        if (!CODIGO.test(c)) return json(400, { error: 'Código inválido.' });
        const texto = String(b.texto || '').trim().slice(0, 1000);
        const filtro = 'gastos_observaciones?codigo=eq.' + encodeURIComponent(c) + '&anio=eq.' + anio + '&mes=eq.' + mes;
        if (!texto) await escribir(filtro, 'DELETE');
        else await escribir('gastos_observaciones', 'POST', { codigo: c, anio, mes, texto, actualizado_at: ahora, actualizado_por: quien }, 'resolution=merge-duplicates');
        return json(200, { ok: true });
      }
      case 'ipc': {
        // Valor a mano (el INDEC lo publica a mitad del mes siguiente). Vacío = volver al dato del INDEC.
        const { anio, mes } = anioMes();
        const filtro = 'gastos_ipc?anio=eq.' + anio + '&mes=eq.' + mes;
        if (b.valor == null || b.valor === '') { await escribir(filtro, 'DELETE'); return json(200, { ok: true }); }
        const v = Math.round(Number(b.valor) * 100) / 100;
        if (!Number.isFinite(v) || Math.abs(v) > 1000) return json(400, { error: 'Valor inválido.' });
        await escribir('gastos_ipc', 'POST', { anio, mes, valor: v, fuente: 'manual', actualizado_at: ahora, actualizado_por: quien }, 'resolution=merge-duplicates');
        return json(200, { ok: true });
      }
      default: return json(400, { error: 'Acción desconocida.' });
    }
  } catch (e) {
    return json(500, { error: e.message || String(e) });
  }
};

// Variación mensual del IPC (dos decimales) para los meses cargados, calculada desde el índice.
async function ipcIndec(meses) {
  if (!meses.length) return [];
  const p = meses[0];
  const ini = new Date(Date.UTC(p.anio, p.mes - 2, 1)).toISOString().slice(0, 10);
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch('https://apis.datos.gob.ar/series/api/series/?ids=' + IPC_SERIE + '&start_date=' + ini + '&limit=1000&format=json', { signal: ctl.signal });
    if (!r.ok) return [];
    const d = await r.json();
    const serie = (d.data || []).filter(x => x[1] != null);
    const out = [];
    for (let i = 1; i < serie.length; i++) {
      const [f, v] = serie[i], ant = serie[i - 1][1];
      const anio = Number(f.slice(0, 4)), mes = Number(f.slice(5, 7));
      const pa = new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7);
      if (serie[i - 1][0].slice(0, 7) !== pa) continue;     // solo meses consecutivos
      if (!meses.some(m => m.anio === anio && m.mes === mes)) continue;
      out.push({ anio, mes, valor: Math.round((v / ant - 1) * 10000) / 100 });
    }
    return out;
  } catch (e) { return []; } finally { clearTimeout(to); }
}
