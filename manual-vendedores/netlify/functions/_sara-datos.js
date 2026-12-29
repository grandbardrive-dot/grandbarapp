// ============================================================
//  Lo que Sara consulta para contestar con datos (29/12/2026).
//  Pedido del usuario: "que sea consultiva, traiga datos"; a Martín Juárez le decía que no podía ver
//  a quién le vendió Daniel Pérez, y a Facu Llaver le adivinó el rubro de seis clientes por el
//  nombre cuando está cargado en el sistema.
//
//  Solo lee, de la base del Manual, que baja de CUBO: clientes (rubro y vendedor, cada hora),
//  ventas_cliente (cada 20 minutos) y productos_grandbar (stock, una vez por día).
//
//  Qué ve cada uno (alcanceDe). Es lo mismo que ya ve en su panel:
//   · Vendedor y tienda mayorista: su cartera y sus ventas.
//   · Supervisor: los vendedores de su equipo (_equipo.js) y él.
//   · KAF: los clientes de su región y solo las ventas de su marca, en unidades (los montos son de GrandBar).
//   · Trade, Diseño, Tesorería, Administración y Sebastián: todos los vendedores.
//   · Luciana (compras): todos los vendedores, en unidades.
//   · Andrea, Laura, Kathy, Reclamos y Facturación: ficha del cliente y stock. Depósito y mermas: stock.
//  Nunca salen el costo ni el margen.
//
//  Reglas de los números, las mismas de las pantallas:
//   · Con compra = facturado con el código de ese vendedor con algún renglón con unidades (una nota
//     de crédito sola no cuenta). Las unidades son netas de notas de crédito.
//   · Vendedores excluidos: _vendedores-excluidos.js. No figuran ni suman.
//   · Cliente activo: vigente en CUBO (_cuentas-vigentes.js) y no quitado de la cartera
//     (clientes_estado por código y, si no figura, la columna activo del Manual).
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================
const E = require('./_entrevistador');
const FAMILIA2 = require('./_familia2');
const { excluidos, esExcluido, cod3 } = require('./_vendedores-excluidos');
const { esDelEquipo, SAN_LUIS_CODIGOS } = require('./_equipo');
const { miraDireccion } = require('./_ver-direccion');
const { filtroVigentes } = require('./_cuentas-vigentes');
const { traerTodo } = require('./_paginar');

const MAN_URL = 'https://fzaxwuuodseyyinveknn.supabase.co';
const MAN_KEY = process.env.MANUAL_ANON_KEY || 'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk';

const TODO_CON_MONTOS = ['torneo', 'diseno', 'tesoreria', 'administracion'];
const TODO_SIN_MONTOS = ['compras'];
const VE_FICHAS       = ['equipo_admin', 'reclamos', 'facturacion'];
const VE_STOCK        = ['deposito', 'mermas'];

// ── Texto ───────────────────────────────────────────────────
// "Almacén  La Esquina" → "almacen la esquina"; "Jack Daniel´s" → "jack daniels"
const nrm = s => String(s == null ? '' : s).replace(/[´'`’‘]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Además sin letras dobles: "ramazotti" encuentra "Ramazzotti".
const flojo = s => nrm(s).replace(/([a-z])\1/g, '$1');
const palabras = s => flojo(s).split(' ').filter(Boolean);
const codCli = s => { const t = String(s == null ? '' : s).trim(); return /^\d{1,5}$/.test(t) ? t.padStart(5, '0') : t; };
const num = x => Number(x) || 0;
const r0 = x => Math.round(num(x));
const pesos = x => '$ ' + String(r0(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// ── Fechas ──────────────────────────────────────────────────
const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T12:00:00Z'));
const sumaDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const VENTAS_DESDE = '2025-01-02';   // desde cuándo hay ventas por cliente
function periodo(desde, hasta, dias) {
  const hoy = E.hoyAR();
  let h = esFecha(hasta) ? hasta : hoy; if (h > hoy) h = hoy;
  let d = esFecha(desde) ? desde : sumaDias(h, -(dias || 90)); if (d < VENTAS_DESDE) d = VENTAS_DESDE;
  if (d > h) throw new Error('El periodo esta al reves: desde ' + d + ' hasta ' + h + '.');
  return { desde: d, hasta: h };
}
// Un tramo por mes: la base lee cada mes una sola vez en lugar de releer todo el período por página.
function tramos(desde, hasta) {
  const out = [];
  for (let d = desde; d <= hasta;) {
    const [a, m] = d.split('-').map(Number);
    const fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    const h = fin < hasta ? fin : hasta;
    out.push([d, h]); d = sumaDias(h, 1);
  }
  return out;
}

// ── Base del Manual ─────────────────────────────────────────
const LENTA = 'La base de ventas esta lenta en este momento.';
async function pagina(path, desde) {
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(z => setTimeout(z, 700 * i));
    let r = null;
    try {
      r = await fetch(MAN_URL + '/rest/v1/' + path, {
        headers: { apikey: MAN_KEY, Authorization: 'Bearer ' + MAN_KEY, 'Range-Unit': 'items', Range: desde + '-' + (desde + 999) },
        signal: AbortSignal.timeout(12000),
      });
    } catch (e) { continue; }
    if (r.status === 416) return [];
    if (r.ok) { const j = await r.json().catch(() => null); if (Array.isArray(j)) return j; continue; }
    if (r.status < 500) throw new Error('No se pudo leer ' + path.split('?')[0] + ' (' + r.status + ')');
  }
  throw new Error(LENTA);
}
// Todas las filas: la base corta en 1000 sin avisar. `path` lleva su order=.
async function todo(path, tope) {
  const out = [];
  for (let d = 0; ; d += 1000) {
    const l = await pagina(path, d);
    out.push(...l);
    if (l.length < 1000) return out;
    if (out.length >= (tope || 60000)) throw new Error('Son demasiados datos para una sola consulta. Acotá el periodo, el vendedor o el producto.');
  }
}
async function deA(lista, n, f) {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(...await Promise.all(lista.slice(i, i + n).map(f)));
  return out;
}

// Listas que no cambian durante una charla (10 minutos en memoria).
const MEMO = new Map();
async function memo(k, f) {
  const c = MEMO.get(k);
  if (c && Date.now() - c.t < 10 * 60e3) return c.v;
  const v = await f();
  MEMO.set(k, { t: Date.now(), v });
  return v;
}
const productos = () => memo('productos', async () => {
  const l = await todo('productos_grandbar?select=codigo,descripcion,stock,actualizado_en&order=codigo.asc');
  return l.map(p => ({ sku: p.codigo, nombre: String(p.descripcion || '').trim(), stock: p.stock, act: p.actualizado_en, busca: ' ' + flojo(p.descripcion) }));
});
const vendedoresManual = () => memo('vendedores', () => todo('vendedores?select=id,nombre,codigo&order=codigo.asc'));
// Cuentas vigentes en CUBO (base de Cobranzas). null si no se pueden leer: entonces manda el Manual.
async function vigentesCubo() {
  const k = process.env.COBRANZAS_SERVICE_ROLE;
  if (!k) return null;
  const cob = (p, o) => fetch('https://qpaoyfubyaloyhepatlm.supabase.co/rest/v1/' + p, { headers: Object.assign({ apikey: k, Authorization: 'Bearer ' + k }, (o && o.headers) || {}), signal: AbortSignal.timeout(12000) });
  try {
    const vig = await filtroVigentes(cob);
    if (!vig) return null;
    const l = await traerTodo(cob, 'cuentas_cubo?select=codigo,nombre,vendedor&' + vig + '&order=codigo.asc', 20000, true);
    return l.length ? new Map(l.map(x => [codCli(x.codigo), x])) : null;
  } catch (e) { return null; }
}
const clientesManual = () => memo('clientes', async () => {
  const [cl, est, vig, vs] = await Promise.all([
    todo('clientes?select=codigo_cliente,nombre,direccion,tipo,vendedor_id,activo&order=codigo_cliente.asc,id.asc'),
    todo('clientes_estado?select=codigo,activo&order=codigo.asc'),
    vigentesCubo(), vendedoresManual(),
  ]);
  const e = new Map(est.map(x => [codCli(x.codigo), x.activo])), hay = new Set();
  const out = cl.map(c => {
    const codigo = codCli(c.codigo_cliente); hay.add(codigo);
    return { codigo, nombre: String(c.nombre || '').trim(), tipo: c.tipo || null, direccion: c.direccion || null, vid: c.vendedor_id,
      activo: (e.has(codigo) ? e.get(codigo) : c.activo) !== false && (!vig || vig.has(codigo)) };
  });
  // Una cuenta nueva de CUBO que todavía no llegó al Manual (se copia cada hora): va, sin rubro.
  if (vig) for (const [codigo, x] of vig) if (!hay.has(codigo)) {
    const v = vs.find(y => cod3(y.codigo) === cod3(x.vendedor));
    out.push({ codigo, nombre: String(x.nombre || '').trim(), tipo: null, direccion: null, vid: v ? v.id : null, activo: e.get(codigo) !== false });
  }
  return out;
});

// ── Quién es y hasta dónde ve ───────────────────────────────
//  ve: 'vendedor' | 'equipo' | 'marca' | 'todo' | 'fichas' | 'stock' | 'nada'
//  codigos: Set con los vendedores que ve, o null si no se limita por vendedor.
async function alcanceDe(yo) {
  if (yo._alcance) return yo._alcance;
  const uid = encodeURIComponent(yo.id);
  const [u, EX] = await Promise.all([
    E.leer('usuarios?id=eq.' + uid + '&select=nombre,rol,codigo_vendedor,es_supervisor,canal,region').then(l => l[0] || {}),
    excluidos(),
  ]);
  const rol = String(u.rol || '').toLowerCase();
  const propio = String(u.codigo_vendedor || '').trim() ? cod3(u.codigo_vendedor) : null;
  const A = { ve: 'nada', codigos: null, montos: false, region: null, prefijos: null, marca: null, EX };
  if (u.es_supervisor) {
    const g = await E.leer('usuarios?rol=eq.ventas&activo=is.true&select=nombre,codigo_vendedor,canal,region');
    A.ve = 'equipo'; A.montos = true;
    A.codigos = new Set(g.filter(x => x.codigo_vendedor && !esExcluido(EX, x.codigo_vendedor) && esDelEquipo(u, x)).map(x => cod3(x.codigo_vendedor)).concat(propio ? [propio] : []));
  } else if (rol === 'kaf') {
    const p = (await E.leer('kaf_perfiles?usuario_id=eq.' + uid + '&select=marca,prefijos,region'))[0];
    if (p) { A.ve = 'marca'; A.marca = p.marca; A.region = p.region || null; A.prefijos = (p.prefijos || []).filter(x => /^\d{2,6}$/.test(x)); }
  } else if ((rol === 'ventas' || rol === 'mayorista') && propio) {
    A.ve = 'vendedor'; A.montos = true; A.codigos = new Set([propio]);
  } else if (TODO_CON_MONTOS.includes(rol) || miraDireccion(yo.email)) {
    A.ve = 'todo'; A.montos = true;
    // Romina (San Luis) trabaja solo con San Luis, como su panel.
    if (rol === 'tesoreria' && nrm(u.region) === 'san luis') A.region = 'san_luis';
  } else if (TODO_SIN_MONTOS.includes(rol)) A.ve = 'todo';
  else if (VE_FICHAS.includes(rol)) A.ve = 'fichas';
  else if (VE_STOCK.includes(rol)) A.ve = 'stock';
  yo._alcance = A;
  return A;
}
// Para los KAF, la misma cuenta que su panel (kaf.js); para el resto, también las tiendas de San Luis.
const enRegion = (A, c) => !A.region || (SAN_LUIS_CODIGOS.has(c) || (A.ve !== 'marca' && ['008', '032'].includes(c)) ? 'san_luis' : 'mendoza') === A.region;
const pideVentas = A => { if (!['vendedor', 'equipo', 'marca', 'todo'].includes(A.ve)) throw new Error('Las ventas por cliente no estan dentro de lo que ve su puesto.'); };

// Vendedores que esta persona puede consultar: [{ codigo, nombre, id }]
async function vendedoresDe(A) {
  return (await vendedoresManual()).map(v => ({ id: v.id, codigo: cod3(v.codigo), nombre: String(v.nombre || '').trim() }))
    .filter(v => v.codigo && !esExcluido(A.EX, v.codigo) && (!A.codigos || A.codigos.has(v.codigo)) && enRegion(A, v.codigo));
}
// Un vendedor por nombre o código, dentro de los suyos.
async function elegirVendedor(A, texto) {
  const lista = await vendedoresDe(A);
  if (!texto || !String(texto).trim()) return lista;
  const q = String(texto).trim();
  const porCod = /^\d{1,3}$/.test(q) ? lista.filter(v => v.codigo === cod3(q)) : [];
  const ps = palabras(q);
  const hit = porCod.length ? porCod : lista.filter(v => { const n = ' ' + flojo(v.nombre); return ps.every(p => n.includes(' ' + p)); });
  if (!hit.length) throw new Error('No hay ningun vendedor "' + q + '" entre los que puede ver. Son: ' + lista.map(v => v.nombre + ' (' + v.codigo + ')').join(', ') + '.');
  return hit;
}
// Los clientes que ve, con su vendedor. En la ficha de un KAF o de Administración entran todos los de la región.
async function clientesDe(A) {
  const [cl, vs] = await Promise.all([clientesManual(), vendedoresManual()]);
  const v = new Map(vs.map(x => [x.id, { codigo: cod3(x.codigo), nombre: String(x.nombre || '').trim() }]));
  return cl.map(c => {
    const d = v.get(c.vid) || null;
    return { ...c, vc: d ? d.codigo : null, vendedor: d && !esExcluido(A.EX, d.codigo) ? d.nombre : null };
  }).filter(c => (!A.codigos || A.codigos.has(c.vc)) && (!c.vc || enRegion(A, c.vc)));
}

// ── Productos ───────────────────────────────────────────────
// Copas, vasos y exhibidores están cargados junto con las bebidas: no son "compró el producto".
const MATERIAL = /^(copa|copas|vaso|vasos|jarra|jarras|frapera|fraperas|exhibidor|exhibidores|heladera|posavaso|posavasos|bolsa|bolsas|remera|remeras|gorra|gorras|hielera|display)\b/;
// Proveedores que en CUBO están repartidos en varios códigos (los mismos que usan los paneles KAF).
const GRUPOS = { campari: ['0204', '0253'], penaflor: ['0102', '0112', '0127', '0106', '0194', '0117'], pernod: ['0201', '1002', '1004'] };
function prefijosDe(texto) {
  const q = flojo(texto);
  for (const k of Object.keys(GRUPOS)) if (q.includes(k)) return { prefijos: GRUPOS[k], nombre: k === 'penaflor' ? 'Grupo Peñaflor' : k === 'pernod' ? 'Pernod Ricard' : 'Campari' };
  const ps = q.split(' ').filter(p => p && !['bodega', 'bodegas', 'grupo', 'de', 'la', 'el', 'los', 'las'].includes(p));
  if (!ps.length) return null;
  const hit = Object.entries(FAMILIA2).filter(([, n]) => { const x = ' ' + flojo(n); return ps.every(p => x.includes(' ' + p)); });
  return hit.length ? { prefijos: hit.map(([c]) => c), nombre: [...new Set(hit.map(([, n]) => n))].join(', ') } : null;
}
const RUBROS = { vinos: ['01'], vino: ['01'], espirituosas: ['02'], spirits: ['02'], destilados: ['02'], cervezas: ['05'], cerveza: ['05'], 'sin alcohol': ['07', '08'], cafe: ['04'], cafes: ['04'] };

const rango = f => 'and(sku.gte.' + f + ',sku.lt.' + String(Number(f) + 1).padStart(f.length, '0') + ')';

// Artículos que pide: por palabras del nombre, por código y/o por proveedor o rubro.
async function elegirProductos(A, { producto, proveedor }) {
  let l = await productos(), nombre = [], prefijos = null;   // prefijos = lo más amplio que hay que leer
  if (proveedor && String(proveedor).trim()) {
    const rub = RUBROS[nrm(proveedor)];
    const p = rub ? { prefijos: rub, nombre: nrm(proveedor) } : prefijosDe(proveedor);
    if (!p) throw new Error('No encontre el proveedor "' + proveedor + '". Si es una marca o un producto, buscalo por producto.');
    prefijos = p.prefijos; nombre.push(p.nombre);
    l = l.filter(x => prefijos.some(f => x.sku.startsWith(f)));
  }
  if (producto && String(producto).trim()) {
    const q = String(producto).trim();
    const porCod = /^\d{6,8}$/.test(q) ? l.filter(x => x.sku === q.padStart(8, '0')) : [];
    const ps = palabras(q);
    l = porCod.length ? porCod : l.filter(x => ps.every(p => x.busca.includes(' ' + p)));
    if (!l.length) throw new Error('No hay ningun articulo que coincida con "' + q + '"' + (nombre.length ? ' en ' + nombre[0] : '') + '. Probá con menos palabras o con la marca sola.');
    nombre.unshift(q);
  }
  if (A.prefijos) {
    l = l.filter(x => A.prefijos.some(f => x.sku.startsWith(f)));
    if (!l.length) throw new Error('Solo ve los productos de su marca (' + A.marca + ').');
    prefijos = A.prefijos;
    if (!nombre.length) nombre = [A.marca];
  }
  l = l.filter(x => !MATERIAL.test(nrm(x.nombre)));
  const acotado = !!(producto || proveedor || A.prefijos);
  // Cómo se filtra en la base: por artículo si son pocos y si no por proveedor. '' = se lee todo y se filtra acá.
  const filtro = !acotado ? '' : l.length <= 150 ? '&sku=in.(' + l.map(x => x.sku).join(',') + ')' : prefijos ? '&or=(' + prefijos.map(rango).join(',') + ')' : '';
  return { lista: l, filtro, nombre: nombre.join(' de ') || 'todos los productos', acotado };
}

// ── Ventas ──────────────────────────────────────────────────
// Renglones de venta del período, solo de los artículos elegidos.
async function ventas({ desde, hasta, P, codigos, cliente }) {
  const skus = new Set(P.lista.map(x => x.sku));
  let f = P.filtro;
  if (codigos) f += '&vendedor=in.(' + [...codigos].join(',') + ')';
  if (cliente) f += '&cliente_codigo=eq.' + encodeURIComponent(cliente);
  const base = 'ventas_cliente?select=cliente_codigo,sku,fecha,unidades,importe,vendedor' + f + '&order=cliente_codigo.asc,sku.asc,fecha.asc,vendedor.asc';
  const cortes = cliente ? [[desde, hasta]] : tramos(desde, hasta);
  const partes = await deA(cortes, 4, ([d, h]) => todo(base + '&fecha=gte.' + d + '&fecha=lte.' + h, 40000));
  const out = [];
  for (const l of partes) for (const x of l) {
    if (P.acotado && !skus.has(x.sku)) continue;
    out.push({ c: codCli(x.cliente_codigo), s: x.sku, f: x.fecha, u: num(x.unidades), i: num(x.importe), v: cod3(x.vendedor) });
  }
  return out;
}
const enBase = P => !!P.filtro;   // ¿el filtro de artículo va en la consulta?

// ── Consultas ───────────────────────────────────────────────

// Clientes por nombre o código (varios a la vez), por rubro o por vendedor.
async function buscarClientes(yo, { buscar, tipo, vendedor }) {
  const A = await alcanceDe(yo);
  if (['nada', 'stock'].includes(A.ve)) throw new Error('Los datos de clientes no estan dentro de lo que ve su puesto.');
  let l = await clientesDe(A);
  if (vendedor && String(vendedor).trim()) { const vs = new Set((await elegirVendedor(A, vendedor)).map(v => v.codigo)); l = l.filter(c => vs.has(c.vc)); }
  const TIPO = { discoteca: 'disco', boliche: 'disco', resto: 'restaurante', restaurant: 'restaurante', bares: 'bar', tienda: 'tienda de bebidas', almacen: 'autoservicio', kiosco: 'autoservicio', supermercado: 'autoservicio' };
  if (tipo && String(tipo).trim()) {
    const q0 = nrm(tipo), q = TIPO[q0] || TIPO[q0.replace(/e?s$/, '')] || q0;
    l = l.filter(c => { const t = nrm(c.tipo); return t && (t === q || t === q.replace(/s$/, '') || t === q.replace(/es$/, '')); });
  }
  const ver = c => ({ codigo: c.codigo, nombre: c.nombre, tipo: c.tipo || 'sin rubro cargado', vendedor: c.vendedor || null, direccion: c.direccion, ...(c.activo ? {} : { activo: false }) });
  const pedidos = (Array.isArray(buscar) ? buscar : [buscar]).map(x => String(x == null ? '' : x).trim()).filter(Boolean).slice(0, 40);
  if (!pedidos.length) {
    const act = l.filter(c => c.activo), por = {};
    act.forEach(c => { const t = c.tipo || 'sin rubro cargado'; por[t] = (por[t] || 0) + 1; });
    return { clientes_activos: act.length, por_tipo: por, lista: act.slice(0, 120).map(c => c.nombre + ' (' + c.codigo + ', ' + (c.tipo || 'sin rubro') + ')'), ...(act.length > 120 ? { recortada: 'Se muestran 120 de ' + act.length + '.' } : {}) };
  }
  return {
    resultados: pedidos.map(q => {
      const cod = /^\d{3,5}$/.test(q) ? l.filter(c => c.codigo === codCli(q)) : [];
      if (cod.length) return { pedido: q, coincidencia: 'exacta', clientes: cod.map(ver) };
      const nq = flojo(q), pegado = nq.replace(/ /g, ''), ps = palabras(q);
      const orden = x => x.sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre));
      const ex = l.filter(c => flojo(c.nombre).replace(/ /g, '') === pegado);
      if (ex.length) return { pedido: q, coincidencia: 'exacta', clientes: orden(ex).slice(0, 8).map(ver) };
      const par = l.filter(c => { const n = ' ' + flojo(c.nombre); return ps.every(p => n.includes(' ' + p)) || (pegado.length >= 5 && n.replace(/ /g, '').includes(pegado)); });
      if (par.length) return { pedido: q, coincidencia: 'parecida: confirmá con la persona cual es si hay mas de uno', total: par.length, clientes: orden(par).slice(0, 8).map(ver) };
      const largas = ps.filter(p => p.length >= 4);
      const alg = l.filter(c => { const n = ' ' + flojo(c.nombre); return largas.some(p => n.includes(' ' + p)); });
      return { pedido: q, coincidencia: 'ninguna: no figura con ese nombre entre los clientes que ve', ...(alg.length ? { se_parecen: orden(alg).slice(0, 5).map(ver) } : {}) };
    }),
  };
}

// Quiénes compraron un producto o proveedor y quiénes no.
async function quienCompro(yo, { producto, proveedor, vendedor, tipo_cliente, desde, hasta }) {
  const A = await alcanceDe(yo); pideVentas(A);
  const per = periodo(desde, hasta, 90);
  const P = await elegirProductos(A, { producto, proveedor });
  if (!P.acotado) throw new Error('Falta decir que producto, marca o proveedor.');
  const vs = await elegirVendedor(A, vendedor);
  const cods = new Set(vs.map(v => v.codigo));
  // Si el filtro de artículo va en la consulta, se leen las ventas de todos: así un cliente de la
  // cartera que lo compró con otro vendedor no aparece como que no lo compró.
  const filas = await ventas({ ...per, P, codigos: enBase(P) ? null : cods });
  const clientes = await clientesDe(A);
  const porCod = new Map((await clientesManual()).map(c => [c.codigo, c]));
  const tq = tipo_cliente ? nrm(tipo_cliente) : '';
  const tipoOk = c => !tq || (c && nrm(c.tipo).startsWith(tq.replace(/(es|s)$/, '')));
  const nom = new Map(P.lista.map(x => [x.sku, x.nombre]));

  const compras = new Map(), otros = new Set();   // vendedor → cliente → datos; y quién lo compró con cualquiera
  for (const x of filas) {
    if (x.u > 0) otros.add(x.c);
    if (!cods.has(x.v)) continue;
    if (!compras.has(x.v)) compras.set(x.v, new Map());
    const m = compras.get(x.v);
    const d = m.get(x.c) || { u: 0, i: 0, ult: null, pos: false, art: new Map() };
    d.u += x.u; d.i += x.i;
    if (x.u > 0) { d.pos = true; if (!d.ult || x.f > d.ult) d.ult = x.f; }
    d.art.set(x.s, (d.art.get(x.s) || 0) + x.u);
    m.set(x.c, d);
  }
  const nVendidos = new Set(filas.filter(x => x.u > 0).map(x => x.s)).size;
  const detalle = vs.length <= 2;
  const grupos = vs.map(v => {
    const cart = clientes.filter(c => c.vc === v.codigo && c.activo && tipoOk(c));
    const m = [...(compras.get(v.codigo) || new Map())].filter(([c, d]) => d.pos && tipoOk(porCod.get(c)));
    const si = m.filter(([, d]) => d.u > 0).sort((a, b) => b[1].u - a[1].u);
    const dev = m.filter(([, d]) => d.u <= 0);
    const compro = new Set(m.map(([c]) => c));
    const conOtro = cart.filter(c => !compro.has(c.codigo) && otros.has(c.codigo));
    const no = cart.filter(c => !compro.has(c.codigo) && !otros.has(c.codigo));
    const uno = c => { const x = porCod.get(c); return x ? x.nombre : 'cliente ' + c; };
    const r = { vendedor: v.nombre, codigo: v.codigo, clientes_activos: cart.length, compraron: si.length, unidades: r0(si.reduce((a, [, d]) => a + d.u, 0)), no_compraron: no.length };
    if (!detalle) return r;
    const TOPE = 150;
    return Object.assign(r, {
      // Un renglón por cliente (texto corto): entran las dos listas completas de una cartera.
      lista_compraron: si.slice(0, TOPE).map(([c, d]) => uno(c) + ' (' + c + ', ' + ((porCod.get(c) || {}).tipo || 'sin rubro') + '): ' + r0(d.u) + ' u., ultima ' + d.ult
        + (A.montos ? ', ' + pesos(d.i) + ' sin IVA' : '')
        + (nVendidos > 1 ? ' [' + [...d.art].filter(([, u]) => u > 0).sort((a, b) => b[1] - a[1]).slice(0, si.length > 40 ? 3 : 6).map(([s, u]) => r0(u) + ' ' + (nom.get(s) || s)).join('; ') + ']' : '')),
      ...(dev.length ? { compraron_y_devolvieron: dev.map(([c]) => uno(c) + ' (' + c + ')') } : {}),
      ...(conOtro.length ? { lo_compraron_con_otro_vendedor: conOtro.slice(0, 40).map(c => c.nombre + ' (' + c.codigo + ')') } : {}),
      lista_no_compraron: no.slice(0, TOPE).map(c => c.nombre + ' (' + c.codigo + ', ' + (c.tipo || 'sin rubro') + ')'),
      ...(si.length > TOPE || no.length > TOPE ? { recortada: 'Las listas muestran hasta ' + TOPE + ' clientes; los totales estan completos.' } : {}),
    });
  });
  const out = { que: P.nombre, periodo: per, articulos: P.lista.length <= 12 ? [...new Set(P.lista.map(x => x.nombre))] : P.lista.length + ' articulos', por_vendedor: grupos };
  if (!detalle) {
    out.nota = 'Para ver los nombres de los clientes, consultá de a un vendedor.';
    const tot = new Map();
    for (const m of compras.values()) for (const [c, d] of m) if (d.pos && tipoOk(porCod.get(c))) tot.set(c, (tot.get(c) || 0) + d.u);
    out.los_que_mas_compraron = [...tot].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([c, u]) => (porCod.get(c) ? porCod.get(c).nombre : 'cliente ' + c) + ' (' + c + '): ' + r0(u) + ' u.');
  }
  return out;
}

// Factor con IVA e impuesto interno de cada artículo, de lo facturado en los últimos meses.
async function factores(skus) {
  const f = new Map(), desde = sumaDias(E.hoyAR(), -120);
  const trozos = []; for (let i = 0; i < skus.length; i += 60) trozos.push(skus.slice(i, i + 60));
  const partes = await deA(trozos, 2, t => todo('ventas_articulos?select=sku,fecha,importe,importe_iva,imp_interno&sku=in.(' + t.join(',') + ')&fecha=gte.' + desde + '&order=sku.asc,fecha.asc'));
  const s = new Map();
  for (const x of partes.flat()) { const a = s.get(x.sku) || [0, 0]; a[0] += num(x.importe); a[1] += num(x.importe_iva) + num(x.imp_interno); s.set(x.sku, a); }
  for (const [k, [n, t]] of s) if (n > 0 && t > n) f.set(k, t / n);
  return f;
}

// Los productos que más o menos vende (con precio promedio de venta y stock).
async function rankingProductos(yo, { orden, producto, proveedor, precio_desde, precio_hasta, vendedor, desde, hasta, solo_con_stock }) {
  const A = await alcanceDe(yo); pideVentas(A);
  const per = periodo(desde, hasta, 90);
  const P = await elegirProductos(A, { producto, proveedor });
  const vs = await elegirVendedor(A, vendedor);
  const uno = vs.length === 1;
  if (!uno && !enBase(P)) throw new Error('Son muchos vendedores juntos: elegí un vendedor, o un producto o proveedor. Vendedores: ' + vs.map(v => v.nombre).join(', ') + '.');
  // Referencia: lo que vendió en el último año (con varios vendedores, seis meses). Así también
  // aparece lo que se vendía y en el período no salió.
  const ref = sumaDias(per.hasta, uno ? -365 : -180);
  const d0 = [ref, per.desde].sort()[0] < VENTAS_DESDE ? VENTAS_DESDE : [ref, per.desde].sort()[0];
  const cods = new Set(vs.map(v => v.codigo));
  const filas = await ventas({ desde: d0, hasta: per.hasta, P, codigos: cods });
  const info = new Map((await productos()).map(x => [x.sku, x]));
  const m = new Map();
  for (const x of filas) {
    if (!['01', '02', '03', '04', '05', '07', '08'].includes(x.s.slice(0, 2))) continue;   // sin promos, POP ni conceptos administrativos
    const p = info.get(x.s); if (p && /^(promo|kit|combo|vap)\b/.test(nrm(p.nombre)) || p && MATERIAL.test(nrm(p.nombre))) continue;
    const a = m.get(x.s) || { u: 0, uRef: 0, cli: new Set(), ult: null, i: 0, n: 0, iP: 0, nP: 0 };
    a.uRef += x.u;
    if (x.u > 0) { if (!a.ult || x.f > a.ult) a.ult = x.f; if (x.i > 0) { a.i += x.i; a.n += x.u; } }
    if (x.f >= per.desde) { a.u += x.u; if (x.u > 0) { a.cli.add(x.c); if (x.i > 0) { a.iP += x.i; a.nP += x.u; } } }
    m.set(x.s, a);
  }
  let l = [...m].map(([sku, a]) => ({ sku, a, p: info.get(sku), neto: a.nP ? a.iP / a.nP : a.n ? a.i / a.n : null })).filter(x => x.p && (x.a.uRef > 0 || x.a.u > 0));
  if (solo_con_stock) l = l.filter(x => num(x.p.stock) > 0);
  const min = num(precio_desde), max = num(precio_hasta) || Infinity, porPrecio = (min > 0 || max < Infinity);
  if (porPrecio && !A.montos) throw new Error('Los precios no estan dentro de lo que ve su puesto; se puede ver el ranking en unidades.');
  if (porPrecio) l = l.filter(x => x.neto && x.neto * 1.2 <= max && x.neto * 1.8 >= min);   // primer corte; el precio final se calcula abajo
  const menos = String(orden || '').toLowerCase() === 'menos';
  l.sort((x, y) => (menos ? x.a.u - y.a.u || x.a.uRef - y.a.uRef : y.a.u - x.a.u || y.a.uRef - x.a.uRef));
  if (!porPrecio) l = l.slice(0, 40);
  if (A.montos && l.length) {
    const F = await factores(l.slice(0, 240).map(x => x.sku));
    l.forEach(x => { x.final = x.neto ? x.neto * (F.get(x.sku) || 1.21) : null; });
    if (porPrecio) l = l.filter(x => x.final && x.final >= min && x.final <= max);
  }
  return {
    orden: menos ? 'del menos vendido al mas vendido' : 'del mas vendido al menos vendido', que: P.nombre, periodo: per, comparado_desde: d0,
    vendedores: vs.map(v => v.nombre), total: l.length,
    productos: l.slice(0, 40).map(x => Object.assign({ producto: x.p.nombre, unidades_periodo: r0(x.a.u), unidades_desde_referencia: r0(x.a.uRef), clientes: x.a.cli.size, ultima_venta: x.a.ult, stock: x.p.stock },
      A.montos ? { precio_final_promedio: x.final ? r0(x.final) : null, precio_sin_iva: x.neto ? r0(x.neto) : null } : {})),
    nota: 'Entran solo productos que vendio al menos una vez desde ' + d0 + '.' + (A.montos ? ' El precio es el promedio al que lo vendio (final = con IVA e impuestos internos), no la lista de precios.' : ''),
  };
}

// Qué compra un cliente.
async function comprasCliente(yo, { codigo, producto, proveedor, desde, hasta }) {
  const A = await alcanceDe(yo); pideVentas(A);
  const cod = codCli(codigo);
  if (!/^\d{5}$/.test(cod)) throw new Error('Hace falta el codigo del cliente (lo da la herramienta clientes).');
  const c = (await clientesDe(A)).find(x => x.codigo === cod);
  if (!c) throw new Error('Ese cliente no esta entre los que ve esta persona.');
  const per = periodo(desde, hasta, 365);
  const P = await elegirProductos(A, { producto, proveedor });
  const info = new Map((await productos()).map(x => [x.sku, x]));
  const m = new Map(), dias = new Set(); let ult = null;
  for (const x of await ventas({ ...per, P, cliente: cod })) {
    if (!info.get(x.s) || ['06', '09', '11', '14'].includes(x.s.slice(0, 2))) continue;
    const a = m.get(x.s) || { u: 0, i: 0, ult: null, veces: new Set() };
    a.u += x.u; a.i += x.i;
    if (x.u > 0) { a.veces.add(x.f); dias.add(x.f); if (!a.ult || x.f > a.ult) a.ult = x.f; if (!ult || x.f > ult) ult = x.f; }
    m.set(x.s, a);
  }
  const l = [...m].filter(([, a]) => a.u > 0).sort((a, b) => b[1].u - a[1].u);
  return {
    cliente: c.nombre, codigo: cod, tipo: c.tipo, vendedor: c.vendedor, que: P.nombre, periodo: per,
    ultima_compra: ult, dias_con_compra: dias.size, productos_distintos: l.length,
    productos: l.slice(0, 60).map(([s, a]) => Object.assign({ producto: info.get(s).nombre, unidades: r0(a.u), veces: a.veces.size, ultima: a.ult, stock: info.get(s).stock }, A.montos ? { importe_sin_iva: r0(a.i) } : {})),
    ...(l.length > 60 ? { recortada: 'Se muestran los 60 que mas compra de ' + l.length + '.' } : {}),
    ...(l.length ? {} : { aviso: 'No tiene compras de eso en el periodo.' }),
  };
}

// Stock de un producto.
async function stockProducto(yo, { producto, proveedor }) {
  const A = await alcanceDe(yo);
  if (A.ve === 'nada') throw new Error('El stock no esta dentro de lo que ve su puesto.');
  const P = await elegirProductos(A, { producto, proveedor });
  if (!P.acotado) throw new Error('Falta decir que producto.');
  const l = P.lista.slice().sort((a, b) => num(b.stock) - num(a.stock));
  const con = l.filter(x => num(x.stock) > 0);
  const act = l.map(x => x.act).filter(Boolean).sort().pop() || null;
  return { que: P.nombre, actualizado: act, articulos: l.length, con_stock: con.length, lista: (con.length ? con : l).slice(0, 60).map(x => ({ producto: x.nombre, stock: x.stock })) };
}

// Una línea para que Sara sepa con quién habla y qué puede consultarle.
async function describir(yo) {
  const A = await alcanceDe(yo);
  const nombres = async () => (await vendedoresDe(A)).map(v => v.nombre + ' (' + v.codigo + ')').join(', ');
  if (A.ve === 'equipo') return 'Es supervisor: puede consultar los clientes, las ventas y los productos de su equipo: ' + (await nombres()) + '.';
  if (A.ve === 'vendedor') return 'Vende con el codigo ' + [...A.codigos][0] + ': puede consultar su cartera y sus ventas.';
  if (A.ve === 'marca') return 'Es KAF de ' + A.marca + ': puede consultar todos los clientes de su region (rubro, vendedor, direccion) y las ventas de su marca en unidades. No ve montos ni deuda.';
  if (A.ve === 'todo') return 'Puede consultar los clientes y las ventas de todos los vendedores' + (A.region === 'san_luis' ? ' de San Luis' : '') + (A.montos ? '.' : ', en unidades (sin montos).');
  if (A.ve === 'fichas') return 'Puede consultar la ficha de los clientes (rubro, vendedor, direccion) y el stock. Las ventas por cliente no.';
  if (A.ve === 'stock') return 'Puede consultar el stock de los productos.';
  return '';
}

module.exports = { alcanceDe, describir, buscarClientes, quienCompro, rankingProductos, comprasCliente, stockProducto };
