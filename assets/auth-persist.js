// ─── Mantener la sesión iniciada ─────────────────────────────────────────────
// Problema: en el celular, si dejabas la app un rato y volvías (o recargabas), te
// mandaba al login. Tres causas, las tres tapadas acá:
//
//  1. Cada página creaba VARIOS clientes de Supabase del mismo proyecto (el de la
//     página + el de la campanita + el del menú). Todos comparten el mismo token en
//     el navegador y todos intentan renovarlo a la vez; el que pierde la carrera se
//     queda con un refresh token viejo, lo reporta como inválido y borra la sesión.
//     → Ahora se reutiliza UN solo cliente por proyecto.
//
//  2. El token dura una hora y se renueva solo mientras la pestaña está viva. En el
//     teléfono la pestaña se congela al pasar a otra app, no se renueva, y al volver
//     ya estaba vencido. → Se renueva al volver a la pantalla.
//
//  3. Los porteros hacían `getSession()` y, si no había, al login. Cuando el token
//     estaba vencido pero el refresh todavía servía, igual te echaban.
//     → getSession ahora intenta renovar antes de contestar que no hay sesión.
//
//  4. (02/12/2026, "en todos los paneles después de unos minutos le aparece sesión
//     inválida".) Las pantallas guardan el token UNA vez al abrir (TOKEN = ...) y lo
//     mandan en cada pedido a las funciones. El token dura una hora desde que se
//     emitió, no desde que se abrió la pantalla: si quedaban 5 minutos, a los 5
//     minutos todo contestaba "Sesión inválida" aunque el navegador ya tuviera uno
//     nuevo (el cliente de Supabase lo renueva solo). Eran unos 4.000 pedidos
//     rechazados por día.
//     → Antes de cada pedido con un token del Hub vencido o por vencer, se lo cambia
//       por el vigente del mismo usuario (y si hace falta, se renueva). Si igual
//       vuelve "sesión inválida", se renueva y se reintenta una vez.
//
//  5. (14/12/2026, Martín Juárez: "sesión expirada, vuelve a ingresar y le sale lo
//     mismo".) "Cerrar sesión" llamaba a signOut() de Supabase, que por defecto
//     cierra la cuenta en TODOS los dispositivos. Si alguien entraba con esa cuenta
//     en otra computadora y después cerraba sesión, al dueño se le caía la suya: todas
//     las pantallas contestaban "Sesión inválida" hasta que volvía a poner la clave.
//     → Cerrar sesión ahora cierra solo en este navegador.
//
// Se carga justo después del SDK de Supabase y antes del código de cada página.
(function () {
  var REF = 'xqhyemccbwmzxqzkrtwa';
  var HUB_URL = 'https://' + REF + '.supabase.co';
  var HUB_KEY = 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc';   // clave pública del Hub
  var CLAVE = 'sb-' + REF + '-auth-token';                         // donde guarda la sesión el SDK
  var MARGEN = 60;                                                  // segundos antes de vencer
  if (!window.fetch || window.fetch.__gbSesionViva) return;
  var fetchOriginal = window.fetch;

  // Lo que dice adentro un token del Hub (usuario y vencimiento); null si no es del Hub.
  function datos(jwt) {
    try {
      var p = String(jwt || '').split('.');
      if (p.length !== 3) return null;
      var b = p[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var d = JSON.parse(decodeURIComponent(escape(atob(b))));
      return d && d.sub && d.exp && String(d.iss || '').indexOf(REF) >= 0 ? d : null;
    } catch (e) { return null; }
  }
  function ahora() { return Date.now() / 1000; }
  function vigente(d) { return d && d.exp > ahora() + MARGEN; }

  // El token que la página puso en "Authorization: Bearer ...".
  function tokenDe(input, init) {
    var hs = init && init.headers;
    if (!hs && typeof Request !== 'undefined' && input instanceof Request) hs = input.headers;
    if (!hs) return null;
    var v = null;
    try { v = new Headers(hs).get('Authorization'); } catch (e) { return null; }
    var m = /^Bearer\s+(\S+)$/i.exec(String(v || '').trim());
    return m ? m[1] : null;
  }
  function conToken(input, init, t) {
    if (init && init.headers) {
      var n = {}; for (var k in init) n[k] = init[k];
      n.headers = new Headers(init.headers); n.headers.set('Authorization', 'Bearer ' + t);
      return [input, n];
    }
    var hs = new Headers(input.headers); hs.set('Authorization', 'Bearer ' + t);
    return [new Request(input, { headers: hs }), init];
  }
  // Se puede volver a mandar igual (el cuerpo no se gastó).
  function repetible(input, init) {
    if (typeof Request !== 'undefined' && input instanceof Request) return false;
    var b = init && init.body;
    return b == null || typeof b === 'string' || b instanceof URLSearchParams ||
      (typeof FormData !== 'undefined' && b instanceof FormData) || (typeof Blob !== 'undefined' && b instanceof Blob);
  }

  // El token vigente que tiene guardado el navegador (lo renueva el cliente de la página).
  function guardado() {
    try { var s = JSON.parse(localStorage.getItem(CLAVE) || 'null'); return s && s.access_token ? s.access_token : null; } catch (e) { return null; }
  }
  // Renovar con el cliente del Hub de la página (el mismo, gracias al createClient de abajo).
  var renovando = null;
  function renovar(forzar) {
    if (renovando) return renovando;
    var c = null;
    try { c = window.supabase && window.supabase.createClient ? window.supabase.createClient(HUB_URL, HUB_KEY) : null; } catch (e) {}
    if (!c || !c.auth) return Promise.resolve(null);
    renovando = (forzar ? c.auth.refreshSession() : c.auth.getSession())
      .then(function (r) { return r && r.data && r.data.session ? r.data.session.access_token : null; })
      .catch(function () { return null; })
      .then(function (t) { renovando = null; return t; });
    return renovando;
  }
  function mismoUsuario(t, d) { var d2 = datos(t); return d2 && d2.sub === d.sub ? t : null; }

  function sesionViva(input, init) {
    var t = tokenDe(input, init), d = t && datos(t);
    if (!d) return fetchOriginal.apply(window, arguments);
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    // Los pedidos del propio SDK a /auth/v1/ los maneja él (y si se esperara una
    // renovación acá adentro, se trabaría con la suya): solo el cambio directo.
    var esAuth = url.indexOf('/auth/v1/') >= 0;
    var elegir;
    if (vigente(d)) elegir = Promise.resolve(t);
    else {
      var g = mismoUsuario(guardado(), d);
      if (g && vigente(datos(g))) elegir = Promise.resolve(g);
      else if (esAuth) elegir = Promise.resolve(t);
      else elegir = renovar(false).then(function (n) { return mismoUsuario(n, d) || t; });
    }
    return elegir.then(function (usado) {
      var args = usado === t ? [input, init] : conToken(input, init, usado);
      return fetchOriginal.apply(window, args).then(function (r) {
        if (r.status !== 401 || esAuth || !repetible(input, init)) return r;
        // Solo si la función dice que es la sesión (no por otros 401).
        return r.clone().text().then(function (txt) {
          if (!/sesi[oó]n|venci|token|jwt/i.test(txt)) return r;
          return renovar(true).then(function (n) {
            n = mismoUsuario(n, d);
            if (!n || n === usado) return r;
            return fetchOriginal.apply(window, conToken(input, init, n));
          });
        }).catch(function () { return r; });
      });
    });
  }
  sesionViva.__gbSesionViva = true;
  window.fetch = sesionViva;
})();

(function () {
  if (!window.supabase || !window.supabase.createClient) return;

  var crearOriginal = window.supabase.createClient.bind(window.supabase);
  var clientes = {};      // url + persistencia → cliente ya creado
  var vigilado = false;

  window.supabase.createClient = function (url, key, opts) {
    opts = opts || {};
    var auth = Object.assign(
      { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      opts.auth || {}
    );
    var clave = url + '|' + (auth.persistSession ? 'persistente' : 'temporal');
    if (clientes[clave]) return clientes[clave];

    var c = crearOriginal(url, key, Object.assign({}, opts, { auth: auth }));
    clientes[clave] = c;
    tolerante(c);
    soloEsteNavegador(c);
    if (auth.persistSession && !vigilado) { vigilado = true; vigilar(c); }
    return c;
  };

  // getSession que, si no hay sesión a mano, intenta renovarla antes de rendirse.
  function tolerante(c) {
    if (!c.auth || !c.auth.getSession) return;
    var original = c.auth.getSession.bind(c.auth);
    c.auth.getSession = function () {
      return original().then(function (r) {
        if (r && r.data && r.data.session) return r;
        return c.auth.refreshSession().then(function (rr) {
          return (rr && rr.data && rr.data.session) ? rr : r;
        }).catch(function () { return r; });
      });
    };
  }

  // Cerrar sesión solo acá (punto 5 de arriba). Quien quiera otra cosa puede pedirla
  // explícitamente con signOut({ scope: 'global' }).
  function soloEsteNavegador(c) {
    if (!c.auth || !c.auth.signOut) return;
    var original = c.auth.signOut.bind(c.auth);
    c.auth.signOut = function (o) {
      return original(Object.assign({ scope: 'local' }, o || {}));
    };
  }

  // Al volver a la app (o al recargar desde el caché del navegador) se renueva el
  // token, con un mínimo de 30 segundos entre intentos para no pedirlo de más.
  function vigilar(c) {
    var ultimo = 0;
    function renovar() {
      var ahora = Date.now();
      if (ahora - ultimo < 30000) return;
      ultimo = ahora;
      try { c.auth.getSession(); } catch (e) {}
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') renovar();
    });
    window.addEventListener('pageshow', renovar);
    window.addEventListener('online', renovar);
  }
})();

// ─── El asistente que aprende ────────────────────────────────────────────────
// Carga la burbuja flotante (assets/entrevistador.js) en todas las paginas que
// tienen sesion, desde un solo punto, sin tener que tocar cada HTML. La burbuja
// se auto-oculta sin sesion y en los paneles embebidos (?embed=1).
(function () {
  try {
    if (new URLSearchParams(location.search).get('embed')) return;
    if (window.__gbEntLoader) return; window.__gbEntLoader = true;
    var cargar = function () {
      if (document.getElementById('gbent-loader')) return;
      var s = document.createElement('script');
      s.id = 'gbent-loader'; s.src = '/assets/entrevistador.js?v=1'; s.defer = true;
      document.head.appendChild(s);
    };
    if (document.readyState !== 'loading') cargar();
    else document.addEventListener('DOMContentLoaded', cargar);
  } catch (e) { /* si falla, no rompe la pagina */ }
})();

// ─── Sara ejecutiva (Direccion) ──────────────────────────────────────────────
// Carga la burbuja consultiva (assets/sara-dir.js) desde el mismo punto. Se
// auto-oculta sin sesion, en paneles embebidos (?embed=1) y para quien no sea
// Direccion (lo decide la function sara-dir con el token). Asi Direccion ve la
// Sara ejecutiva y el resto del equipo la Sara que aprende.
(function () {
  try {
    if (new URLSearchParams(location.search).get('embed')) return;
    if (window.__gbSaraLoader) return; window.__gbSaraLoader = true;
    var cargar = function () {
      if (document.getElementById('gbsara-loader')) return;
      var s = document.createElement('script');
      s.id = 'gbsara-loader'; s.src = '/assets/sara-dir.js?v=1'; s.defer = true;
      document.head.appendChild(s);
    };
    if (document.readyState !== 'loading') cargar();
    else document.addEventListener('DOMContentLoaded', cargar);
  } catch (e) { /* si falla, no rompe la pagina */ }
})();
