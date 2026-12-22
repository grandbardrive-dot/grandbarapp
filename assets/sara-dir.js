// GrandBar Hub · "Sara ejecutiva" (22/12/2026)
// Burbuja consultiva SOLO para Direccion. Preguntale por los numeros del
// negocio (ventas, deuda, objetivos, caja...) y responde con los datos
// reales del panel. Se carga desde assets/auth-persist.js (un solo punto).
// No aparece embebido (?embed=1) ni sin sesion, ni para quien no sea Direccion.
(function () {
  if (window.__gbSara) return; window.__gbSara = true;
  try { if (new URLSearchParams(location.search).get('embed')) return; } catch (e) {}

  var HUB = { url: 'https://xqhyemccbwmzxqzkrtwa.supabase.co', key: 'sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc' };
  var FN = '/.netlify/functions/sara-dir';
  var hub = null, poll = null, abierto = false, enviando = false;

  function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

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
      if (!s.data.session) return;
      var est = await api('?que=estado');
      if (!est || est.error || !est.habilitada) return;   // solo Direccion
      pintarBoton();
    } catch (e) { /* no rompe el panel */ }
  }

  function pintarBoton() {
    if (document.getElementById('gbsara-btn')) return;
    var bottom = document.getElementById('mfab-btn') ? 84 : 18;
    var b = document.createElement('button');
    b.id = 'gbsara-btn';
    b.title = 'Sara · preguntale por los numeros';
    b.innerHTML = '\uD83D\uDCCA';
    b.setAttribute('style', 'position:fixed;right:18px;bottom:' + bottom + 'px;z-index:99990;width:56px;height:56px;border-radius:50%;border:0;color:#1b2a32;font-size:23px;cursor:pointer;box-shadow:0 8px 22px rgba(13,34,48,.4);display:flex;align-items:center;justify-content:center');
    b.style.background = 'linear-gradient(145deg,#e7c66a,#cf9f3c)';
    b.onclick = abrir;
    document.body.appendChild(b);
  }

  function overlay() {
    var ov = document.getElementById('gbsara-ov');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'gbsara-ov';
    ov.setAttribute('style', 'display:none;position:fixed;inset:0;background:rgba(13,34,48,.5);z-index:100000;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif');
    ov.innerHTML =
      '<div style="background:#fbfaf7;width:100%;max-width:480px;height:min(82vh,640px);display:flex;flex-direction:column;border-radius:18px 18px 0 0;overflow:hidden;color:#1b2a32">'
      + '<div style="display:flex;align-items:center;gap:10px;padding:14px 16px;background:linear-gradient(145deg,#15323f,#0d2230);color:#fff">'
      + '<span style="font-size:20px">\uD83D\uDCCA</span>'
      + '<div style="flex:1;line-height:1.15"><b style="font-size:15.5px">Sara</b><div style="font-size:11.5px;opacity:.75">tu asistente ejecutiva \u00b7 los numeros del negocio</div></div>'
      + '<button id="gbsara-nuevo" title="Tema nuevo" style="background:none;border:0;font-size:18px;line-height:1;color:#e4c66a;cursor:pointer;margin-right:4px">\u21ba</button>'
      + '<button id="gbsara-x" style="background:none;border:0;font-size:26px;line-height:1;color:#cfe0ec;cursor:pointer">\u00d7</button></div>'
      + '<div id="gbsara-body" style="flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px"></div>'
      + '<div style="display:flex;gap:8px;padding:10px 12px;border-top:1px solid #eadfce;background:#fff">'
      + '<textarea id="gbsara-in" rows="1" placeholder="Preguntame por los numeros\u2026" style="flex:1;border:1.5px solid #e0d8c8;border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;resize:none;max-height:120px;outline:none"></textarea>'
      + '<button id="gbsara-send" style="border:0;border-radius:12px;background:#15323f;color:#fff;font-size:18px;width:46px;cursor:pointer">\u27a4</button></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target.id === 'gbsara-ov') cerrar(); });
    ov.querySelector('#gbsara-x').onclick = cerrar;
    ov.querySelector('#gbsara-nuevo').onclick = temaNuevo;
    var ta = ov.querySelector('#gbsara-in');
    ta.addEventListener('input', function () { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); } });
    ov.querySelector('#gbsara-send').onclick = mandar;
    return ov;
  }

  function cerrar() { abierto = false; if (poll) { clearTimeout(poll); poll = null; } var ov = document.getElementById('gbsara-ov'); if (ov) ov.style.display = 'none'; }

  async function abrir() {
    abierto = true;
    var ov = overlay(); ov.style.display = 'flex';
    document.getElementById('gbsara-in').focus();
    await refrescar(true);
  }

  async function temaNuevo() {
    if (!confirm('¿Empezar un tema nuevo? Se borra esta conversacion.')) return;
    await api('', { accion: 'nuevo' });
    ULT = ''; pintar([], false);
  }

  var ULT = '';
  function pintar(vista, pensando) {
    var body = document.getElementById('gbsara-body'); if (!body) return;
    var html = vista.map(function (m) {
      if (m.de === 'yo') return '<div style="align-self:flex-end;max-width:85%;background:#15323f;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px;line-height:1.4">' + md(m.texto) + '</div>';
      return '<div style="align-self:flex-start;max-width:90%;background:#fff;border:1px solid #eadfce;border-radius:14px 14px 14px 4px;padding:9px 12px;font-size:14px;line-height:1.45">' + md(m.texto) + '</div>';
    }).join('');
    if (pensando) html += '<div style="align-self:flex-start;color:#8a9aa3;font-size:13px;padding:4px 2px">Buscando los numeros\u2026</div>';
    if (!vista.length && !pensando) html = '<div style="text-align:center;color:#9a9187;font-size:13.5px;margin:auto 10px">Hola \uD83D\uDC4B Soy <b>Sara</b>. Preguntame por los numeros de GrandBar: cu\u00e1nto se factur\u00f3, c\u00f3mo venimos vs el a\u00f1o pasado, deuda vencida, caja, objetivos, incentivos\u2026</div>';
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
      var body = document.getElementById('gbsara-body');
      if (body) { var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = c.error; body.appendChild(e); body.scrollTop = body.scrollHeight; }
    }
    if (poll) clearTimeout(poll);
    if (abierto && (pensando || c.estado === 'pensando' || c.estado === 'trabajando')) poll = setTimeout(function () { refrescar(false); }, 2000);
  }

  async function mandar() {
    if (enviando) return;
    var ta = document.getElementById('gbsara-in'); var texto = (ta.value || '').trim();
    if (!texto) return;
    enviando = true; ta.value = ''; ta.style.height = 'auto';
    var body = document.getElementById('gbsara-body');
    if (body) { var g = document.createElement('div'); g.style.cssText = 'align-self:flex-end;max-width:85%;background:#15323f;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px'; g.textContent = texto; body.appendChild(g); body.scrollTop = body.scrollHeight; ULT = ''; }
    var r = await api('', { accion: 'enviar', texto: texto });
    enviando = false;
    if (r && r.error) { if (body) { var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = r.error; body.appendChild(e); } return; }
    await refrescar(true);
  }

  if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
})();
