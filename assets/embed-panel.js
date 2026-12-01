// ============================================================
//  Pantallas de Dirección dentro del panel de otra persona (01/12/2026)
//  Pedido del usuario: replicar el panel de Fernando en el de Sebastián, "a modo de lectura".
//  equipo-panel.html abre cada pantalla en un marco con ?embed=1. Este script:
//   · saca el menú propio de la pantalla (barra lateral, barra y cajón del celular, botón
//     de minuta y el "volver"), porque el menú lo pone el panel de afuera;
//   · hace que los enlaces internos sigan embebidos (si no, al tocar "Ver reclamos ›" se
//     abría el panel entero de Fernando adentro del de Sebastián);
//   · expone gbMiraDireccion(email): quién ve Dirección solo para mirar. La misma lista está
//     en las funciones (_ver-direccion.js) y en la base (mira_direccion()). Lo que decide de
//     verdad es el servidor y la base: acá es solo para no mostrar botones que no le sirven.
//  Va en el <head>, antes que el resto de los scripts de la pantalla.
// ============================================================
(function () {
  var MAILS = ['sbertoldi@grandbar.com.ar'];
  window.gbMiraDireccion = function (email) { return MAILS.indexOf(String(email || '').trim().toLowerCase()) >= 0; };

  if (!/[?&]embed=1(&|$)/.test(location.search)) return;
  var h = document.documentElement;
  h.classList.add('gb-embed');
  var st = document.createElement('style');
  st.textContent = '.gb-embed .sb,.gb-embed #dsb,.gb-embed .sidebar,.gb-embed .botnav,.gb-embed #gb-mtop,'
    + '.gb-embed #gb-mobile-overlay,.gb-embed #mfab-btn,.gb-embed .top .back{display:none!important}'
    + '.gb-embed body.gb-has-mtop{padding-top:0!important}';
  (document.head || h).appendChild(st);
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target === '_blank') return;
    var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (x) { return; }
    if (u.origin !== location.origin || !/\.html$/i.test(u.pathname) || u.searchParams.get('embed') === '1') return;
    u.searchParams.set('embed', '1');
    a.href = u.pathname + u.search + u.hash;
  }, true);
})();
