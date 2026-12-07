// ─── Menú del Hub del vendedor — fuente única ────────────────────────────────
// Antes cada página tenía su propio <nav> escrito a mano y quedaban desparejos:
// entrabas a Clientes y desaparecían Leads y Agenda Eficiente. Ahora todas las
// páginas dejan el <nav> vacío y este archivo lo dibuja igual en todas.
//
// Para agregar o sacar una sección del menú: tocar SOLO la lista ITEMS de acá.
(function () {
  const ITEMS = [
    { t:'Inicio',                 h:'inicio.html',            m:'Inicio',   svg:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>' },
    { t:'Clientes',               h:'clientes-hub.html',      m:'Clientes', svg:'<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 3.5a3 3 0 0 1 0 6"/>' },
    { t:'Leads',                  h:'leads.html',                           svg:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>' },
    { t:'Planificador de ruta IA',h:'planificador-ia.html',   m:'Ruta IA',  svg:'<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.3"/>' },
    { t:'Agenda',                 h:'agenda.html',            m:'Agenda',   svg:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>' },
    { t:'Agenda Eficiente',       h:'agenda-eficiente.html',                svg:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7H4V5h11"/><circle cx="18" cy="6" r="3"/>' },
    { t:'Cobranzas',              h:'cobranzas-vendedor.html',              svg:'<path d="M12 2v20M17 6H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>' },
    // Cuentas Corrientes (07/12/2026): el tablero de Luciana; acá se piden las autorizaciones de pedidos.
    { t:'Cuentas corrientes',     h:'cuentas-corrientes-vendedor.html',     svg:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h10M7 17h6"/>' },
    { t:'Tareas',                 h:'tareas.html',                          svg:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7H4V5h11"/>' },
    // Evidencias de las acciones cerradas: fotos y videos para Trade Marketing y el proveedor (22/10/2026).
    { t:'Evidencias',             h:'evidencias.html',                      svg:'<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M9 6l1.5-2h3L15 6"/>' },
    // Pedidos todavía no tiene pantalla: en vez de no hacer nada al tocarlo, avisa.
    { t:'Pedidos',                h:'#', proximamente:true,                 svg:'<path d="M6 2 3 6v14h18V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>' },
    { t:'Herramientas de venta',  h:'herramientas.html',                    svg:'<path d="M4 4h16v12H4z"/><path d="M8 20h8M12 16v4"/>' },
    { t:'Reportes',               h:'mis-reportes.html',                    svg:'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>' },
    // Incentivos: los planes de proveedores del vendedor (el Torneo Doña Paula se sacó el 19/11/2026).
    { t:'Incentivos',             h:'supervisor-incentivos.html',           svg:'<circle cx="12" cy="8" r="5"/><path d="M8.5 12.5L7 22l5-3 5 3-1.5-9.5"/>' },
    // La guía se abre en otra pestaña para no perder la pantalla en la que estaba (08/10/2026).
    { t:'Guía del portal',        h:'guia-vendedores.html', nueva:true,     svg:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.5V14"/><path d="M12 17h.01"/>' },
  ];
  // Barra inferior del celular: los que tienen `m` (nombre corto) + "Más".
  // "Más" abre el menú completo (el cajón), en vez de no hacer nada.
  const MAS = { t:'Más', h:'#', abreMenu:true, svg:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>' };

  // Netlify sirve las páginas sin ".html" (pretty URLs), así que se compara sin extensión.
  const base = s => String(s || '').split('/').pop().replace(/\.html$/, '').toLowerCase();
  const actual = base(location.pathname) || 'inicio';

  const link = (it, corto) => {
    const activo = it.h !== '#' && base(it.h) === actual;
    const txt = corto ? (it.m || it.t) : it.t;
    const extra = it.proximamente ? ` data-proximamente="${it.t}"` : (it.abreMenu ? ' data-abre-menu' : (it.nueva ? ' target="_blank" rel="noopener"' : ''));
    return `<a href="${it.h}"${activo ? ' class="active"' : ''}${extra}>`
      + `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${it.svg}</svg>`
      + `${corto ? '' : ' '}${txt}</a>`;
  };

  // Aviso corto abajo de la pantalla (nada de carteles del navegador).
  function avisar(txt) {
    var t = document.getElementById('gb-aviso');
    if (!t) {
      t = document.createElement('div');
      t.id = 'gb-aviso';
      t.style.cssText = 'position:fixed;left:50%;bottom:78px;transform:translateX(-50%);z-index:99999;'
        + 'background:#0d2230;color:#fff;padding:12px 20px;border-radius:11px;font-size:14px;font-weight:600;'
        + 'font-family:inherit;box-shadow:0 10px 30px -8px rgba(0,0,0,.5);opacity:0;transition:opacity .2s;'
        + 'pointer-events:none;max-width:88vw;text-align:center';
      document.body.appendChild(t);
    }
    t.textContent = txt;
    requestAnimationFrame(function () { t.style.opacity = '1'; });
    clearTimeout(avisar._t);
    avisar._t = setTimeout(function () { t.style.opacity = '0'; }, 2400);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-proximamente], a[data-abre-menu]');
    if (!a) return;
    e.preventDefault();
    if (a.hasAttribute('data-abre-menu')) { document.body.classList.toggle('gb-drawer-open'); return; }
    avisar(a.getAttribute('data-proximamente') + ': todavía no está disponible.');
  });

  // Si la pantalla es de un supervisor (supervisor-nav.js ya dibujó o el <head> lo marcó),
  // no se pinta el menú de vendedor: antes lo pisaba según cuál cargara último y el
  // menú "saltaba" de uno a otro (25/09/2026).
  function pintar(forzar, rol) {
    if (!forzar && (window.__gbSupNav || document.documentElement.classList.contains('gb-sup'))) return;
    if (rol === undefined) { const s = sesionGuardada(); rol = s ? rolGuardado(s.user.id) : null; }
    const noVende = rol && !VENDE.includes(rol);
    const items = itemsVende(rol);
    const lista = noVende ? itemsNoVende(rol) : items;
    document.querySelectorAll('nav.sb-nav').forEach(nav => {
      nav.innerHTML = lista.map(it => link(it, false)).join('\n');
    });
    document.querySelectorAll('nav.bottomnav').forEach(nav => {
      nav.innerHTML = noVende ? lista.map(it => link(it, true)).join('\n')
        : items.filter(it => it.m).map(it => link(it, true)).join('\n') + link(MAS, true);
    });
  }

  // ── Tienda mayorista (Mza Distribución, rol "mayorista") ───────────────────
  // Es el local: los clientes van a GrandBar, no se sale a visitarlos. Tiene el mismo
  // panel que un vendedor (clientes, cobranzas, deudas, tareas…) pero sin las
  // herramientas de recorrido (Planificador de ruta IA y Agenda Eficiente, 07/10/2026) y,
  // a pedido del usuario el mismo día, sin Leads ni Torneo Doña Paula.
  const VENDE = ['ventas', 'mayorista'];
  // La guía de vendedores tampoco: explica el recorrido y las visitas, que la tienda no hace.
  const FUERA_TIENDA = ['planificador-ia', 'agenda-eficiente', 'leads', 'guia-vendedores', 'supervisor-incentivos'];
  function itemsVende(rol) {
    return rol === 'mayorista' ? ITEMS.filter(it => !FUERA_TIENDA.includes(base(it.h))) : ITEMS;
  }

  // ── Quien no vende (Luciana, Depósito, Administración…) ────────────────────
  // Llegan a pantallas compartidas como Reportes desde su Hub. Antes veían el menú
  // del vendedor (Clientes, Leads, Ruta IA…) y quedaban en un panel ajeno (30/09/2026).
  // Ahora ven solo lo suyo y la vuelta a su panel, como en mi-agenda.html.
  function itemsNoVende(rol) {
    const panel = { compras:'manual-vendedores/admin-comercial.html', diseno:'panel-diseno.html', marketing:'panel-diseno.html', desarrollo:'panel-desarrollo.html', equipo_admin:'equipo-panel.html', administracion:'panel-cobranzas.html', tesoreria:'panel-cobranzas.html', reclamos:'panel-cobranzas.html' }[rol] || 'hub.html';
    const items = [
      { t:'Volver a mi panel', h:panel,               m:'Mi panel', svg:'<path d="M15 6l-6 6 6 6"/>' },
      { t:'Mis reportes',      h:'mis-reportes.html', m:'Reportes', svg:'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>' },
      { t:'Mi agenda',         h:'mi-agenda.html',    m:'Agenda',   svg:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>' },
    ];
    // Luciana (Compras/Distribución) ve los Incentivos de proveedores de toda la empresa.
    if (rol === 'compras') items.splice(1, 0, { t:'Incentivos', h:'supervisor-incentivos.html', m:'Incentivos', svg:'<circle cx="12" cy="8" r="5"/><path d="M8.5 12.5L7 22l5-3 5 3-1.5-9.5"/>' });
    return items;
  }
  // El rol se recuerda por usuario para no mostrar un instante el menú equivocado.
  function rolGuardado(uid) {
    try { const v = JSON.parse(localStorage.getItem('gb_nav_rol') || 'null'); return v && v.uid === uid ? v.rol : null; } catch (e) { return null; }
  }

  // ── Quién es: Dirección no usa las pantallas de vendedor ─────────────────
  // Si alguien de Dirección cae acá (por un link o un aviso), se lo lleva a la
  // pantalla equivalente de su panel. Para mirar a propósito cómo lo ve un
  // vendedor: agregar ?mirar=1 a la dirección.
  const ROLES_DIRECCION = ['direccion', 'admin', 'duenio'];
  // dir-clientes.html es una maqueta (sin datos): Clientes lo lleva a Cobranzas, donde están las cuentas.
  const EQUIVALENTE_DIR = { 'agenda': 'dir-agenda.html', 'clientes-hub': 'dir-cobranzas.html', 'inicio': 'direccion.html' };
  const ETIQUETA_ROL = { ventas:'Vendedor', direccion:'Dirección', admin:'Dirección', duenio:'Dirección', administracion:'Administración',
    tesoreria:'Tesorería', compras:'Compras', marketing:'Marketing', diseno:'Diseño', desarrollo:'Desarrollo', deposito:'Depósito', mayorista:'Tienda mayorista', equipo_admin:'Administración', reclamos:'Reclamos' };
  function sesionGuardada() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-xqhyemccbwmzxqzkrtwa-auth-token$/.test(k)) {
          const v = JSON.parse(localStorage.getItem(k) || 'null');
          const s = v && (v.currentSession || v);
          if (s && s.access_token && s.user) return s;
        }
      }
    } catch (e) {}
    return null;
  }
  async function revisarRol() {
    const s = sesionGuardada(); if (!s) return;
    let perfil = null;
    try {
      const r = await fetch('https://xqhyemccbwmzxqzkrtwa.supabase.co/rest/v1/usuarios?id=eq.' + encodeURIComponent(s.user.id) + '&select=rol,es_supervisor',
        { headers: { apikey: 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc', Authorization: 'Bearer ' + s.access_token } });
      if (r.ok) perfil = (await r.json())[0] || null;
    } catch (e) {}
    if (!perfil) return;
    const rol = String(perfil.rol || '').toLowerCase();
    if (ROLES_DIRECCION.includes(rol) && !/[?&]mirar=1\b/.test(location.search)) {
      location.replace(EQUIVALENTE_DIR[actual] || 'direccion.html');
      return;
    }
    // La tienda no usa esas pantallas: si llega por un link, va a su inicio.
    if (rol === 'mayorista' && FUERA_TIENDA.includes(actual)) { location.replace('inicio.html'); return; }
    try { localStorage.setItem('gb_nav_rol', JSON.stringify({ uid: s.user.id, rol })); } catch (e) {}
    if (!perfil.es_supervisor) pintar(false, rol);
    // El rol que se ve abajo del nombre (antes decía "Vendedor" para todos)
    const etiqueta = perfil.es_supervisor ? 'Supervisor' : (ETIQUETA_ROL[rol] || 'Vendedor');
    document.querySelectorAll('.sb-user .s').forEach(el => { if (/^\s*Vendedor\s*$/.test(el.textContent)) el.textContent = etiqueta; });
  }

  window.GBHubNav = { pintar: pintar };
  function iniciar() { pintar(); revisarRol(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
