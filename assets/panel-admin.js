/* ===========================================================
   GrandBar — panel de Diseño y Desarrollo (Josefina y Nahuel)
   -----------------------------------------------------------
   UN SOLO panel para los dos. Las páginas panel-diseno.html y
   panel-desarrollo.html solo cambian el nombre y el mail de la
   barra: el contenido, las secciones y las herramientas salen
   de acá, así no se pueden desincronizar.

   Uso:  <div id="panel"></div>
         montarPanel({ area:'Diseño', persona:'Josefina', mail:'…' })
   =========================================================== */

// Accesos directos a las herramientas que antes estaban repartidas entre el panel de
// Marketing y el panel clásico. Los dos ven exactamente las mismas.
const PANEL_HERRAMIENTAS = [
  { i:'📦', n:'Materiales',        r:'manual-vendedores/admin-materiales.html' },
  { i:'➕', n:'Nuevo material',     r:'manual-vendedores/admin-material-nuevo.html' },
  { i:'🍾', n:'Catálogo',          r:'manual-vendedores/admin-catalogo.html' },
  { i:'📣', n:'Campañas y planes', r:'manual-vendedores/admin-campanias.html' },
  { i:'🧱', n:'Secciones del manual', r:'manual-vendedores/admin-secciones.html' },
  { i:'🤝', n:'Compromisos',       r:'manual-vendedores/admin.html?tab=compromisos' },
  { i:'📍', n:'Visitas',           r:'manual-vendedores/admin.html?tab=visitas' },
  { i:'⬆️', n:'Importar clientes', r:'manual-vendedores/admin-importar.html' },
  { i:'🧮', n:'Stock del depósito', r:'deposito-admin.html' },
];

const PANEL_VISTAS = [
  { k:'mapa',         i:'🗺️', n:'Mapa de pantallas' },
  { k:'pedidos',      i:'🎨', n:'Pedidos de diseño' },
  { k:'materiales',   i:'📦', n:'Pedidos de materiales' },
  { k:'placas',       i:'📷', n:'Placas de evidencia' },
  { k:'portadas',     i:'📕', n:'Portadas del catálogo' },
  { k:'piezas',       i:'🖼️', n:'Biblioteca de piezas' },
  { k:'usuarios',     i:'👤', n:'Usuarios y roles' },
  { k:'herramientas', i:'🧩', n:'Herramientas del Hub' },
  { k:'estado',       i:'📡', n:'Estado del sistema' },
];

function montarPanel(cfg) {
  // Solo para quienes mantienen el sistema. El rol 'admin' es el de Fernando
  // (Dirección): antes podía entrar acá desde el Hub. Hub lo manda a su panel.
  if (window.GBAuth && GBAuth.getSession) {
    GBAuth.getSession().then(function (s) {
      var rol = String((s && s.role) || '').toLowerCase();
      if (s && !s.demo && ['diseno', 'desarrollo', 'marketing'].indexOf(rol) < 0) location.replace('hub.html');
    });
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  window._pdPersona = cfg.persona;   // quién subió la placa de un pedido de proveedor
  // Los dos paneles son el mismo: uno es el de Josefina y el otro el de Nahuel.
  const otro = /josefina/i.test(cfg.persona)
    ? { n:'Panel de Nahuel',   r:'panel-desarrollo.html', i:'🧑‍💻' }
    : { n:'Panel de Josefina', r:'panel-diseno.html',     i:'🎨' };

  document.getElementById('panel').innerHTML = `
  <div class="app">
    <aside class="sidebar">
      <div class="sb-logo"><img src="/assets/logo-grandbar-claro.png" alt="GrandBar Distribuciones"></div>
      <div class="sb-rol">Diseño y Desarrollo</div>
      <div class="sb-sub" style="color:#dfe7ec;font-size:13px;letter-spacing:0;text-transform:none;padding-top:2px">${esc(cfg.persona)}</div>
      <div class="sb-sub" style="padding-bottom:2px">${esc(cfg.mail)}</div>
      <nav class="sb-nav">
        ${PANEL_VISTAS.map((v, k) => `<button class="sb-item${k === 0 ? ' on' : ''}" data-v="${v.k}"><span class="i">${v.i}</span> ${v.n}</button>`).join('')}
      </nav>
      <div class="sb-rol">Herramientas</div>
      <nav class="sb-nav">
        ${PANEL_HERRAMIENTAS.map(h => `<a class="sb-item" href="${esc(h.r)}"><span class="i">${h.i}</span> ${esc(h.n)}</a>`).join('')}
      </nav>
      <div class="sb-spacer"></div>
      <a class="sb-item" href="auditoria-tareas.html"><span class="i">✅</span> Tareas de la auditoría</a>
      <a class="sb-item" href="mi-agenda.html"><span class="i">📅</span> Mi agenda</a>
      <a class="sb-item" href="crm-calendario.html"><span class="i">🗓️</span> Calendario CRM</a>
      <a class="sb-item" href="presupuestos.html"><span class="i">🧾</span> Presupuestos</a>
      <a class="sb-item" href="supervisor-incentivos.html"><span class="i">🎯</span> Incentivos</a>
      ${/josefina/i.test(cfg.persona) ? '' : '<a class="sb-item" href="tareas-nahuel.html"><span class="i">📋</span> Tareas de Josefina</a>'}
      <a class="sb-item" href="${otro.r}"><span class="i">${otro.i}</span> ${otro.n}</a>
      <a class="sb-item" href="hub.html"><span class="i">←</span> Volver al Hub</a>
      <div class="sb-pie">Los paneles de Diseño y Desarrollo tienen exactamente lo mismo: cambia el nombre, nada más.</div>
    </aside>

    <main class="main">
      <div class="head">
        <div>
          <h1>Panel de Diseño y Desarrollo</h1>
          <div class="head-sub">Todo el sistema desde un solo lugar: cualquier pantalla de cualquier perfil, sin cambiar de cuenta ni buscar la dirección.</div>
        </div>
      </div>

      <div class="vista on" id="v-mapa">
        <div class="buscador">
          <span class="lupa">🔎</span>
          <input id="q" type="text" placeholder="Buscar pantalla, área o persona… (ej: supervisor, catálogo, Luciana)">
        </div>
        <div id="mapa"></div>
      </div>

      <div class="vista" id="v-pedidos">
        <div class="pd-tabs" id="pd-tabs"></div>
        <div id="pd-lista"><div class="pv-vacio">Cargando pedidos…</div></div>
      </div>

      <div class="vista" id="v-materiales">
        <div class="aviso"><span>📦</span><div>Los materiales que piden los vendedores desde la visita (Catálogo de Materiales del
          manual). Antes llegaban por WhatsApp a Josefina; ahora quedan acá. Al proveedor del material, si tiene usuario en el
          portal, también le llega el pedido.</div></div>
        <div class="pd-tabs" id="pmat-tabs"></div>
        <div id="pmat-lista"><div class="pv-vacio">Cargando pedidos…</div></div>
      </div>

      <div class="vista" id="v-placas">
        <div class="aviso"><span>📷</span><div>Las acciones del catálogo que Luciana marca <b>Requiere evidencia</b> necesitan una placa
          para que el cliente la suba a sus redes. La subís acá y aparece sola: en el catálogo (catalogoon, catalogooff y mayorista)
          con el botón <b>Descargar placa</b>, y en el manual de vendedores, en la tarjeta de la oferta, donde el vendedor la puede
          bajar o mandar con el logo del cliente. <b>No hay que volver a subir nada a Netlify.</b></div></div>
        <div class="pd-tabs" id="pe-fuente">
          <button class="pd-tab on" data-f="catalogo" onclick="peFuente('catalogo')">Catálogo</button>
          <button class="pd-tab" data-f="manual" onclick="peFuente('manual')">Acciones del manual <span class="pv-n" id="pe-n-manual">…</span></button>
        </div>
        <div class="aviso" id="pe-aviso-manual" style="display:none"><span>📷</span><div>Las acciones del manual (campañas, planes,
          vinos sobre la mesa, punteras, volumen y degustaciones) que Luciana o Trade marcan <b>Requiere evidencia</b>. En la visita,
          el vendedor descarga esta placa con el logo del cliente y se la manda; en la visita siguiente carga las fotos.</div></div>
        <div class="buscador"><span class="lupa">🔎</span><input id="pe-q" type="text" placeholder="Buscar acción o proveedor… (ej: Killka, Salentein)"></div>
        <div class="pd-tabs" id="pe-tabs"></div>
        <div class="po-estado ok" id="pe-ok" style="display:none;margin-top:14px"></div>
        <div id="pe-lista"><div class="pv-vacio">Cargando acciones del catálogo…</div></div>
      </div>

      <div class="vista" id="v-portadas">
        <div id="portadas"><div class="pv-vacio">Cargando portadas…</div></div>
      </div>

      <div class="vista" id="v-piezas">
        <div class="en-obra">
          <h3>Biblioteca de piezas</h3>
          <p>Las piezas terminadas ordenadas para que vendedores y Luciana las bajen solos, sin pedirlas cada vez.</p>
          <ul>
            <li>Placas y flyers por proveedor y por campaña.</li>
            <li>Plantillas editables y logos de cada bodega.</li>
            <li>Lo que suban acá aparece en las herramientas del vendedor.</li>
          </ul>
        </div>
        <div class="aviso"><span>📦</span><div>Ya existe el depósito de archivos que usa Materiales (el bucket <code>Activaciones</code>), así que las piezas pueden guardarse ahí mismo. Falta definir cómo ordenarlas: por proveedor, por campaña o por tipo de pieza.</div></div>
      </div>

      <div class="vista" id="v-usuarios">
        <div id="usuarios"><div class="pv-vacio">Cargando usuarios…</div></div>
      </div>

      <div class="vista" id="v-herramientas">
        <div id="tools"></div>
        <div class="aviso"><span>📝</span><div>Esta lista sale de <code>assets/apps.js</code>, que hoy es un archivo de código. Para poder prender, apagar y mover tarjetas desde acá hay que pasarla a una tabla. <b>Por ahora es solo lectura</b>: sirve para ver qué ve cada rol.</div></div>
      </div>

      <div class="vista" id="v-estado">
        <div id="es-cab" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px"></div>
        <div id="es-lista"><div class="pv-vacio">Revisando el sistema…</div></div>
        <div class="aviso" style="margin-top:18px"><span>📡</span><div>Lo mismo lo revisa n8n cada 15 minutos y avisa por WhatsApp cuando algo se rompe y cuando se arregla. Las tareas automáticas anotan cada corrida; si una deja de correr o falla, aparece acá en rojo.</div></div>
      </div>
    </main>
  </div>`;

  // Navegación entre vistas
  document.querySelectorAll('.sb-item[data-v]').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.sb-item[data-v]').forEach(x => x.classList.remove('on'));
      document.querySelectorAll('.vista').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      document.getElementById('v-' + b.dataset.v).classList.add('on');
      if (b.dataset.v === 'estado') esCargar();
    });
  });

  renderPantallas('mapa', '');
  pdCargar();
  document.getElementById('q').addEventListener('input', e => renderPantallas('mapa', e.target.value));

  hhCargar();
  poCargar();
  peCargar();
  pmCargar();
  pmatCargar();
  // Abrir una vista desde el link (ej. la campanita: panel-desarrollo.html#materiales)
  const _vh = (location.hash || '').slice(1);
  if (_vh) document.querySelector('.sb-item[data-v="' + _vh + '"]')?.click();
  document.getElementById('pe-q').addEventListener('input', e => { _peQ = e.target.value; peRender(); });
  usCargar();
}

/* ── Bandeja de pedidos de diseño ───────────────────────────────────────────
   Los pedidos los deja el manual cuando el vendedor toca "Pedir diseño".
   Viven en el proyecto del manual, en la tabla pedidos_diseno.            */
const PD_ESTADOS = [
  { k:'nuevo',     n:'Nuevos',    color:'#c0392b' },
  { k:'en_curso',  n:'En curso',  color:'#a9852a' },
  { k:'listo',     n:'Listos',    color:'#2f6f5e' },
  { k:'cancelado', n:'Cancelados',color:'#7a8891' },
];
const PD_TIPOS = { placa:'Placa', flyer:'Flyer', evento:'Diseño de evento', otro:'Otro' };

let PD = [], _pdFiltro = 'nuevo', _pdSb = null;

function pdSb() {
  if (!_pdSb) _pdSb = supabase.createClient(
    'https://fzaxwuuodseyyinveknn.supabase.co',
    'sb_publishable_gvclIOm9A3vCXEDT38O0Ng_HuOGH-Rk');
  return _pdSb;
}
const pdEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
// wa.me pide el número con país: los WhatsApp de clientes están como 2614663444 (13/10/2026).
const pdWaAR = n => { let d = String(n || '').replace(/\D/g, '').replace(/^00/, ''); if (/^549\d{10}$/.test(d)) return d;
  if (/^54\d{10}$/.test(d)) return '549' + d.slice(2); d = d.replace(/^0/, ''); return d.length === 10 ? '549' + d : d; };
const pdFecha = d => { if (!d) return '—'; const x = new Date(d);
  return String(x.getDate()).padStart(2,'0') + '/' + String(x.getMonth()+1).padStart(2,'0') + '/' + x.getFullYear(); };
// "hace 3 días" dice más que una fecha cuando lo que importa es cuánto lleva esperando.
function pdHace(d) {
  if (!d) return '';
  const dias = Math.floor((Date.now() - new Date(d)) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  return 'hace ' + dias + ' días';
}

async function pdCargar() {
  const cont = document.getElementById('pd-lista');
  if (!cont) return;
  try {
    const { data, error } = await pdSb().from('pedidos_diseno').select('*').order('created_at', { ascending:false });
    if (error) throw error;
    PD = data || [];
  } catch (e) {
    const falta = /does not exist|schema cache/i.test(e.message || '');
    document.getElementById('pd-tabs').innerHTML = '';
    cont.innerHTML = falta
      ? `<div class="aviso"><span>🗄️</span><div>Todavía no está creada la tabla <code>pedidos_diseno</code>.
           Corré <code>manual-vendedores/pedidos-diseno-setup.sql</code> en Supabase → proyecto del manual
           (<code>fzaxwuuodseyyinveknn</code>) → SQL Editor, y recargá esta pantalla.</div></div>`
      : `<div class="aviso"><span>⚠️</span><div>No pude leer los pedidos: ${pdEsc(e.message || e)}</div></div>`;
    return;
  }
  pdRender();
}

function pdRender() {
  const cuenta = k => PD.filter(p => (p.estado || 'nuevo') === k).length;
  document.getElementById('pd-tabs').innerHTML =
    PD_ESTADOS.map(e => `<button class="pd-tab ${_pdFiltro === e.k ? 'on' : ''}" onclick="pdFiltrar('${e.k}')">
      <span class="pd-dot" style="background:${e.color}"></span>${e.n} <span class="pv-n">${cuenta(e.k)}</span></button>`).join('') +
    `<button class="pd-tab ${_pdFiltro === 'todos' ? 'on' : ''}" onclick="pdFiltrar('todos')">Todos <span class="pv-n">${PD.length}</span></button>`;

  const lista = _pdFiltro === 'todos' ? PD : PD.filter(p => (p.estado || 'nuevo') === _pdFiltro);
  const cont = document.getElementById('pd-lista');
  if (!lista.length) {
    cont.innerHTML = `<div class="pv-vacio">${_pdFiltro === 'nuevo'
      ? 'No hay pedidos nuevos. Cuando un vendedor pida diseño desde el manual, o Luciana pida la placa de una acción de proveedor, aparece acá.'
      : 'No hay pedidos en este estado.'}</div>`;
    return;
  }

  cont.innerHTML = lista.map(p => {
    const est = PD_ESTADOS.find(e => e.k === (p.estado || 'nuevo')) || PD_ESTADOS[0];
    if (p.propuesta_id) return pdCardProveedor(p, est);
    const wa = p.cliente_whatsapp
      ? `<a class="pd-b" href="https://wa.me/${pdEsc(pdWaAR(p.cliente_whatsapp))}" target="_blank" rel="noopener">💬 WhatsApp del cliente</a>` : '';
    const pieza = p.pieza_url
      ? `<a class="pd-b" href="${pdEsc(p.pieza_url)}" target="_blank" rel="noopener">🖼️ Ver pieza</a>` : '';
    return `<article class="pd-card">
      <div class="pd-top">
        <span class="pd-est" style="background:${est.color}1a;color:${est.color}">${est.n.replace(/s$/,'')}</span>
        <span class="pd-tipo">${pdEsc(PD_TIPOS[p.tipo] || p.tipo || 'Otro')}</span>
        <span class="pd-cuando">${pdEsc(pdHace(p.created_at))} · ${pdEsc(pdFecha(p.created_at))}</span>
      </div>
      <div class="pd-cliente">${pdEsc(p.cliente_nombre || 'Sin cliente')}</div>
      <div class="pd-quien">Lo pidió ${pdEsc(p.vendedor_nombre || '—')}${p.vendedor_codigo ? ' · ' + pdEsc(p.vendedor_codigo) : ''}${p.fecha_necesita ? ' · lo necesita para el ' + pdEsc(pdFecha(p.fecha_necesita)) : ''}</div>
      ${p.detalle ? `<div class="pd-detalle">${pdEsc(p.detalle)}</div>` : ''}
      ${p.nota ? `<div class="pd-detalle" style="color:var(--muted)">${pdEsc(p.nota)}</div>` : ''}
      ${p.respuesta ? `<div class="pd-detalle" style="color:var(--green)">↳ ${pdEsc(p.respuesta)}</div>` : ''}
      <div class="pd-acts">
        ${p.estado !== 'en_curso' && p.estado !== 'listo' ? `<button class="pd-b" onclick="pdEstado('${p.id}','en_curso')">▶️ Tomarlo</button>` : ''}
        ${p.estado !== 'listo' ? `<button class="pd-b ok" onclick="pdEstado('${p.id}','listo')">✅ Marcar listo</button>` : ''}
        ${p.estado === 'listo' ? `<button class="pd-b" onclick="pdEstado('${p.id}','en_curso')">↩️ Reabrir</button>` : ''}
        <button class="pd-b" onclick="pdAdjuntar('${p.id}')">🔗 Adjuntar pieza</button>
        <button class="pd-b" onclick="pdResponder('${p.id}')">💬 Responder</button>
        ${wa}${pieza}
        ${p.estado !== 'cancelado' ? `<button class="pd-b danger" onclick="pdEstado('${p.id}','cancelado')">✕ Cancelar</button>` : ''}
      </div>
    </article>`;
  }).join('');
}

function pdFiltrar(k) { _pdFiltro = k; pdRender(); }

/* ── Placas de acciones de proveedores (09/10/2026) ─────────────────────────
   El proveedor marcó "Pide evidencia" y Luciana tocó "Requiere placa": el pedido
   llega acá con la acción. Al subir la placa, la acción entra al manual en la
   sección que eligió el proveedor (_propuesta-al-manual.js, igual que cuando la
   aprueba Luciana) y el vendedor la ve con el botón para ponerle el logo del cliente. */
function pdCardProveedor(p, est) {
  return `<article class="pd-card">
    <div class="pd-top">
      <span class="pd-est" style="background:${est.color}1a;color:${est.color}">${est.n.replace(/s$/,'')}</span>
      <span class="pd-tipo">Placa · acción de proveedor</span>
      <span class="pd-cuando">${pdEsc(pdHace(p.created_at))} · ${pdEsc(pdFecha(p.created_at))}</span>
    </div>
    <div class="pd-cliente">${pdEsc(p.proveedor || 'Proveedor')}</div>
    <div class="pd-quien">${p.pieza_url
      ? 'Placa subida' + (p.atendido_por ? ' por ' + pdEsc(p.atendido_por) : '') + (p.entregado_en ? ' el ' + pdEsc(pdFecha(p.entregado_en)) : '') + ': la acción ya está en el manual.'
      : 'Lo mandó Luciana: la acción pide evidencia. Entra al manual cuando subas la placa.'}</div>
    ${p.detalle ? `<div class="pd-detalle" style="white-space:pre-line">${pdEsc(p.detalle)}</div>` : ''}
    ${p.nota ? `<div class="pd-detalle" style="color:var(--muted)">Dónde sale: ${pdEsc(p.nota)}</div>` : ''}
    ${p.pieza_url ? `<a href="${pdEsc(p.pieza_url)}" target="_blank" rel="noopener"><img src="${pdEsc(p.pieza_url)}" alt="Placa" style="display:block;max-width:150px;max-height:220px;border-radius:8px;margin-top:10px;border:1px solid rgba(0,0,0,.1)"></a>` : ''}
    <div class="pd-acts">
      ${!p.pieza_url && p.estado !== 'en_curso' && p.estado !== 'cancelado' ? `<button class="pd-b" onclick="pdEstado('${p.id}','en_curso')">▶️ Tomarlo</button>` : ''}
      ${p.estado !== 'cancelado' ? `<label class="pd-b ok" id="pdsub-${p.id}" style="cursor:pointer">⬆️ ${p.pieza_url ? 'Cambiar placa' : 'Subir placa'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="pdSubirPlaca('${p.id}', this)"></label>` : ''}
      ${!p.pieza_url && p.estado !== 'cancelado' ? `<button class="pd-b danger" onclick="pdCancelarPlaca('${p.id}')">✕ Cancelar</button>` : ''}
      ${p.estado === 'cancelado' ? `<button class="pd-b" onclick="pdEstado('${p.id}','nuevo')">↩️ Reabrir</button>` : ''}
    </div>
  </article>`;
}

async function pdSubirPlaca(id, input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(f.type)) { alert('La placa tiene que ser una imagen (JPG o PNG).'); return; }
  if (f.size > 10 * 1024 * 1024) { alert('La imagen pesa más de 10 MB: achicala y probá de nuevo.'); return; }
  const ped = PD.find(x => x.id === id);
  const PAM = window.PropuestaAlManual;
  if (!ped) return;
  if (!PAM) { alert('No se pudo cargar el armado del manual. Recargá la pantalla y probá de nuevo.'); return; }
  const btn = document.getElementById('pdsub-' + id);
  const txt = btn ? btn.firstChild.textContent : '';
  if (btn) btn.firstChild.textContent = 'Subiendo… ';
  const sb = pdSb();
  try {
    const { data: p, error: e1 } = await sb.from('propuestas_acciones').select('*').eq('id', ped.propuesta_id).maybeSingle();
    if (e1) throw e1;
    if (!p) throw new Error('No encontré la acción del proveedor (¿la borraron?).');
    // Antes de subir nada: ¿se puede ubicar en el manual?
    let u = null;
    if (!(p.accion_id && p.accion_tabla)) {
      u = await PAM.ubicar(sb, p);
      const prob = PAM.problema(p, u);
      if (prob) throw new Error(prob + ' (avisale a Luciana).');
    }
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
    const path = 'placas-evidencia/' + p.id + '-' + Date.now() + '.' + ext;
    const up = await sb.storage.from('Activaciones').upload(path, f, { upsert: false, contentType: f.type });
    if (up.error) throw up.error;
    const url = sb.storage.from('Activaciones').getPublicUrl(path).data.publicUrl;
    if (u) await PAM.publicar(sb, p, u, { placa_url: url });
    else await PAM.cambiarPlaca(sb, p, url);
    const ok = await pdGuardar(id, { estado: 'listo', pieza_url: url, entregado_en: new Date().toISOString(), atendido_por: window._pdPersona || null });
    if (ok) alert(u
      ? 'Listo: la acción ya está en el manual con la placa (' + [p.seccion, p.subseccion].filter(Boolean).join(' › ') + ').'
      : 'Listo: la acción del manual ya tiene la placa nueva.');
  } catch (e) {
    const m = (e && e.message) || String(e);
    alert('No se pudo: ' + (/the '(propuesta_id|placa_url|requiere_evidencia|accion_tabla|accion_id|placa_subida_at)' column/.test(m)
      ? 'falta correr evidencia-placas-setup.sql en Supabase (proyecto del manual).' : m));
  } finally {
    if (btn && btn.isConnected) btn.firstChild.textContent = txt;
  }
}
function pdCancelarPlaca(id) {
  if (!confirm('¿Cancelar este pedido? La acción del proveedor no va a entrar al manual (quedó aprobada, esperando la placa).')) return;
  pdEstado(id, 'cancelado');
}

// Mismo cuidado que en las herramientas: si no vuelve la fila, no se guardó.
async function pdGuardar(id, campos) {
  const { data, error } = await pdSb().from('pedidos_diseno').update(campos).eq('id', id).select();
  if (error) { alert('No pude guardar: ' + error.message); return false; }
  if (!data || !data.length) { alert('No se guardó el cambio. Recargá la pantalla y probá de nuevo.'); pdCargar(); return false; }
  const p = PD.find(x => x.id === id);
  if (p) Object.assign(p, campos);
  pdRender();
  return true;
}
function pdEstado(id, estado) {
  const campos = { estado };
  if (estado === 'listo') campos.entregado_en = new Date().toISOString();
  pdGuardar(id, campos);
}
function pdAdjuntar(id) {
  const p = PD.find(x => x.id === id) || {};
  const url = prompt('Link de la pieza terminada (Drive, Canva, etc.):', p.pieza_url || '');
  if (url === null) return;
  pdGuardar(id, { pieza_url: url.trim() || null });
}
function pdResponder(id) {
  const p = PD.find(x => x.id === id) || {};
  const txt = prompt('Respuesta para el vendedor:', p.respuesta || '');
  if (txt === null) return;
  pdGuardar(id, { respuesta: txt.trim() || null });
}

/* ── Estado del sistema (10/10/2026) ─────────────────────────────────────────
   Lo arma la función estado-sistema: tareas automáticas (sistema_corridas),
   sitios, bases, planillas de Drive y ventas al día. n8n consulta lo mismo
   cada 15 minutos y avisa por WhatsApp.                                       */
const ES_COLOR = { ok: '#2f6f5e', falla: '#c0392b', sin_datos: '#9aa5ab' };
const ES_TXT = { ok: 'Anda bien', falla: 'Falla', sin_datos: 'Sin datos' };
let _esCargando = false;
async function esCargar() {
  const lista = document.getElementById('es-lista'), cab = document.getElementById('es-cab');
  if (!lista || _esCargando) return;
  _esCargando = true;
  cab.innerHTML = '<span style="color:var(--muted);font-size:13px">Revisando…</span>';
  try {
    const cli = window.GBAuth && GBAuth.client;
    const ses = cli ? (await cli.auth.getSession()).data.session : null;
    const r = await fetch('/.netlify/functions/estado-sistema', { headers: { Authorization: 'Bearer ' + (ses ? ses.access_token : '') } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('error ' + r.status));
    const hora = new Date(d.revisado_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    const nF = (d.fallas || []).length;
    cab.innerHTML = `<span style="font-weight:800;font-size:15px;color:${nF ? ES_COLOR.falla : ES_COLOR.ok}">${nF ? '● ' + nF + (nF === 1 ? ' cosa fallando' : ' cosas fallando') : '● Todo anda bien'}</span>
      <span style="color:var(--muted);font-size:13px">Revisado a las ${pdEsc(hora)}</span>
      <button class="pd-b" style="margin-left:auto" onclick="esCargar()">↻ Revisar ahora</button>`;
    const grupos = [];
    (d.checks || []).forEach(c => { let g = grupos.find(x => x.n === c.grupo); if (!g) grupos.push(g = { n: c.grupo, items: [] }); g.items.push(c); });
    // Lo que falla primero dentro de cada grupo.
    const orden = { falla: 0, sin_datos: 1, ok: 2 };
    lista.innerHTML = grupos.map(g => `<div class="pd-card">
      <div style="font-weight:800;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-bottom:6px">${pdEsc(g.n)}</div>
      ${g.items.sort((a, b) => orden[a.estado] - orden[b.estado]).map(c => `<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line-2)">
        <span style="flex:none;width:10px;height:10px;border-radius:50%;margin-top:5px;background:${ES_COLOR[c.estado] || ES_COLOR.sin_datos}" title="${pdEsc(ES_TXT[c.estado] || '')}"></span>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:14px">${pdEsc(c.nombre)}${c.cada ? ` <span style="font-weight:400;color:var(--muted);font-size:12px">· ${pdEsc(c.cada)}</span>` : ''}</div>
          <div style="font-size:12.5px;color:${c.estado === 'falla' ? ES_COLOR.falla : 'var(--muted)'};margin-top:2px;overflow-wrap:anywhere">${pdEsc(c.detalle || '')}</div>
        </div>
      </div>`).join('')}
    </div>`).join('');
  } catch (e) {
    cab.innerHTML = `<button class="pd-b" onclick="esCargar()">↻ Reintentar</button>`;
    lista.innerHTML = `<div class="aviso"><span>⚠️</span><div>No pude revisar el sistema: ${pdEsc(e.message || e)}</div></div>`;
  } finally { _esCargando = false; }
}

/* ── Herramientas del Hub ───────────────────────────────────────────────────
   Las tarjetas del Hub. Antes vivían en apps.js (código) y para prender una o
   cambiarla de área había que publicar. Ahora se editan acá y el Hub las lee
   de la tabla hub_herramientas.                                            */
const HH_AREAS = {
  copiloto:'Copiloto IA', ventas:'Ventas', marketing:'Marketing', compras:'Compras',
  deposito:'Depósito', administracion:'Administración y Finanzas', reportes:'Reportes',
  sistema:'Diseño y Desarrollo',
};
const HH_ROLES = ['admin','direccion','ventas','administracion','compras','mayorista',
                  'deposito','marketing','reportes','cliente','diseno','desarrollo','tesoreria'];
let HH = [];

const hhSb = () => (window.GBAuth && GBAuth.client) || null;
const hhEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

async function hhCargar() {
  const cont = document.getElementById('tools');
  if (!cont) return;
  const sb = hhSb();
  if (!sb) { cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>No hay conexión con el Hub.</div></div>`; return; }
  try {
    const { data, error } = await sb.from('hub_herramientas').select('*').order('orden');
    if (error) throw error;
    HH = data || [];
  } catch (e) {
    const falta = /does not exist|schema cache/i.test(e.message || '');
    cont.innerHTML = falta
      ? `<div class="aviso"><span>🗄️</span><div>Todavía no está creada la tabla <code>hub_herramientas</code>.
          Corré <code>hub-herramientas-setup.sql</code> en Supabase → proyecto del Hub
          (<code>xqhyemccbwmzxqzkrtwa</code>) → SQL Editor, y recargá.
          Hasta entonces el Hub sigue usando las tarjetas del código, que no se pueden editar.</div></div>`
      : `<div class="aviso"><span>⚠️</span><div>No pude leer las herramientas: ${hhEsc(e.message || e)}</div></div>`;
    return;
  }
  hhRender();
}

function hhRender() {
  const porArea = {};
  HH.forEach(h => (porArea[h.area] = porArea[h.area] || []).push(h));
  const areas = Object.keys(HH_AREAS).filter(k => porArea[k]);
  const sinArea = Object.keys(porArea).filter(k => !HH_AREAS[k]);

  document.getElementById('tools').innerHTML = `
    <div class="aviso"><span>✏️</span><div>Lo que cambies acá se ve en el Hub de todos apenas recargan. <b>Prendida</b> significa que la tarjeta se puede usar; <b>Próximamente</b> la muestra apagada.</div></div>
    ${areas.concat(sinArea).map(k => `
      <section class="pv-grupo">
        <div class="pv-grupo-h"><span class="pv-dot" style="background:#0d2238"></span>
          <h2>${hhEsc(HH_AREAS[k] || k)}</h2><span class="pv-n">${porArea[k].length}</span></div>
        ${porArea[k].map(h => hhFila(h)).join('')}
      </section>`).join('')}`;
}

function hhFila(h) {
  const activa = h.estado === 'live';
  return `<article class="hh" id="hh-${hhEsc(h.id)}">
    <div class="hh-top">
      <span class="hh-ico">${hhEsc(h.icono || '▫️')}</span>
      <div class="hh-nom">${hhEsc(h.nombre)}</div>
      <button class="hh-sw ${activa ? 'on' : ''}" onclick="hhEstado('${hhEsc(h.id)}')"
              title="${activa ? 'Prendida: se puede usar' : 'Apagada: se muestra como Próximamente'}">
        <span></span>${activa ? 'Prendida' : 'Próximamente'}</button>
    </div>
    <div class="hh-desc">${hhEsc(h.descripcion || '')}</div>
    <div class="hh-campos">
      <label>Área
        <select onchange="hhGuardar('${hhEsc(h.id)}',{area:this.value})">
          ${Object.keys(HH_AREAS).map(k => `<option value="${k}" ${k === h.area ? 'selected' : ''}>${HH_AREAS[k]}</option>`).join('')}
        </select>
      </label>
      <label>Dirección
        <input type="text" value="${hhEsc(h.url || '')}" onchange="hhGuardar('${hhEsc(h.id)}',{url:this.value.trim()||'#'})">
      </label>
      <label>Orden
        <input type="number" style="width:80px" value="${h.orden || 0}" onchange="hhGuardar('${hhEsc(h.id)}',{orden:+this.value||0})">
      </label>
    </div>
    <div class="hh-roles">
      <span class="hh-lab">La ven:</span>
      ${HH_ROLES.map(r => `<button class="hh-rol ${(h.roles || []).includes(r) ? 'on' : ''}"
        onclick="hhRol('${hhEsc(h.id)}','${r}')">${r}</button>`).join('')}
      ${(h.roles || []).includes('*') ? '<span class="hh-rol on">todos</span>' : ''}
    </div>
  </article>`;
}

// Ojo: cuando RLS bloquea, Supabase NO devuelve error: devuelve 0 filas y un 200.
// Sin el .select() la pantalla decía "guardado" y en la base no cambiaba nada.
async function hhGuardar(id, campos) {
  const sb = hhSb();
  const { data, error } = await sb.from('hub_herramientas')
    .update({ ...campos, actualizado: new Date().toISOString() }).eq('id', id).select();
  if (error) { alert('No pude guardar: ' + error.message); return false; }
  if (!data || !data.length) {
    alert('No se guardó: para cambiar las herramientas hay que estar con la sesión iniciada en el Hub.\n\nEntrá al Hub con tu cuenta y volvé a esta pantalla.');
    hhCargar();   // volver a mostrar lo que hay de verdad en la base
    return false;
  }
  const h = HH.find(x => x.id === id);
  if (h) Object.assign(h, campos);
  hhRender();
  return true;
}
function hhEstado(id) {
  const h = HH.find(x => x.id === id); if (!h) return;
  hhGuardar(id, { estado: h.estado === 'live' ? 'soon' : 'live' });
}
// Sumar o sacar un rol de la lista de quiénes ven esa tarjeta.
function hhRol(id, rol) {
  const h = HH.find(x => x.id === id); if (!h) return;
  const roles = (h.roles || []).slice();
  const i = roles.indexOf(rol);
  if (i >= 0) roles.splice(i, 1); else roles.push(rol);
  if (!roles.length) { alert('Dejala al menos con un rol, si no no la ve nadie.'); return; }
  hhGuardar(id, { roles });
}

/* ── Usuarios y roles ───────────────────────────────────────────────────────
   El rol define qué herramientas ve cada uno en el Hub. Crear cuentas y
   cambiar contraseñas sigue siendo cosa de Supabase: acá se administra el
   día a día (rol, nombre, activo, supervisor).                            */
const US_ROLES = [
  { k:'admin',          n:'Administrador',   d:'Ve todo. Reservalo para poca gente.' },
  { k:'desarrollo',     n:'Desarrollo',      d:'Nahuel. Administra el sistema.' },
  { k:'diseno',         n:'Diseño',          d:'Josefina. Piezas y pedidos de diseño.' },
  { k:'direccion',      n:'Dirección',       d:'Reportes y tableros generales.' },
  { k:'ventas',         n:'Ventas',          d:'Vendedores: manual, cartera, agenda.' },
  { k:'compras',        n:'Compras',         d:'Luciana: campañas, catálogo, comparador.' },
  { k:'marketing',      n:'Marketing',       d:'Materiales y catálogo de acciones.' },
  { k:'administracion', n:'Administración',  d:'Cobranzas y cuenta corriente.' },
  { k:'tesoreria',      n:'Tesorería',       d:'Revisión de cobranzas, reclamos y cuenta corriente. Con región San Luis ve solo lo de San Luis (Romina); sin región, todo (Mónica).' },
  { k:'reclamos',       n:'Reclamos',        d:'Agostina, que cubre a Brenda: Reclamos y WhatsApp de Cobranzas, con lo mismo que hace Brenda ahí (ver, responder al cliente y cambiar el estado). Le llega cada reclamo a la campanita. Con región ve solo esa zona.' },
  { k:'equipo_admin',   n:'Equipo de administración', d:'Sebastián, Andrea, Laura y Kathy: sus tareas (las asigna Brenda), la agenda del equipo y la propia.' },
  { k:'deposito',       n:'Depósito',        d:'Lucas Porro y Lucas Buenanueva: cuentan el stock del depósito y marcan la agenda de los lunes (deposito.html). En Canal va "vinos" o "spirits"; si queda vacío, lo eligen la primera vez que entran.' },
  { k:'mayorista',      n:'Mayorista',       d:'Tienda (Mza Distribución): panel de vendedor sin ruta ni agenda eficiente. Necesita código de vendedor.' },
  { k:'reportes',       n:'Reportes',        d:'Solo dashboards.' },
  { k:'torneo',         n:'Trade Marketing', d:'Juan Pablo Sepúlveda, jefe de Trade Marketing: devoluciones de las acciones de Luciana, campañas y planes, evidencias de acciones y los paneles KAF.' },
  { k:'kaf',            n:'KAF',             d:'Representante de una marca en la calle (Facu Llaver, Campari): sus clientes, visitas, evidencias y pedidos de materiales. Juan Pablo le arma el panel.' },
  { k:'cliente',        n:'Cliente',         d:'Externo: portal de cuenta corriente.' },
];
let US = [], _usYo = null;

async function usCargar() {
  const cont = document.getElementById('usuarios');
  if (!cont) return;
  const sb = hhSb();
  if (!sb) { cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>No hay conexión con el Hub.</div></div>`; return; }
  try {
    const ses = await sb.auth.getSession();
    _usYo = ses.data.session ? ses.data.session.user.id : null;
  } catch (e) { _usYo = null; }

  let data = [];
  try {
    const r = await sb.from('usuarios').select('*').order('nombre');
    if (r.error) throw r.error;
    data = r.data || [];
  } catch (e) {
    cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>No pude leer los usuarios: ${hhEsc(e.message || e)}</div></div>`;
    return;
  }
  US = data;

  // Sin sesión, o sin el permiso nuevo, la tabla devuelve nada o solo la fila propia.
  if (!US.length || (US.length === 1 && !_usYo)) {
    cont.innerHTML = `<div class="aviso"><span>🔑</span><div>
      ${_usYo ? 'Solo estás viendo tu propio perfil.' : 'No hay sesión iniciada en el Hub.'}
      Para administrar a todos hace falta: <b>1)</b> entrar al Hub con tu cuenta y
      <b>2)</b> haber corrido <code>usuarios-panel-setup.sql</code> en Supabase → proyecto del Hub,
      que es lo que le da permiso a los roles admin, desarrollo y diseño.</div></div>`;
    if (!US.length) return;
  }
  usRender();
}

function usRender() {
  const cont = document.getElementById('usuarios');
  const nombreRol = k => (US_ROLES.find(r => r.k === k) || {}).n || k;
  // Cuántas herramientas del Hub ve ese rol: dice más que el nombre del rol.
  const cuantasVe = rol => HH.length
    ? HH.filter(h => (h.roles || []).includes('*') || (h.roles || []).includes(rol)).length
    : null;

  const filas = US.map(u => {
    const yo = u.id === _usYo;
    const n = cuantasVe(u.rol);
    return `<article class="hh" id="us-${hhEsc(u.id)}">
      <div class="hh-top">
        <span class="hh-ico">${hhEsc((u.nombre || u.email || '?').trim().charAt(0).toUpperCase())}</span>
        <div class="hh-nom">${hhEsc(u.nombre || u.email)}${yo ? ' <span class="pv-n">vos</span>' : ''}</div>
        <button class="hh-sw ${u.activo !== false ? 'on' : ''}" onclick="usActivo('${hhEsc(u.id)}')"
                title="${u.activo !== false ? 'Puede entrar' : 'No puede entrar'}">
          <span></span>${u.activo !== false ? 'Activo' : 'Sin acceso'}</button>
      </div>
      <div class="hh-desc">${hhEsc(u.email || '')}${n != null ? ` · ve ${n} herramienta${n === 1 ? '' : 's'} en el Hub` : ''}</div>
      <div class="hh-campos">
        <label>Nombre
          <input type="text" value="${hhEsc(u.nombre || '')}" onchange="usGuardar('${hhEsc(u.id)}',{nombre:this.value.trim()})">
        </label>
        <label>Rol
          <select onchange="usRol('${hhEsc(u.id)}',this.value,this)">
            ${US_ROLES.map(r => `<option value="${r.k}" ${r.k === u.rol ? 'selected' : ''}>${r.n}</option>`).join('')}
          </select>
        </label>
        <label>Región
          <select onchange="usGuardar('${hhEsc(u.id)}',{region:this.value||null})" title="Vendedores: arma el equipo del supervisor. Tesorería y administración: con región ven solo esa zona en Cobranzas.">
            <option value="" ${!u.region ? 'selected' : ''}>—</option>
            <option value="mendoza" ${u.region === 'mendoza' ? 'selected' : ''}>Mendoza</option>
            <option value="san_luis" ${u.region === 'san_luis' ? 'selected' : ''}>San Luis</option>
          </select>
        </label>
        <label>Supervisor
          <select onchange="usGuardar('${hhEsc(u.id)}',{es_supervisor:this.value==='si'})">
            <option value="no" ${!u.es_supervisor ? 'selected' : ''}>No</option>
            <option value="si" ${u.es_supervisor ? 'selected' : ''}>Sí</option>
          </select>
        </label>
      </div>
      <div class="hh-roles"><span class="hh-lab">Qué es este rol:</span>
        <span style="font-size:12.5px;color:var(--muted)">${hhEsc((US_ROLES.find(r => r.k === u.rol) || {}).d || '—')}</span>
      </div>
    </article>`;
  }).join('');

  cont.innerHTML = `
    <div class="aviso"><span>🔑</span><div><b>Crear cuentas y cambiar contraseñas no se hace desde acá</b>: eso va por
      Supabase → Authentication → Users. Al crear una cuenta ahí, aparece sola en esta lista con rol Ventas y se le
      cambia desde acá.</div></div>
    <section class="pv-grupo">
      <div class="pv-grupo-h"><span class="pv-dot" style="background:#0d2238"></span>
        <h2>Usuarios</h2><span class="pv-n">${US.length}</span></div>
      ${filas}
    </section>`;
}

async function usGuardar(id, campos) {
  const sb = hhSb();
  const { data, error } = await sb.from('usuarios').update(campos).eq('id', id).select();
  if (error) { alert('No pude guardar: ' + error.message); return false; }
  if (!data || !data.length) {
    alert('No se guardó. Para administrar usuarios hay que entrar al Hub con tu cuenta y tener corrido usuarios-panel-setup.sql.');
    usCargar();
    return false;
  }
  const u = US.find(x => x.id === id);
  if (u) Object.assign(u, campos);
  usRender();
  return true;
}
function usActivo(id) {
  const u = US.find(x => x.id === id); if (!u) return;
  if (u.id === _usYo && u.activo !== false) { alert('No te saques el acceso a vos mismo.'); return; }
  usGuardar(id, { activo: u.activo === false });
}
// Cambiarse el rol a uno mismo puede dejarte sin poder volver a entrar acá.
function usRol(id, rol, sel) {
  const u = US.find(x => x.id === id); if (!u) return;
  if (u.id === _usYo && !['admin', 'desarrollo', 'diseno'].includes(rol)) {
    if (!confirm('Te estás sacando a vos mismo el permiso para administrar usuarios.\n\nSi seguís, vas a necesitar Supabase para volver atrás. ¿Seguro?')) {
      if (sel) sel.value = u.rol;
      return;
    }
  }
  usGuardar(id, { rol });
}

/* ── Portadas del catálogo público ──────────────────────────────────────────
   catalogoon.com / catalogooff.com / catalogo-mayorista-gb.com son un sitio aparte. Antes, cambiar la
   portada era reemplazar el archivo y volver a subir la carpeta entera a
   Netlify. Ahora la imagen se sube acá, va al depósito del catálogo y su
   dirección queda guardada en catalogo_config (portada_on / portada_off /
   portada_mayorista). El sitio la lee al abrir.                            */
const CAT_URL = 'https://zlwnoqdxendsgbfvfyue.supabase.co';
const CAT_KEY = 'sb_publishable_gnrx5YRX7paRt0rYPB180A_733_UOZ4';
const CAT_BUCKET = 'Activaciones';
const PORTADAS = [
  { k:'on',        n:'Catálogo ON',        d:'Restaurantes, bares y hoteles', web:'https://catalogoon.com' },
  { k:'off',       n:'Catálogo OFF',       d:'Vinotecas y autoservicios',     web:'https://catalogooff.com' },
  { k:'mayorista', n:'Catálogo Mayorista', d:'Puntos de venta al público',    web:'https://catalogo-mayorista-gb.com' },
];
let PO = {}, _poSb = null;

function poSb() {
  if (!_poSb) _poSb = supabase.createClient(CAT_URL, CAT_KEY);
  return _poSb;
}

async function poCargar() {
  const cont = document.getElementById('portadas');
  if (!cont) return;
  try {
    const { data, error } = await poSb().from('catalogo_config').select('clave, valor');
    if (error) throw error;
    PO = {};
    (data || []).forEach(r => { PO[r.clave] = r.valor; });
  } catch (e) {
    cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>No pude leer la configuración del catálogo: ${hhEsc(e.message || e)}</div></div>`;
    return;
  }
  poRender();
}

function poRender() {
  document.getElementById('portadas').innerHTML = `
    <div class="aviso"><span>📕</span><div>Subís la imagen y el catálogo la muestra al toque: <b>no hay que volver a subir la carpeta a Netlify</b>.
      Conviene una imagen apaisada y liviana (menos de 1 MB) — es lo primero que ve el cliente y tiene que abrir rápido en el celular.</div></div>
    ${PORTADAS.map(p => {
      const url = (PO['portada_' + p.k] || '').trim();
      return `<article class="hh" id="po-${p.k}">
        <div class="hh-top">
          <span class="hh-ico">📕</span>
          <div class="hh-nom">${p.n}</div>
          <a class="pd-b" href="${p.web}" target="_blank" rel="noopener">Ver el sitio ↗</a>
        </div>
        <div class="hh-desc">${p.d}</div>
        <div class="po-preview">
          ${url
            ? `<img src="${hhEsc(url)}" alt="Portada ${p.n}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'po-rota',textContent:'No se pudo mostrar la imagen guardada.'}))">`
            : `<div class="po-rota">Todavía usa la portada que vino en la carpeta del sitio.</div>`}
        </div>
        <div class="po-acts">
          <input type="file" accept="image/*" id="po-file-${p.k}" style="display:none" onchange="poSubir('${p.k}', this)">
          <button class="pd-b ok" onclick="document.getElementById('po-file-${p.k}').click()">📤 Subir portada nueva</button>
          ${url ? `<button class="pd-b" onclick="poQuitar('${p.k}')">↩️ Volver a la del sitio</button>` : ''}
          <span class="po-estado" id="po-msg-${p.k}"></span>
        </div>
      </article>`;
    }).join('')}`;
}

async function poSubir(canal, input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const msg = document.getElementById('po-msg-' + canal);
  const decir = (t, err) => { if (msg) { msg.textContent = t; msg.className = 'po-estado' + (err ? ' err' : ''); } };

  if (!/^image\//.test(file.type)) { decir('Eso no es una imagen.', true); return; }
  // 5 MB es muchísimo para una portada: avisa, pero deja seguir.
  if (file.size > 5 * 1024 * 1024) {
    if (!confirm('La imagen pesa ' + (file.size / 1048576).toFixed(1) + ' MB.\n\nEn el celular va a tardar en abrir. ¿La subo igual?')) return;
  }
  decir('Subiendo…');

  try {
    const ext  = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `catalogo/portadas/${canal}-${Date.now()}.${ext}`;
    const up = await poSb().storage.from(CAT_BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) throw up.error;
    const { data } = poSb().storage.from(CAT_BUCKET).getPublicUrl(path);
    const url = data.publicUrl;

    // upsert: la fila puede no existir todavía (la primera vez).
    const r = await poSb().from('catalogo_config')
      .upsert({ clave: 'portada_' + canal, valor: url, updated_at: new Date().toISOString() }, { onConflict: 'clave' })
      .select();
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error('No se guardó la dirección de la imagen.');

    PO['portada_' + canal] = url;
    poRender();
    const m2 = document.getElementById('po-msg-' + canal);
    if (m2) { m2.textContent = 'Listo, ya está publicada.'; m2.className = 'po-estado ok'; }
  } catch (e) {
    decir('No se pudo subir: ' + (e.message || e), true);
  }
}

// Vuelve a la portada que viene en la carpeta del sitio (/assets/portada.jpg).
async function poQuitar(canal) {
  if (!confirm('El catálogo va a volver a mostrar la portada que viene en la carpeta del sitio.\n\n¿Seguir?')) return;
  const r = await poSb().from('catalogo_config')
    .upsert({ clave: 'portada_' + canal, valor: '', updated_at: new Date().toISOString() }, { onConflict: 'clave' })
    .select();
  if (r.error) { alert('No pude guardar: ' + r.error.message); return; }
  PO['portada_' + canal] = '';
  poRender();
}

/* ── Placas de evidencia del catálogo (16/10/2026) ─────────────────────────
   Las acciones del catálogo que Luciana marca "Requiere evidencia" necesitan una
   placa para que el cliente la suba a sus redes. Josefina y Nahuel la suben acá:
   queda en catalogo_acciones.placa_url (la misma columna que usa el administrador
   del catálogo de Luciana) y sale sola en catalogoon / catalogooff / mayorista
   ("Descargar placa", ya lo hacía el sitio) y en el manual, en la tarjeta de la
   oferta ("Descargar placa", con la opción de ponerle el logo del cliente).
   Solo imágenes: en el manual el vendedor le pone el logo del cliente encima.   */
const PE_CANAL = { on:'ON', off:'OFF', ambos:'ON y OFF', mayorista:'Mayorista' };
let PE = [], _peFiltro = 'faltan', _peQ = '';
const peTiene = a => !!String(a.placa_url || '').trim();

async function peCargar() {
  const cont = document.getElementById('pe-lista');
  if (!cont) return;
  try {
    const [ra, rp] = await Promise.all([
      poSb().from('catalogo_acciones')
        .select('id,nombre_producto,mecanica,canal,imagen_url,placa_url,requiere_evidencia,proveedor_id,orden')
        .eq('activo', true).order('orden'),
      poSb().from('catalogo_proveedores').select('id,nombre'),
    ]);
    if (ra.error) throw ra.error;
    const prov = {}; (rp.data || []).forEach(p => { prov[p.id] = p.nombre; });
    PE = (ra.data || []).map(a => ({ ...a, proveedor: prov[a.proveedor_id] || 'Sin proveedor' }))
      .sort((a, b) => a.proveedor.localeCompare(b.proveedor, 'es') || (a.orden || 0) - (b.orden || 0));
  } catch (e) {
    document.getElementById('pe-tabs').innerHTML = '';
    cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>No pude leer las acciones del catálogo: ${hhEsc(e.message || e)}</div></div>`;
    return;
  }
  peRender();
}

function peFiltrar(k) { _peFiltro = k; document.getElementById('pe-ok').style.display = 'none'; peRender(); }

/* ── Pedidos de materiales (30/11/2026, revisión del manual) ────────────────
   Los manda el vendedor desde la visita; función pedidos-materiales (tabla privada).   */
const PMAT_EST = { nuevo:'Nuevo', en_preparacion:'En preparación', entregado:'Entregado', cancelado:'Cancelado' };
const PMAT_COLOR = { nuevo:'#b07b1e', en_preparacion:'#2b5aa3', entregado:'#2f6f5e', cancelado:'#8a929a' };
let PMAT = [], _pmatFiltro = 'nuevo', _pmatPuede = false;
async function _pmatToken() { try { const s = await hhSb().auth.getSession(); return s.data.session.access_token; } catch (e) { return null; } }
async function pmatCargar() {
  const cont = document.getElementById('pmat-lista');
  if (!cont) return;
  try {
    const tok = await _pmatToken();
    if (!tok) throw new Error('Volvé a entrar al Portal.');
    const r = await fetch('/.netlify/functions/pedidos-materiales', { headers: { Authorization: 'Bearer ' + tok } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No pude leer los pedidos.');
    PMAT = d.pedidos || []; _pmatPuede = !!d.puede_atender;
    pmatRender();
  } catch (e) { cont.innerHTML = `<div class="aviso"><span>⚠️</span><div>${hhEsc(e.message || e)}</div></div>`; }
}
function pmatFiltrar(k) { _pmatFiltro = k; pmatRender(); }
function pmatRender() {
  const tabs = [
    { k:'nuevo', n:'Nuevos', l: PMAT.filter(p => p.estado === 'nuevo') },
    { k:'en_preparacion', n:'En preparación', l: PMAT.filter(p => p.estado === 'en_preparacion') },
    { k:'entregado', n:'Entregados', l: PMAT.filter(p => p.estado === 'entregado') },
    { k:'todos', n:'Todos', l: PMAT },
  ];
  document.getElementById('pmat-tabs').innerHTML = tabs.map(t =>
    `<button class="pd-tab ${_pmatFiltro === t.k ? 'on' : ''}" onclick="pmatFiltrar('${t.k}')">${t.n} <span class="pv-n">${t.l.length}</span></button>`).join('');
  const lista = (tabs.find(t => t.k === _pmatFiltro) || tabs[0]).l;
  const cont = document.getElementById('pmat-lista');
  if (!lista.length) { cont.innerHTML = `<div class="pv-vacio">${PMAT.length ? 'No hay pedidos en esta lista.' : 'Todavía no hay pedidos de materiales. Cuando un vendedor pida desde la visita, aparece acá y te llega el aviso.'}</div>`; return; }
  const f = v => v ? new Date(String(v).length <= 10 ? v + 'T12:00:00' : v).toLocaleDateString('es-AR', { day:'2-digit', month:'2-digit', year:'2-digit' }) : '';
  cont.innerHTML = lista.map(p => `<div class="pd-card">
      <div class="pd-top">
        <span class="pd-est" style="background:${PMAT_COLOR[p.estado] || '#888'}1f;color:${PMAT_COLOR[p.estado] || '#555'}">${hhEsc(PMAT_EST[p.estado] || p.estado)}</span>
        <span class="pd-tipo">Materiales</span>
        ${(p.proveedores || []).map(x => `<span class="pd-tipo">${hhEsc(x)}</span>`).join('')}
        <span class="pd-cuando">${f(p.created_at)}</span>
      </div>
      <div class="pd-cliente">${hhEsc(p.cliente_nombre || p.cliente_codigo || 'Cliente')}</div>
      <div class="pd-quien">${hhEsc(p.vendedor_nombre || 'Vendedor')}${p.vendedor_codigo ? ' (' + hhEsc(p.vendedor_codigo) + ')' : ''}${p.cliente_codigo ? ' · cliente ' + hhEsc(p.cliente_codigo) : ''}${p.fecha_requerida ? ' · lo necesita para el ' + f(p.fecha_requerida) : ''}</div>
      <div class="pd-detalle">${(p.items || []).map(i => `<div>• <b>${hhEsc(i.cantidad)}</b> × ${hhEsc(i.nombre)}${i.proveedor || i.marca ? ` <span style="color:var(--muted)">· ${hhEsc([i.marca, i.proveedor].filter(Boolean).join(' / '))}</span>` : ''}</div>`).join('')}
        ${p.observaciones ? `<div style="margin-top:6px;color:var(--muted)">“${hhEsc(p.observaciones)}”</div>` : ''}
        ${p.atendido_por && p.estado !== 'nuevo' ? `<div style="margin-top:6px;font-size:12px;color:var(--muted)">${hhEsc(PMAT_EST[p.estado] || '')} · ${hhEsc(p.atendido_por)} · ${f(p.atendido_at)}</div>` : ''}</div>
      ${_pmatPuede ? `<div class="pd-acts">
        ${p.estado === 'nuevo' ? `<button class="pd-b" onclick="pmatEstado('${hhEsc(p.id)}','en_preparacion')">📦 En preparación</button>` : ''}
        ${p.estado !== 'entregado' && p.estado !== 'cancelado' ? `<button class="pd-b ok" onclick="pmatEstado('${hhEsc(p.id)}','entregado')">✓ Entregado</button>` : ''}
        ${p.estado !== 'cancelado' && p.estado !== 'entregado' ? `<button class="pd-b danger" onclick="pmatEstado('${hhEsc(p.id)}','cancelado')">✕ Cancelar</button>` : ''}
        ${p.estado === 'entregado' || p.estado === 'cancelado' ? `<button class="pd-b" onclick="pmatEstado('${hhEsc(p.id)}','nuevo')">Volver a nuevo</button>` : ''}
      </div>` : ''}
    </div>`).join('');
}
async function pmatEstado(id, estado) {
  if (estado === 'cancelado' && !confirm('¿Cancelar este pedido de materiales?')) return;
  try {
    const tok = await _pmatToken();
    const r = await fetch('/.netlify/functions/pedidos-materiales', { method:'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type':'application/json' }, body: JSON.stringify({ accion:'estado', id, estado }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar.');
    const p = PMAT.find(x => x.id === id);
    if (p) { p.estado = estado; p.atendido_por = window._pdPersona || p.atendido_por; p.atendido_at = new Date().toISOString(); }
    pmatRender();
  } catch (e) { alert(e.message || e); }
}

/* ── Placas de las acciones del manual (30/11/2026, revisión del manual) ────
   "La placa de cada acción la hace Nahuel": las acciones de Luciana y de Trade que piden
   evidencia (campañas y planes del manual; vinos sobre la mesa y herramientas del Portal)
   aparecen acá para subirles la placa. En la visita el vendedor la baja con el logo del
   cliente (si no tiene logo, avisa y deja mandarla igual) y en la visita siguiente carga
   las fotos de la evidencia.                                                   */
let _peFuente = 'catalogo', PM = [];
const PM_TIPO = { campania:'Campaña', plan:'Plan', vino_mesa:'Vinos sobre la mesa', puntera:'Puntera', volumen:'Acción de volumen', degustacion:'Degustación' };
function peFuente(f) {
  _peFuente = f; _peFiltro = 'faltan';
  document.querySelectorAll('#pe-fuente .pd-tab').forEach(b => b.classList.toggle('on', b.dataset.f === f));
  document.getElementById('pe-aviso-manual').style.display = f === 'manual' ? 'flex' : 'none';
  document.getElementById('pe-ok').style.display = 'none';
  peRender();
}
async function pmCargar() {
  const hoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const vig = f => !f || String(f).slice(0, 10) >= hoy;
  const out = [];
  try {
    const man = pdSb();
    const [rc, rp] = await Promise.all([
      man.from('acciones_mensuales').select('id,producto,accion,proveedor,placa_url,requiere_evidencia,fecha_fin,imagen_url,propuesta_id').eq('activa', true),
      man.from('checklist_planes').select('id,nombre,condicion,proveedor,placa_url,requiere_evidencia,fecha_fin').eq('activo', true),
    ]);
    (rc.data || []).filter(a => vig(a.fecha_fin) && !a.propuesta_id).forEach(a => out.push({ t:'campania', db:'man', tabla:'acciones_mensuales', id:a.id, titulo:a.producto, sub:a.accion, prov:a.proveedor, img:a.imagen_url, placa_url:a.placa_url, req:a.requiere_evidencia === true }));
    (rp.data || []).filter(a => vig(a.fecha_fin)).forEach(a => out.push({ t:'plan', db:'man', tabla:'checklist_planes', id:a.id, titulo:a.nombre, sub:a.condicion, prov:a.proveedor, placa_url:a.placa_url, req:a.requiere_evidencia === true }));
  } catch (e) {}
  try {
    const hub = hhSb();
    if (hub) {
      const [rv, rh] = await Promise.all([
        hub.from('vinos_sobre_mesa').select('id,nombre,condicion,proveedor,placa_url,requiere_evidencia').eq('activo', true),
        hub.from('acciones_herramientas').select('id,tipo,nombre,condicion,proveedor,placa_url,requiere_evidencia,fecha_hasta').eq('activo', true),
      ]);
      (rv.data || []).forEach(a => out.push({ t:'vino_mesa', db:'hub', tabla:'vinos_sobre_mesa', id:a.id, titulo:a.nombre, sub:a.condicion, prov:a.proveedor, placa_url:a.placa_url, req:a.requiere_evidencia === true }));
      (rh.data || []).filter(a => vig(a.fecha_hasta)).forEach(a => out.push({ t:a.tipo, db:'hub', tabla:'acciones_herramientas', id:a.id, titulo:a.nombre, sub:a.condicion, prov:a.proveedor, placa_url:a.placa_url, req:a.requiere_evidencia === true }));
    }
  } catch (e) {}
  PM = out.sort((a, b) => String(a.prov || '').localeCompare(String(b.prov || ''), 'es') || String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es'));
  const n = document.getElementById('pe-n-manual');
  if (n) n.textContent = PM.filter(a => a.req && !peTiene(a)).length;
  if (_peFuente === 'manual') peRender();
}
function pmRender() {
  const tabs = [
    { k:'faltan', n:'Piden evidencia y no tienen placa', l: PM.filter(a => a.req && !peTiene(a)) },
    { k:'con',    n:'Con placa',                         l: PM.filter(peTiene) },
    { k:'todas',  n:'Todas las que piden evidencia',     l: PM.filter(a => a.req) },
  ];
  document.getElementById('pe-tabs').innerHTML = tabs.map(t =>
    `<button class="pd-tab ${_peFiltro === t.k ? 'on' : ''}" onclick="peFiltrar('${t.k}')">${t.n} <span class="pv-n">${t.l.length}</span></button>`).join('');
  const q = _peQ.trim().toLowerCase();
  const lista = (tabs.find(t => t.k === _peFiltro) || tabs[0]).l
    .filter(a => !q || [a.titulo, a.prov, a.sub].join(' ').toLowerCase().includes(q));
  const cont = document.getElementById('pe-lista');
  if (!lista.length) {
    cont.innerHTML = `<div class="pv-vacio">${q ? 'Ninguna acción con ese nombre.'
      : _peFiltro === 'faltan' ? 'Todas las acciones del manual que piden evidencia ya tienen su placa.'
      : _peFiltro === 'con' ? 'Todavía ninguna acción del manual tiene placa.'
      : 'No hay acciones vigentes del manual que pidan evidencia.'}</div>`;
    return;
  }
  cont.innerHTML = lista.map(a => {
    const k = hhEsc(a.tabla + '__' + a.id), url = String(a.placa_url || '').trim();
    return `<article class="hh">
      <div class="pe-fila">
        ${a.img ? `<img class="pe-foto" src="${hhEsc(a.img)}" alt="" loading="lazy">` : '<div class="pe-foto"></div>'}
        <div class="pe-info">
          <div class="hh-nom">${hhEsc(a.titulo || 'Acción')}</div>
          <div class="hh-desc">${hhEsc(PM_TIPO[a.t] || a.t)}${a.prov ? ' · ' + hhEsc(a.prov) : ''}${a.sub ? ' · ' + hhEsc(a.sub) : ''}</div>
          ${a.req ? '<span class="pe-chip">Requiere evidencia</span>' : ''}
        </div>
        ${url ? `<a class="pe-placa" href="${hhEsc(url)}" target="_blank" rel="noopener" title="Ver la placa"><img src="${hhEsc(url)}" alt="Placa de ${hhEsc(a.titulo)}"></a>` : ''}
      </div>
      <div class="po-acts">
        <input type="file" accept="image/*" id="pm-file-${k}" style="display:none" onchange="pmSubir('${k}', this)">
        <button class="pd-b ok" onclick="document.getElementById('pm-file-${k}').click()">📤 ${url ? 'Cambiar placa' : 'Subir placa'}</button>
        ${url ? `<button class="pd-b danger" onclick="pmQuitar('${k}')">Quitar placa</button>` : ''}
        <span class="po-estado" id="pm-msg-${k}"></span>
      </div>
    </article>`;
  }).join('');
}
const pmBuscar = k => PM.find(a => (a.tabla + '__' + a.id) === k);
async function pmGuardar(a, url) {
  const cli = a.db === 'hub' ? hhSb() : pdSb();
  if (!cli) throw new Error('Volvé a entrar al Portal.');
  const r = await cli.from(a.tabla).update({ placa_url: url }).eq('id', a.id).select('id');
  if (r.error) throw r.error;
  if (!r.data || !r.data.length) throw new Error('La acción no se actualizó (¿permisos?).');
}
async function pmSubir(k, input) {
  const file = input.files && input.files[0];
  input.value = '';
  const a = pmBuscar(k);
  if (!file || !a) return;
  const msg = document.getElementById('pm-msg-' + k);
  const decir = (tx, err) => { if (msg) { msg.textContent = tx; msg.className = 'po-estado' + (err ? ' err' : ''); } };
  if (!/^image\//.test(file.type)) { decir('Tiene que ser una imagen (JPG o PNG): en la visita se le pone el logo del cliente encima.', true); return; }
  if (file.size > 5 * 1024 * 1024 && !confirm('La placa pesa ' + (file.size / 1048576).toFixed(1) + ' MB.\n\nEn el celular va a tardar en bajar. ¿La subo igual?')) return;
  decir('Subiendo…');
  try {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `placas-acciones/${a.tabla}_${a.id}_${Date.now()}.${ext}`;
    const up = await pdSb().storage.from('Activaciones').upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) throw up.error;
    const url = pdSb().storage.from('Activaciones').getPublicUrl(path).data.publicUrl;
    await pmGuardar(a, url);
    a.placa_url = url;
    pmCargar();
    peAviso('Listo: el vendedor ya puede bajar la placa de ' + (a.titulo || 'la acción') + ' en la visita.');
  } catch (e) { decir('No se pudo subir: ' + (e.message || e), true); }
}
async function pmQuitar(k) {
  const a = pmBuscar(k);
  if (!a || !confirm('La placa de ' + (a.titulo || 'esta acción') + ' deja de verse en la visita.\n\n¿Seguir?')) return;
  try { await pmGuardar(a, null); a.placa_url = null; pmCargar(); peAviso('Se quitó la placa de ' + (a.titulo || 'la acción') + '.'); }
  catch (e) { const m = document.getElementById('pm-msg-' + k); if (m) { m.textContent = 'No se pudo quitar: ' + (e.message || e); m.className = 'po-estado err'; } }
}

function peRender() {
  if (_peFuente === 'manual') { pmRender(); return; }
  const tabs = [
    { k:'faltan', n:'Piden evidencia y no tienen placa', l: PE.filter(a => a.requiere_evidencia && !peTiene(a)) },
    { k:'con',    n:'Con placa',                         l: PE.filter(peTiene) },
    { k:'todas',  n:'Todas las acciones',                l: PE },
  ];
  document.getElementById('pe-tabs').innerHTML = tabs.map(t =>
    `<button class="pd-tab ${_peFiltro === t.k ? 'on' : ''}" onclick="peFiltrar('${t.k}')">${t.n} <span class="pv-n">${t.l.length}</span></button>`).join('');
  const q = _peQ.trim().toLowerCase();
  const lista = tabs.find(t => t.k === _peFiltro).l
    .filter(a => !q || (String(a.nombre_producto || '') + ' ' + a.proveedor + ' ' + String(a.mecanica || '')).toLowerCase().includes(q));
  const cont = document.getElementById('pe-lista');
  if (!lista.length) {
    cont.innerHTML = `<div class="pv-vacio">${q ? 'Ninguna acción con ese nombre.'
      : _peFiltro === 'faltan' ? 'Todas las acciones que piden evidencia ya tienen su placa.'
      : _peFiltro === 'con' ? 'Todavía ninguna acción del catálogo tiene placa.'
      : 'No hay acciones activas en el catálogo.'}</div>`;
    return;
  }
  cont.innerHTML = lista.map(a => {
    const id = hhEsc(a.id), url = String(a.placa_url || '').trim();
    return `<article class="hh">
      <div class="pe-fila">
        ${a.imagen_url ? `<img class="pe-foto" src="${hhEsc(a.imagen_url)}" alt="" loading="lazy">` : '<div class="pe-foto"></div>'}
        <div class="pe-info">
          <div class="hh-nom">${hhEsc(a.nombre_producto)}</div>
          <div class="hh-desc">${hhEsc(a.proveedor)} · Catálogo ${hhEsc(PE_CANAL[a.canal] || a.canal || 'ON y OFF')}${a.mecanica ? ' · ' + hhEsc(a.mecanica) : ''}</div>
          ${a.requiere_evidencia ? '<span class="pe-chip">Requiere evidencia</span>' : ''}
        </div>
        ${url ? `<a class="pe-placa" href="${hhEsc(url)}" target="_blank" rel="noopener" title="Ver la placa"><img src="${hhEsc(url)}" alt="Placa de ${hhEsc(a.nombre_producto)}"></a>` : ''}
      </div>
      <div class="po-acts">
        <input type="file" accept="image/*" id="pe-file-${id}" style="display:none" onchange="peSubir('${id}', this)">
        <button class="pd-b ok" onclick="document.getElementById('pe-file-${id}').click()">📤 ${url ? 'Cambiar placa' : 'Subir placa'}</button>
        ${url ? `<button class="pd-b danger" onclick="peQuitar('${id}')">Quitar placa</button>` : ''}
        <span class="po-estado" id="pe-msg-${id}"></span>
      </div>
    </article>`;
  }).join('');
}

// Aviso arriba de la lista: al subir la placa, la acción se pasa a "Con placa" y su
// tarjeta deja de verse en la pestaña donde estaba.
function peAviso(t) { const el = document.getElementById('pe-ok'); el.textContent = t; el.style.display = t ? 'block' : 'none'; }

async function peGuardar(id, placa) {
  const r = await poSb().from('catalogo_acciones')
    .update({ placa_url: placa, updated_at: new Date().toISOString() }).eq('id', id).select('id,placa_url');
  if (r.error) throw r.error;
  if (!r.data || !r.data.length) throw new Error('La acción no se actualizó.');
}

async function peSubir(id, input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const a = PE.find(x => String(x.id) === String(id));
  if (!a) return;
  const msg = document.getElementById('pe-msg-' + id);
  const decir = (t, err) => { if (msg) { msg.textContent = t; msg.className = 'po-estado' + (err ? ' err' : ''); } };
  if (!/^image\//.test(file.type)) { decir('Tiene que ser una imagen (JPG o PNG): en el manual se le pone el logo del cliente encima.', true); return; }
  if (file.size > 5 * 1024 * 1024 &&
      !confirm('La placa pesa ' + (file.size / 1048576).toFixed(1) + ' MB.\n\nEn el celular va a tardar en bajar. ¿La subo igual?')) return;
  decir('Subiendo…');
  try {
    const ext  = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `catalogo/placas/${id}_${Date.now()}.${ext}`;
    const up = await poSb().storage.from(CAT_BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) throw up.error;
    const url = poSb().storage.from(CAT_BUCKET).getPublicUrl(path).data.publicUrl;
    await peGuardar(id, url);
    a.placa_url = url;
    peRender();
    peAviso('Listo: la placa de ' + (a.nombre_producto || 'la acción') + ' ya sale en el catálogo y en el manual.');
  } catch (e) {
    decir('No se pudo subir: ' + (e.message || e), true);
  }
}

async function peQuitar(id) {
  const a = PE.find(x => String(x.id) === String(id));
  if (!a) return;
  if (!confirm('La placa de ' + (a.nombre_producto || 'esta acción') + ' deja de verse en el catálogo y en el manual.\n\n¿Seguir?')) return;
  try {
    await peGuardar(id, null);
    a.placa_url = null;
    peRender();
    peAviso('Se quitó la placa de ' + (a.nombre_producto || 'la acción') + '.');
  } catch (e) {
    const msg = document.getElementById('pe-msg-' + id);
    if (msg) { msg.textContent = 'No se pudo quitar: ' + (e.message || e); msg.className = 'po-estado err'; }
  }
}
