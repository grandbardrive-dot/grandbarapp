// GrandBar Hub · "El asistente que aprende" (22/12/2026)
// Burbuja flotante que aparece en todos los portales con sesion. Conversa con
// la persona, le da una mano y, charlando, va entendiendo su trabajo.
// Lo recopilado lo ve solo Direccion (entrevistador-dir.html).
//
// Se carga desde assets/auth-persist.js (un solo punto -> todas las paginas).
// No aparece embebido (?embed=1) ni sin sesion del Hub.
(function () {
  if (window.__gbEnt) return; window.__gbEnt = true;
  try { if (new URLSearchParams(location.search).get('embed')) return; } catch (e) {}

  var HUB = { url: 'https://xqhyemccbwmzxqzkrtwa.supabase.co', key: 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc' };
  var FN = '/.netlify/functions/entrevistador';
  var hub = null, poll = null, abierto = false, saludarHoy = false, enviando = false;

  function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  // markdown livianito: **negrita**, guiones como lista, saltos de linea
  function md(t) {
    var h = esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    var lineas = h.split('\n'), out = [], lista = null;
    lineas.forEach(function (l) {
      var m = /^\s*[-*]\s+(.*)$/.exec(l);
      if (m) { if (!lista) { lista = []; } lista.push('<li>' + m[1] + '</li>'); }
      else { if (lista) { out.push('<ul style="margin:4px 0;padding-left:18px">' + lista.join('') + '</ul>'); lista = null; } if (l.trim()) out.push('<div>' + l + '</div>'); }
    });
    if (lista) out.push('<ul style="margin:4px 0;padding-left:18px">' + lista.join('') + '</ul>');
    return out.join('');
  }

  async function token() {
    try { var s = await hub.auth.getSession(); return s.data.session ? s.data.session.access_token : null; } catch (e) { return null; }
  }
  async function api(qs, body) {
    var t = await token(); if (!t) return null;
    var opt = { headers: { Authorization: 'Bearer ' + t } };
    if (body) { opt.method = 'POST'; opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var r = await fetch(FN + (qs || ''), opt);
    return r.json().catch(function () { return null; });
  }

  async function init() {
    try {
      if (!window.supabase) await load('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
      hub = supabase.createClient(HUB.url, HUB.key);
      var s = await hub.auth.getSession();
      if (!s.data.session) return;                       // sin sesion del Hub -> sin burbuja
      var est = await api('?que=estado');
      if (!est || est.error) return;
      if (!est.habilitada) return;                 // mientras se prueba: solo los habilitados ven a Sara
      saludarHoy = !!est.saludar_hoy;
      pintarBoton();
      if (saludarHoy) { marcarNuevo(true); mostrarPopup(); }
    } catch (e) { /* si algo falla, no rompe el panel */ }
  }

  function pintarBoton() {
    if (document.getElementById('gbent-btn')) return;
    // Si esta la burbuja de minuta (agendas), subo la mia para no taparla.
    var bottom = document.getElementById('mfab-btn') ? 84 : 18;
    var b = document.createElement('button');
    b.id = 'gbent-btn';
    b.title = 'Sara';
    b.innerHTML = '<span id="gbent-ic">\uD83D\uDCAC</span><span id="gbent-dot" style="display:none;position:absolute;top:-2px;right:-2px;width:14px;height:14px;border-radius:50%;background:#e4b84a;border:2px solid #fff"></span>';
    b.setAttribute('style', 'position:fixed;right:18px;bottom:' + bottom + 'px;z-index:99990;width:56px;height:56px;border-radius:50%;border:0;background:#123; color:#fff;font-size:24px;cursor:pointer;box-shadow:0 8px 22px rgba(13,34,48,.4);display:flex;align-items:center;justify-content:center');
    b.style.background = 'linear-gradient(145deg,#15323f,#0d2230)';
    b.onclick = abrir;
    document.body.appendChild(b);
  }

  function marcarNuevo(on) {
    var d = document.getElementById('gbent-dot'); if (d) d.style.display = on ? 'block' : 'none';
  }

  function hoyStr() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  // Pop-up "Hora de conversar con Sara!" al entrar al portal, una vez por dia.
  function mostrarPopup() {
    try { if (localStorage.getItem('gbent_pop') === hoyStr()) return; localStorage.setItem('gbent_pop', hoyStr()); } catch (e) {}
    if (document.getElementById('gbent-pop') || abierto) return;
    var bottom = document.getElementById('mfab-btn') ? 150 : 84;
    var p = document.createElement('div');
    p.id = 'gbent-pop';
    p.setAttribute('style', 'position:fixed;right:18px;bottom:' + bottom + 'px;z-index:99991;max-width:244px;background:#fff;border:1px solid #eadfce;border-radius:15px;box-shadow:0 12px 32px rgba(13,34,48,.24);padding:14px 15px;font-family:Inter,system-ui,sans-serif;transition:opacity .3s');
    p.innerHTML = '<div style="font-weight:800;font-size:14.5px;color:#0d2230">\u00a1Hora de conversar con Sara! \uD83D\uDC4B</div>'
      + '<div style="font-size:12.5px;color:#5a6870;margin:4px 0 11px;line-height:1.35">Contame c\u00f3mo viene tu d\u00eda y en qu\u00e9 and\u00e1s. Te doy una mano.</div>'
      + '<div style="display:flex;gap:8px"><button id="gbent-pop-ok" style="flex:1;border:0;border-radius:9px;background:#2f8f6e;color:#fff;font:inherit;font-weight:800;font-size:13px;padding:9px;cursor:pointer">Dale, hablemos</button>'
      + '<button id="gbent-pop-no" style="border:0;border-radius:9px;background:#f0ece3;color:#6d7d85;font:inherit;font-weight:600;font-size:13px;padding:9px 11px;cursor:pointer">Ahora no</button></div>';
    document.body.appendChild(p);
    document.getElementById('gbent-pop-ok').onclick = function () { cerrarPopup(); abrir(); };
    document.getElementById('gbent-pop-no').onclick = cerrarPopup;
    setTimeout(function () { var el = document.getElementById('gbent-pop'); if (el) { el.style.opacity = '0'; setTimeout(function () { if (el.parentNode) el.remove(); }, 400); } }, 16000);
  }
  function cerrarPopup() { var el = document.getElementById('gbent-pop'); if (el) el.remove(); }

  function overlay() {
    var ov = document.getElementById('gbent-ov');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'gbent-ov';
    ov.setAttribute('style', 'display:none;position:fixed;inset:0;background:rgba(13,34,48,.5);z-index:100000;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif');
    ov.innerHTML =
      '<div id="gbent-sheet" style="background:#fbfaf7;width:100%;max-width:480px;height:min(82vh,640px);display:flex;flex-direction:column;border-radius:18px 18px 0 0;overflow:hidden;color:#1b2a32">'
      + '<div style="display:flex;align-items:center;gap:10px;padding:14px 16px;background:linear-gradient(145deg,#15323f,#0d2230);color:#fff">'
      + '<span style="font-size:20px">\uD83D\uDCAC</span>'
      + '<div style="flex:1;line-height:1.15"><b style="font-size:15.5px">Sara</b><div style="font-size:11.5px;opacity:.75">tu asistente \u00b7 estoy para darte una mano</div></div>'
      + '<button id="gbent-x" style="background:none;border:0;font-size:26px;line-height:1;color:#cfe0ec;cursor:pointer">\u00d7</button></div>'
      + '<div id="gbent-body" style="flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px"></div>'
      + '<div style="display:flex;gap:8px;padding:10px 12px;border-top:1px solid #eadfce;background:#fff">'
      + '<textarea id="gbent-in" rows="1" placeholder="Escrib\u00ed ac\u00e1\u2026" style="flex:1;border:1.5px solid #e0d8c8;border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;resize:none;max-height:120px;outline:none"></textarea>'
      + '<button id="gbent-send" style="border:0;border-radius:12px;background:#2f8f6e;color:#fff;font-size:18px;width:46px;cursor:pointer">\u27a4</button></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target.id === 'gbent-ov') cerrar(); });
    ov.querySelector('#gbent-x').onclick = cerrar;
    var ta = ov.querySelector('#gbent-in');
    ta.addEventListener('input', function () { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); } });
    ov.querySelector('#gbent-send').onclick = mandar;
    return ov;
  }

  function cerrar() { abierto = false; if (poll) { clearTimeout(poll); poll = null; } var ov = document.getElementById('gbent-ov'); if (ov) ov.style.display = 'none'; }

  async function abrir() {
    abierto = true; marcarNuevo(false);
    var ov = overlay(); ov.style.display = 'flex';
    document.getElementById('gbent-in').focus();
    if (saludarHoy) { saludarHoy = false; api('', { accion: 'saludo' }); }   // dispara el saludo del dia
    await refrescar(true);
  }

  var ULT = '';   // para no re-pintar igual
  function pintar(vista, pensando) {
    var body = document.getElementById('gbent-body'); if (!body) return;
    var html = vista.map(function (m) {
      if (m.de === 'yo') return '<div style="align-self:flex-end;max-width:85%;background:#2f8f6e;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px;line-height:1.4">' + md(m.texto) + '</div>';
      return '<div style="align-self:flex-start;max-width:88%;background:#fff;border:1px solid #eadfce;border-radius:14px 14px 14px 4px;padding:9px 12px;font-size:14px;line-height:1.45">' + md(m.texto) + '</div>';
    }).join('');
    if (pensando) html += '<div style="align-self:flex-start;color:#8a9aa3;font-size:13px;padding:4px 2px">Pensando\u2026</div>';
    if (!vista.length && !pensando) html = '<div style="text-align:center;color:#9a9187;font-size:13.5px;margin:auto 10px">Hola \uD83D\uDC4B Soy <b>Sara</b>. Escrib\u00edme lo que necesites: te ayudo a redactar, ordenar o pensar algo. Y de paso me vas contando c\u00f3mo es tu laburo.</div>';
    var firma = html.length + '|' + pensando;
    if (firma === ULT) return;
    ULT = firma; body.innerHTML = html; body.scrollTop = body.scrollHeight;
  }

  async function refrescar(scroll) {
    var d = await api('?que=charla');
    if (!d || !d.charla) return;
    var c = d.charla;
    var pensando = ['pensando', 'trabajando'].includes(c.estado) && !c.trabada;
    pintar(c.vista || [], pensando);
    if (c.estado === 'error' && c.error) {
      var body = document.getElementById('gbent-body');
      if (body) { var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = c.error; body.appendChild(e); body.scrollTop = body.scrollHeight; }
    }
    if (poll) clearTimeout(poll);
    if (abierto && (pensando || c.estado === 'pensando' || c.estado === 'trabajando')) poll = setTimeout(function () { refrescar(false); }, 2000);
    else if (abierto && saludarHoy === false) { /* nada */ }
  }

  async function mandar() {
    if (enviando) return;
    var ta = document.getElementById('gbent-in'); var texto = (ta.value || '').trim();
    if (!texto) return;
    enviando = true; ta.value = ''; ta.style.height = 'auto';
    // optimista
    var body = document.getElementById('gbent-body');
    if (body) { var g = document.createElement('div'); g.style.cssText = 'align-self:flex-end;max-width:85%;background:#2f8f6e;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px'; g.textContent = texto; body.appendChild(g); body.scrollTop = body.scrollHeight; ULT = ''; }
    var r = await api('', { accion: 'enviar', texto: texto });
    enviando = false;
    if (r && r.error) { if (body) { var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = r.error; body.appendChild(e); } return; }
    await refrescar(true);
  }

  if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
})();
