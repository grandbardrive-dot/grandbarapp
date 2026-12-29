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
  var hub = null, poll = null, abierto = false, saludarHoy = false, enviando = false, reintentado = false;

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
      + '<button id="gbent-mic" title="Hablar" style="border:0;border-radius:12px;background:#f0ece3;color:#6d7d85;font-size:18px;width:46px;cursor:pointer">\uD83C\uDFA4</button>'
      + '<button id="gbent-send" style="border:0;border-radius:12px;background:#2f8f6e;color:#fff;font-size:18px;width:46px;cursor:pointer">\u27a4</button></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target.id === 'gbent-ov') cerrar(); });
    ov.querySelector('#gbent-x').onclick = cerrar;
    var ta = ov.querySelector('#gbent-in');
    ta.addEventListener('input', function () { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); } });
    ov.querySelector('#gbent-send').onclick = mandar;
    ov.querySelector('#gbent-mic').onclick = micToggle;
    ov.querySelector('#gbent-body').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.gbent-doc') : null;
      if (b) descargarDoc(b);
    });
    return ov;
  }

  function cerrar() { abierto = false; detenerMic(); if (poll) { clearTimeout(poll); poll = null; } var ov = document.getElementById('gbent-ov'); if (ov) ov.style.display = 'none'; }

  // ---- Audio: dictado del navegador donde anda; grabar + transcribir donde no (iPhone) ----
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var usarDictado = !!SR && !isIOS;
  var grabando = false, mediaRec = null, chunks = [], recT = null, srActivo = null;

  function inEl() { return document.getElementById('gbent-in'); }
  function resize(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; }
  function micEstado(on) { var b = document.getElementById('gbent-mic'); if (!b) return; b.textContent = on ? '\u23F9' : '\uD83C\uDFA4'; b.style.background = on ? '#c0603e' : '#f0ece3'; b.style.color = on ? '#fff' : '#6d7d85'; }
  function avisoMic(msg) {
    var body = document.getElementById('gbent-body'); if (!body) return;
    var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = msg; body.appendChild(e); body.scrollTop = body.scrollHeight;
  }
  function agregarTexto(txt) {
    var ta = inEl(); if (!ta || !txt) return; var pre = (ta.value || '').trim();
    ta.value = (pre ? pre + ' ' : '') + txt; resize(ta); try { ta.focus(); } catch (e) {}
  }

  function micToggle() { if (grabando || srActivo) { detenerMic(); return; } if (usarDictado) iniciarDictado(); else iniciarGrabacion(); }
  function detenerMic() {
    if (srActivo) { try { srActivo.stop(); } catch (e) {} }
    else if (grabando && mediaRec) { try { mediaRec.stop(); } catch (e) {} }
  }

  function iniciarDictado() {
    try {
      var ta = inEl(); var prefijo = (ta.value || '').trim();
      var r = new SR(); srActivo = r; r.lang = 'es-AR'; r.continuous = true; r.interimResults = true;
      r.onresult = function (e) { var txt = ''; for (var i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript; ta.value = (prefijo ? prefijo + ' ' : '') + txt; resize(ta); };
      r.onerror = function () { srActivo = null; micEstado(false); };
      r.onend = function () { srActivo = null; micEstado(false); try { ta.focus(); } catch (e) {} };
      r.start(); micEstado(true);
    } catch (e) { srActivo = null; micEstado(false); }
  }

  async function iniciarGrabacion() {
    var ta = inEl();
    if (!navigator.mediaDevices || !window.MediaRecorder) { avisoMic('Tu celu no deja grabar ac\u00e1. Escrib\u00ed y listo.'); return; }
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      var m = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
      mediaRec = new MediaRecorder(stream, m ? { mimeType: m, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 });
      var t0 = Date.now();
      mediaRec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mediaRec.onstop = async function () {
        grabando = false; clearInterval(recT); micEstado(false);
        stream.getTracks().forEach(function (t) { t.stop(); });
        if (ta) ta.placeholder = 'Escrib\u00ed ac\u00e1\u2026';
        var blob = new Blob(chunks, { type: m || 'audio/webm' });
        if (!blob.size) { avisoMic('No se escuch\u00f3 nada \uD83E\uDD14'); return; }
        await subirYTranscribir(blob, (m.indexOf('mp4') >= 0) ? 'm4a' : 'webm');
      };
      mediaRec.start(); grabando = true; micEstado(true);
      recT = setInterval(function () {
        var s = Math.floor((Date.now() - t0) / 1000);
        if (ta) ta.placeholder = '\u25CF Grabando ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '\u2026';
        if (s >= 90) { try { mediaRec.stop(); } catch (e) {} }
      }, 500);
    } catch (e) { avisoMic('No pude usar el micr\u00f3fono (\u00bfdiste permiso?).'); }
  }

  async function subirYTranscribir(blob, ext) {
    var ta = inEl();
    try {
      if ((blob.size || 0) > 25 * 1024 * 1024) { avisoMic('El audio es muy largo. Prob\u00e1 algo m\u00e1s corto.'); return; }
      if (ta) { ta.disabled = true; ta.placeholder = '\u23F3 Subiendo audio\u2026'; }
      var ses = (await hub.auth.getSession()).data.session; if (!ses) throw new Error('sin sesi\u00f3n');
      var path = ses.user.id + '/sara-' + Date.now() + '-' + Math.floor(Math.random() * 99999) + '.' + ext;
      var up = await hub.storage.from('minutas-audio').upload(path, blob, { upsert: false, contentType: blob.type || 'audio/webm' });
      if (up.error) throw up.error;
      var fir = await hub.storage.from('minutas-audio').createSignedUrl(path, 7200); if (fir.error) throw fir.error;
      var tk = ses.access_token;
      if (ta) ta.placeholder = '\u23F3 Transcribiendo\u2026';
      var r = await fetch('/.netlify/functions/transcribir-minuta', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'start', audio_url: fir.data.signedUrl }) });
      var d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || 'no se pudo');
      await pollVoz(d.id, tk, 0);
    } catch (e) { if (ta) { ta.disabled = false; ta.placeholder = 'Escrib\u00ed ac\u00e1\u2026'; } avisoMic('No pude transcribir el audio. Prob\u00e1 de nuevo o escrib\u00ed.'); }
  }

  async function pollVoz(id, tk, intentos) {
    var ta = inEl();
    if (intentos > 120) { if (ta) { ta.disabled = false; ta.placeholder = 'Escrib\u00ed ac\u00e1\u2026'; } avisoMic('Tard\u00f3 demasiado. Prob\u00e1 de nuevo.'); return; }
    try {
      var r = await fetch('/.netlify/functions/transcribir-minuta', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'estado', id: id, solo_texto: true }) });
      var d = await r.json();
      if (!r.ok || d.ok === false) { if (ta) { ta.disabled = false; ta.placeholder = 'Escrib\u00ed ac\u00e1\u2026'; } avisoMic('No pude transcribir el audio.'); return; }
      if (d.estado === 'procesando') { setTimeout(function () { pollVoz(id, tk, intentos + 1); }, 3000); return; }
      if (d.estado === 'listo') {
        if (ta) { ta.disabled = false; ta.placeholder = 'Escrib\u00ed ac\u00e1\u2026'; }
        var txt = (d.transcript || '').trim();
        if (txt) agregarTexto(txt); else avisoMic('No se escuch\u00f3 nada \uD83E\uDD14');
        return;
      }
      setTimeout(function () { pollVoz(id, tk, intentos + 1); }, 3000);
    } catch (e) { setTimeout(function () { pollVoz(id, tk, intentos + 1); }, 3000); }
  }

  async function abrir() {
    abierto = true; marcarNuevo(false);
    var ov = overlay(); ov.style.display = 'flex';
    document.getElementById('gbent-in').focus();
    reintentado = false;
    if (saludarHoy) {                              // dispara el saludo del dia
      saludarHoy = false; reintentado = true;
      await refrescar(true);
      esperando();
      await api('', { accion: 'saludo' });         // esperar a que quede anotado: si no, la pantalla no se enteraba
    }
    await refrescar(true);
  }

  var ULT = '';   // para no re-pintar igual
  function pintar(vista, pensando) {
    var body = document.getElementById('gbent-body'); if (!body) return;
    var html = vista.map(function (m) {
      if (m.de === 'yo') return '<div style="align-self:flex-end;max-width:85%;background:#2f8f6e;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px;line-height:1.4">' + md(m.texto) + '</div>';
      var dc = docChips(m.texto);
      return '<div style="align-self:flex-start;max-width:88%;background:#fff;border:1px solid #eadfce;border-radius:14px 14px 14px 4px;padding:9px 12px;font-size:14px;line-height:1.45">' + md(dc.texto) + dc.chips + '</div>';
    }).join('');
    if (pensando) html += '<div style="align-self:flex-start;color:#8a9aa3;font-size:13px;padding:4px 2px">Pensando\u2026</div>';
    if (!vista.length && !pensando) html = '<div style="text-align:center;color:#9a9187;font-size:13.5px;margin:auto 10px">Hola \uD83D\uDC4B Soy <b>Sara</b>. Escrib\u00edme lo que necesites: te ayudo a redactar, ordenar o pensar algo. Y de paso me vas contando c\u00f3mo es tu laburo.</div>';
    var firma = html.length + '|' + pensando;
    if (firma === ULT) return;
    ULT = firma; body.innerHTML = html; body.scrollTop = body.scrollHeight;
  }

  function esperando() {
    var body = document.getElementById('gbent-body'); if (!body) return;
    var e = document.createElement('div'); e.style.cssText = 'align-self:flex-start;color:#8a9aa3;font-size:13px;padding:4px 2px'; e.textContent = 'Pensando\u2026';
    body.appendChild(e); body.scrollTop = body.scrollHeight; ULT = '';
  }

  async function refrescar(scroll) {
    var d = await api('?que=charla');
    if (!d || !d.charla) return;
    var c = d.charla;
    // Quedo una pregunta sin contestar (se corto o dio error): al abrir, se vuelve a intentar sola una vez.
    var ultimo = (c.vista || [])[(c.vista || []).length - 1];
    if (abierto && !reintentado && ultimo && ultimo.de === 'yo' && (c.estado === 'error' || c.trabada)) {
      reintentado = true;
      pintar(c.vista, true);
      await api('', { accion: 'reintentar' });
      return refrescar(false);
    }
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
    enviando = true; reintentado = true; ta.value = ''; ta.style.height = 'auto';
    // optimista
    var body = document.getElementById('gbent-body');
    if (body) { var g = document.createElement('div'); g.style.cssText = 'align-self:flex-end;max-width:85%;background:#2f8f6e;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 12px;font-size:14px'; g.textContent = texto; body.appendChild(g); body.scrollTop = body.scrollHeight; ULT = ''; }
    var r = await api('', { accion: 'enviar', texto: texto });
    enviando = false;
    if (r && r.error) { if (body) { var e = document.createElement('div'); e.style.cssText = 'align-self:center;color:#c0603e;font-size:12.5px'; e.textContent = r.error; body.appendChild(e); } return; }
    await refrescar(true);
  }

  // ---- Documentos (factura/recibo) que Sara entrega como chip descargable ----
  // Sara pega en su texto un marcador [[doc~~titulo~~codigo~~tipo~~numero]];
  // acá lo convertimos en un botón que baja el comprobante en PDF.
  function docChips(texto) {
    var chips = '';
    var t = String(texto == null ? '' : texto).replace(/\[\[doc~~([\s\S]*?)~~([\s\S]*?)~~([\s\S]*?)~~([\s\S]*?)\]\]/g, function (_m, tit, cod, tipo, nmbr) {
      chips += '<button class="gbent-doc" data-cod="' + esc(cod) + '" data-tipo="' + esc(tipo) + '" data-num="' + esc(nmbr) + '" data-tit="' + esc(tit) + '" style="display:flex;align-items:center;gap:9px;width:100%;margin-top:8px;border:1px solid #e0d8c8;background:#fff;border-radius:12px;padding:9px 11px;cursor:pointer;text-align:left;font:inherit">'
        + '<span style="font-size:20px">\uD83D\uDCC4</span>'
        + '<span style="flex:1;min-width:0;line-height:1.25"><span style="display:block;font-weight:700;color:#15323f;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(tit) + '</span>'
        + '<span class="gbent-doc-st" style="color:#8a6410;font-size:11.5px;font-weight:700">Descargar PDF</span></span></button>';
      return '';
    });
    return { texto: t.trim(), chips: chips };
  }

  async function descargarDoc(btn) {
    if (btn.dataset.busy) return; btn.dataset.busy = '1';
    var st = btn.querySelector('.gbent-doc-st');
    var cod = btn.dataset.cod, tipo = btn.dataset.tipo, nmbr = btn.dataset.num, tit = btn.dataset.tit;
    if (st) st.textContent = 'Preparando\u2026';
    try {
      var tk = await token(); if (!tk) throw new Error('sesion');
      var url = '/.netlify/functions/factura-vendedor?codigo=' + encodeURIComponent(cod) + '&tipo=' + encodeURIComponent(tipo) + '&numero=' + encodeURIComponent(nmbr);
      var r = await fetch(url, { headers: { Authorization: 'Bearer ' + tk } });
      if (!r.ok) { var tx = await r.text().catch(function () { return ''; }); throw new Error((tx || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || ('HTTP ' + r.status)); }
      var html = await r.text();
      var ok = await aPdf(html, tit);
      if (!ok) { try { window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank'); } catch (e) {} }
      if (st) st.textContent = 'Descargar PDF';
    } catch (e) {
      if (st) st.textContent = 'No pude \u00b7 tocá de nuevo';
    }
    btn.dataset.busy = '';
  }

  function cargarHtml2pdf() {
    return new Promise(function (res, rej) {
      if (window.html2pdf) return res();
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
      s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function nombreArch(t) { return (String(t || 'comprobante').replace(/[^0-9A-Za-z._-]+/g, '_').replace(/^_+|_+$/g, '') || 'comprobante').slice(0, 60); }
  async function aPdf(html, tit) {
    try {
      await cargarHtml2pdf();
      var cont = document.createElement('div');
      cont.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff';
      cont.innerHTML = String(html).replace(/<script[\s\S]*?<\/script>/gi, '');
      document.body.appendChild(cont);
      await window.html2pdf().set({ margin: 0, filename: nombreArch(tit) + '.pdf', image: { type: 'jpeg', quality: 0.96 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#fff' }, jsPDF: { unit: 'pt', format: 'a4', orientation: 'portrait' } }).from(cont).save();
      cont.remove();
      return true;
    } catch (e) { return false; }
  }

  if (document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
})();
