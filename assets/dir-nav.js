// GrandBar Hub · menú lateral del Panel de Dirección (Fernando)
// 03/12/2026: pedido de Fernando, "todo lo más primordial al principio, de lo más general a lo
// más específico, usando desplegables". Desde ahora este es el ÚNICO lugar del menú: el Inicio
// (direccion.html) también lo usa, antes lo tenía escrito a mano y los dos se desparejaban
// (el Calendario CRM estaba en uno y no en el otro).
// 28/12/2026 (validado con Fernando): un solo grupo abierto por vez, así el menú entra completo en
// una notebook. Al entrar se abre el grupo de la pantalla; si no tiene, el último que abrió.
// Las maquetas viejas (Compras, Administración, Marketing, etc.) se sacaron del menú el 23/09/2026:
// los archivos siguen en el repo, pero no se llega a ellos desde acá.
(function(){
  var I={
    inicio:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    ventas:'<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    cobranzas:'<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    finanzas:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    objetivos:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    seguimiento:'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    agenda:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'
  };
  var MENU=[
    {h:'direccion.html',l:'Inicio',i:I.inicio},
    {g:'ventas',l:'Ventas',i:I.ventas,items:[
      // Ventas y margen desde CUBO (14/10/2026), se actualiza cada 20 minutos.
      {h:'dir-ventas.html',l:'Ventas y rentabilidad'},
      // Comparativo (19/11/2026): el mes contra el mismo mes del año anterior.
      {h:'dir-comparativo.html',l:'Comparativo'},
      // Diagnóstico de ventas (24/11/2026): CCC y botellas por vendedor.
      {h:'dir-diagnostico.html',l:'Diagnóstico de ventas'},
      // Reporte diario (18/11/2026): unidades y clientes con compra de cada vendedor, por equipo.
      {h:'dir-reporte.html',l:'Reporte diario'}
    ]},
    // Cobranzas (28/12/2026, validado con Fernando): UNA sola entrada. Resumen, Clientes y deuda,
    // Pagos y planillas, Comprobantes, Reclamos y Análisis son pestañas de dir-cobranzas.html.
    {h:'dir-cobranzas.html',l:'Cobranzas',i:I.cobranzas},
    {g:'finanzas',l:'Finanzas',i:I.finanzas,items:[
      // Indicadores financieros (24/11/2026): plazo de cobranza y de pago a proveedores.
      {h:'dir-indicadores.html',l:'Indicadores financieros'},
      // Análisis de gastos (03/12/2026): CONFIDENCIAL, solo Fernando (además lo ven Kathy y Sebastián
      // en su panel). Se muestra recién cuando la sesión confirma el mail; lo que decide de verdad es
      // la función gastos.
      {h:'gastos.html',l:'Análisis de gastos',mails:['fmalanca@grandbar.com.ar']}
    ]},
    {g:'objetivos',l:'Objetivos',i:I.objetivos,items:[
      // Resumen apertura (14/12/2026): hoja "Resumen Gerencia" del Excel de Seba. Solo Fernando
      // en este menú; lo que decide de verdad es la función apertura-resumen.
      {h:'dir-apertura.html',l:'Resumen apertura',mails:['fmalanca@grandbar.com.ar']},
      {h:'dir-incentivos.html',l:'Incentivos'},
      // Presupuestos: Fernando pidió dejarlo como está, con ese nombre y en este grupo (28/12/2026).
      {h:'dir-presupuestos.html',l:'Presupuestos'}
    ]},
    {g:'seguimiento',l:'Seguimiento',i:I.seguimiento,items:[
      {h:'reportes.html',l:'Reportes recibidos'},
      // Procesos (16/12/2026): cumplimiento diario del equipo administrativo (Agente de Procesos),
      // KPIs e historial por persona con calendario y detalle del día (facturas, NC, ventas).
      {h:'procesos-direccion.html',l:'Procesos'},
      // Sara (22/12/2026): lo que la asistente "Sara" va aprendiendo del trabajo de cada persona,
      // charlando (perfil, tareas descubiertas, conocimiento). Solo Dirección. Page entrevistador-dir.
      {h:'entrevistador-dir.html',l:'Perfiles del equipo (Sara)'},
      {h:'dir-calendario.html',l:'Calendario CRM'}
    ]},
    {h:'dir-agenda.html',l:'Agenda',i:I.agenda}
  ];

  var el=document.getElementById('dsb'); if(!el) return;

  var page=(location.pathname.split('/').pop()||'direccion.html').toLowerCase();
  if(page==='reportes-penaflor.html'||page==='reportes-campari.html') page='reportes.html'; // sub-páginas de Reportes
  var svg=function(p,c){return '<svg'+(c?' class="'+c+'"':'')+' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'+p+'</svg>';};
  var CHEV='<path d="M6 9l6 6 6-6"/>';
  var archivo=function(h){return h.split('#')[0].toLowerCase();};
  var delGrupo=function(g){return g.items.some(function(it){return archivo(it.h)===page;});};

  // Qué grupo queda abierto: el de la pantalla; si no, el último que abrió (la primera vez, Ventas).
  var KEY='gb_dirnav_grupo', abierto='ventas';
  try{ var g0=localStorage.getItem(KEY); if(g0!==null) abierto=g0; }catch(e){}
  MENU.forEach(function(it){ if(it.g&&delGrupo(it)) abierto=it.g; });

  var st=document.createElement('style');
  st.textContent=
    '.sb-nav .sb-g{display:flex;align-items:center;gap:11px;width:100%;margin-top:8px;padding:8px 11px;border:0;border-radius:9px;background:none;color:#b8c7cf;font:inherit;font-size:13px;font-weight:600;text-align:left;cursor:pointer}'
   +'.sb-nav .sb-g:hover{background:var(--navy-2,#12303f);color:#fff}'
   +'.sb-nav .sb-g .chev{margin-left:auto;width:14px;height:14px;transition:transform .15s}'
   +'.sb-nav .sb-g[aria-expanded="false"] .chev{transform:rotate(-90deg)}'
   +'.sb-nav .sb-gi{display:flex;flex-direction:column;gap:2px;margin-top:2px}'
   +'.sb-nav .sb-gi[hidden],.sb-nav a[hidden]{display:none}'
   +'.sb-nav .sb-gi a{padding:7px 11px 7px 39px;font-size:12.5px}'
   +'.sb-nav > .sb-gi + a{margin-top:8px}'
   +'.sb-nav .sb-b{display:flex;align-items:center;gap:11px;width:100%;margin-bottom:8px;padding:8px 11px;border:1px solid #2b4654;border-radius:9px;background:none;color:#b8c7cf;font:inherit;font-size:13px;text-align:left;cursor:pointer}'
   +'.sb-nav .sb-b[hidden]{display:none}.sb-nav .sb-b:hover{border-color:#b8c7cf;color:#fff}.sb-nav .sb-b svg{width:17px;height:17px;flex:none}';
  document.head.appendChild(st);

  var link=function(it,sub){return '<a href="'+it.h+'" data-h="'+it.h+'"'+(it.mails?' data-mails="'+it.mails.join(' ')+'" hidden':'')+'>'+(sub?'':svg(it.i)+' ')+it.l+'</a>';};
  var nav=MENU.map(function(it){
    if(!it.g) return link(it,false);
    var ab=it.g===abierto;
    return '<button type="button" class="sb-g" data-g="'+it.g+'" aria-expanded="'+ab+'">'+svg(it.i)+' '+it.l+svg(CHEV,'chev')+'</button>'
      +'<div class="sb-gi" id="sbg-'+it.g+'"'+(ab?'':' hidden')+'>'+it.items.map(function(s){return link(s,true);}).join('')+'</div>';
  }).join('');

  el.innerHTML='<div class="sb-logo"><img src="/assets/logo-grandbar-claro.png" alt="GrandBar Distribuciones"></div>'
    // Buscar (28/12/2026): el mismo buscador del Inicio (Ctrl+K), a mano en todas las pantallas.
    // Lo enciende dir-notif.js cuando está listo.
    +'<nav class="sb-nav"><button type="button" class="sb-b" id="dbuscar" hidden>'+svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/>')+' Buscar</button>'+nav+'</nav>'
    +'<div class="sb-foot"><div class="sb-me" id="dlogout" title="Cerrar sesión"><div class="av" id="dav">F</div><div><div class="t" id="dname">Fernando</div><div class="s">Director</div></div></div></div>';

  // La pantalla en la que está, en dorado.
  function marcar(){
    var hash=(location.hash||'').slice(1).toLowerCase();
    el.querySelectorAll('.sb-nav a').forEach(function(a){
      var p=a.getAttribute('data-h').toLowerCase().split('#');
      a.classList.toggle('on', p[0]===page && (p[1]===undefined || p[1]===hash));
    });
  }
  marcar();
  window.gbDirNavMarcar=marcar;            // dir-cobranzas.html lo llama al cambiar de sección
  window.addEventListener('hashchange',marcar);

  el.querySelectorAll('.sb-g').forEach(function(b){
    b.addEventListener('click',function(){
      var g=b.getAttribute('data-g'), caja=document.getElementById('sbg-'+g), abrir=caja.hidden;
      el.querySelectorAll('.sb-g').forEach(function(o){   // al abrir uno se cierra el anterior
        var este=o===b&&abrir;
        document.getElementById('sbg-'+o.getAttribute('data-g')).hidden=!este;
        o.setAttribute('aria-expanded',String(este));
      });
      try{ localStorage.setItem(KEY,abrir?g:''); }catch(e){}
    });
  });

  if(window.supabase){
    var HUB={url:"https://xqhyemccbwmzxqzkrtwa.supabase.co",key:"sb_publishable_OOHT_QlNmec_NabERLw5YQ_DexGMwvc"};
    var c=supabase.createClient(HUB.url,HUB.key);
    c.auth.getSession().then(function(r){
      var s=r.data.session; if(!s){ location.href='index.html'; return; }
      var mail=String(s.user.email||'').toLowerCase();
      el.querySelectorAll('a[data-mails]').forEach(function(a){ if(a.getAttribute('data-mails').split(' ').indexOf(mail)>-1) a.hidden=false; });
      c.from('usuarios').select('nombre').eq('id',s.user.id).maybeSingle().then(function(u){
        var n=(u.data&&u.data.nombre)?u.data.nombre:'Fernando';
        var f=n.split(/\s+/)[0];
        document.getElementById('dname').textContent=f;
        document.getElementById('dav').textContent=(n.trim()[0]||'F').toUpperCase();
        var g=document.getElementById('dgreet'); if(g) g.textContent='Buen día, '+f;
      });
      var lo=document.getElementById('dlogout'); if(lo) lo.onclick=function(){ if(confirm('¿Cerrar sesión?')){ c.auth.signOut().finally(function(){location.href='index.html';}); } };
    });
  }
})();
