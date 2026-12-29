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
//         Si a algún mes cargado le falta la inflación, toma la mayorista del INDEC
//         (IPIM nivel general, _ipim.js) y la guarda con dos decimales.
//  POST → solo Kathy: { accion: cargar | plan | lista_agregar | lista_renombrar | lista_activo |
//         observacion | ipc }.
//
//  EERR (29/12/2026): Estado de Resultados, pantalla eerr.html. SOLO Kathy (ACCESO_EERR).
//  GET ?vista=eerr → por mes, la suma de cada grupo de INDICADORES. Sale del mismo balance: los
//  gastos (05) de gastos_montos y el resto (04, 05,01 y el Anticipo de Ganancias) de
//  gastos_eerr_montos, tabla aparte para que el tablero de gastos no cambie. Los grupos se
//  reconocen por gastos_listas.clave, no por el nombre (Kathy puede renombrarlos).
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
const ACCESO_EERR = ['kolivares@grandbar.com.ar'];
const { serieIpim } = require('./_ipim');   // inflación mayorista (24/12/2026; antes, IPC). La tabla y la acción se siguen llamando "ipc".
const CODIGO = /^\d{2}(,\d{2})+$/;
const esGasto = c => c.startsWith('05,') && !c.startsWith('05,01');
const ANTICIPO = '01,01,03,02,01,13';
const esEerr = c => c.startsWith('04,') || c.startsWith('05,01') || c === ANTICIPO;   // las que solo usa el EERR
const GRUPOS = ['ventas', 'cvd', 'cvi', 'cfo', 'fin', 'ext', 'amo', 'ant'];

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

    if (event.httpMethod === 'GET' && (event.queryStringParameters || {}).vista === 'eerr') {
      if (!ACCESO_EERR.includes(email)) return json(403, { error: 'No tenés acceso a este módulo.' });
      const [meses, gastos, resto, plan, listas] = await Promise.all([
        traerTodo(fetcher, 'gastos_meses?select=anio,mes,eerr_cuentas,cargado_at,cargado_por&order=anio,mes', 20000, true),
        traerTodo(fetcher, 'gastos_montos?select=anio,mes,codigo,monto&order=anio,mes,codigo', 200000, true),
        traerTodo(fetcher, 'gastos_eerr_montos?select=anio,mes,codigo,monto&order=anio,mes,codigo', 200000, true),
        traerTodo(fetcher, 'gastos_plan?select=codigo,nombre,indicador_id&order=codigo', 20000, true),
        traerTodo(fetcher, 'gastos_listas?select=id,clave&tipo=eq.indicador&order=id', 20000, true),
      ]);
      const clave = new Map(listas.map(l => [l.id, l.clave])), cta = new Map(plan.map(p => [p.codigo, p]));
      const out = new Map(meses.map(m => [m.anio + '-' + m.mes, { ...m, grupos: Object.fromEntries(GRUPOS.map(g => [g, 0])), afuera: [], pendientes: [] }]));
      for (const x of gastos.concat(resto)) {
        const m = out.get(x.anio + '-' + x.mes); if (!m) continue;
        const v = Number(x.monto), p = cta.get(x.codigo) || { nombre: x.codigo, indicador_id: null }, g = clave.get(p.indicador_id);
        if (GRUPOS.includes(g)) m.grupos[g] += v;
        else if (Math.abs(v) >= 0.005) (g === 'no_usar' ? m.afuera : m.pendientes).push({ codigo: x.codigo, nombre: p.nombre, monto: v });
      }
      return json(200, { quien, meses: [...out.values()] });
    }

    if (event.httpMethod === 'GET') {
      let [meses, montos, plan, listas, obs, ipc, cargas] = await Promise.all([
        traerTodo(fetcher, 'gastos_meses?select=anio,mes,origen,venta_neta,ventas,total,cuentas,eerr_cuentas,cargado_at,cargado_por&order=anio,mes'),
        traerTodo(fetcher, 'gastos_montos?select=anio,mes,codigo,monto&order=anio,mes,codigo', 200000),
        traerTodo(fetcher, 'gastos_plan?select=codigo,nombre,departamento_id,tipo_id,sucursal_id,indicador_id&order=codigo'),
        traerTodo(fetcher, 'gastos_listas?select=id,tipo,valor,activo,orden,clave&order=tipo,orden,valor'),
        traerTodo(fetcher, 'gastos_observaciones?select=codigo,anio,mes,texto,actualizado_por,actualizado_at'),
        traerTodo(fetcher, 'gastos_ipc?select=anio,mes,valor,fuente,actualizado_por&order=anio,mes'),
        fetcher('gastos_cargas?select=*&order=cargado_at.desc&limit=60').then(r => r.ok ? r.json() : []),
      ]);
      // Las cuentas que son solo del EERR las ve únicamente quien ve el EERR.
      if (!ACCESO_EERR.includes(email)) {
        plan = plan.filter(p => esGasto(p.codigo));
        meses = meses.map(({ eerr_cuentas, ...m }) => m);
        cargas = cargas.map(({ eerr_cuentas, ...c }) => c);
      }
      // Desde el 24/12/2026 es la mayorista (fuente 'IPIM'). Las filas 'INDEC' son el IPC de antes: no se
      // muestran y se reemplazan solas. Lo cargado a mano ('manual') no se toca.
      ipc = ipc.filter(i => i.fuente !== 'INDEC');
      const faltan = meses.filter(m => !ipc.some(i => i.anio === m.anio && i.mes === m.mes));
      if (faltan.length) {
        const guardar = (await ipimIndec(faltan)).map(n => ({ ...n, fuente: 'IPIM', actualizado_at: new Date().toISOString() }));
        if (guardar.length) {
          await fetcher('gastos_ipc', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(guardar) }).catch(() => {});
          ipc = ipc.concat(guardar);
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
          if (!CODIGO.test(c) || !esGasto(c)) return json(400, { error: 'Código de gasto inválido: ' + c });
          if (vistos.has(c)) return json(400, { error: 'El código ' + c + ' está repetido en el archivo.' });
          vistos.add(c);
          if (!Number.isFinite(Number(f.monto))) return json(400, { error: 'Monto inválido en ' + c });
        }
        const eerr = Array.isArray(b.eerr) ? b.eerr : [];
        for (const f of eerr) {
          const c = String(f.codigo || '');
          if (!CODIGO.test(c) || !esEerr(c)) return json(400, { error: 'Código del EERR inválido: ' + c });
          if (vistos.has(c)) return json(400, { error: 'El código ' + c + ' está repetido en el archivo.' });
          vistos.add(c);
          if (!Number.isFinite(Number(f.monto))) return json(400, { error: 'Monto inválido en ' + c });
        }
        const limpias = l => l.map(f => ({ codigo: String(f.codigo), nombre: String(f.nombre || '').trim().slice(0, 120), monto: Number(f.monto) }));
        const vn = b.venta_neta == null ? null : Number(b.venta_neta);
        const r = await fetcher('rpc/gastos_cargar', { method: 'POST', body: JSON.stringify({ p: {
          anio, mes, reemplazar: !!b.reemplazar, origen: 'balance', usuario: quien,
          archivo: String(b.archivo || '').slice(0, 200),
          total_archivo: Number.isFinite(Number(b.total_archivo)) ? Number(b.total_archivo) : null,
          venta_neta: Number.isFinite(vn) ? vn : null, ventas: b.ventas || null,
          filas: limpias(filas), eerr: limpias(eerr),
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
        for (const k of ['departamento_id', 'tipo_id', 'sucursal_id', 'indicador_id']) {
          if (k in b) cambio[k] = b[k] == null || b[k] === '' ? null : Number(b[k]);
        }
        await escribir('gastos_plan?codigo=eq.' + encodeURIComponent(c), 'PATCH', cambio);
        return json(200, { ok: true });
      }
      case 'lista_agregar': {
        if (!['departamento', 'tipo', 'sucursal', 'indicador'].includes(b.tipo)) return json(400, { error: 'Lista inválida.' });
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

// Variación mensual del IPIM (dos decimales) para los meses cargados, calculada desde el índice.
async function ipimIndec(meses) {
  try {
    const serie = await serieIpim(4000);
    return meses.map(({ anio, mes }) => {
      const v = serie[new Date(Date.UTC(anio, mes - 1, 1)).toISOString().slice(0, 7)];
      const ant = serie[new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7)];
      return v && ant ? { anio, mes, valor: Math.round((v / ant - 1) * 10000) / 100 } : null;
    }).filter(Boolean);
  } catch (e) { return []; }
}
