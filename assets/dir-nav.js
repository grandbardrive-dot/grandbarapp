// GrandBar Hub · menú lateral del Panel de Dirección (Fernando)
// 03/12/2026: pedido de Fernando, "todo lo más primordial al principio, de lo más general a lo
// más específico, usando desplegables". Desde ahora este es el ÚNICO lugar del menú: el Inicio
// (direccion.html) también lo usa, antes lo tenía escrito a mano y los dos se desparejaban
// (el Calendario CRM estaba en uno y no en el otro).
// Cada grupo se abre y se cierra; se recuerda cuáles dejó abiertos. El grupo de la pantalla
// en la que está siempre aparece abierto.
// Las secciones de Cobranzas van directo a su parte con #seccion (dir-cobranzas.html las abre).
// Las maquetas viejas (Compras, Administración, Marketing, etc.) se sacaron del menú el 23/09/2026:
// los archivos siguen en el repo, pero no se llega a ellos desde acá.
(function(){
  var I={
    inicio:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    ventas:'<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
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
      // Reporte diario (18/11/2026): unidades y clientes con compra de cada vendedor, por equipo.
      {h:'dir-reporte.html',l:'Reporte diario'},
      // Comparativo (19/11/2026): el mes contra el mismo mes del año anterior.
      {h:'dir-comparativo.html',l:'Comparativo'},
      // Diagnóstico de ventas (24/11/2026): CCC y botellas por vendedor.
      {h:'dir-diagnostico.html',l:'Diagnóstico de ventas'}
    ]},
    {g:'finanzas',l:'Finanzas y cobranzas',i:I.finanzas,items:[
      // Pagos ingresando (17/12/2026): los pagos que informan los clientes en tiempo real, antes
      // de que Tesorería los impute en el ERP. Función dir-pagos (solo lectura). Va primero porque
      // es lo que Fernando pidió ver de un vistazo.
      {h:'dir-pagos.html',l:'Pagos ingresando'},
      // Indicadores financieros (24/11/2026): plazo de cobranza y de pago a proveedores.
      {h:'dir-indicadores.html',l:'Indicadores financieros'},
      // Análisis de gastos (03/12/2026): CONFIDENCIAL, solo Fernando (además lo ven Kathy y Sebastián
      // en su panel). Se muestra recién cuando la sesión confirma el mail; lo que decide de verdad es
      // la función gastos.
      {h:'gastos.html',l:'Análisis de gastos',mails:['fmalanca@grandbar.com.ar']},
      {h:'dir-cobranzas.html#estadisticas',l:'Estadísticas de cobranza'},
      {h:'dir-cobranzas.html#clientes',l:'Clientes y deuda'},
      {h:'dir-cobranzas.html#comprobantes',l:'Supervisión de cobranzas'},
      {h:'dir-cobranzas.html#planillas',l:'Planillas de rendición'},
      {h:'dir-cobranzas.html#reclamos',l:'Reclamos'}
    ]},
    {g:'objetivos',l:'Objetivos',i:I.objetivos,items:[
      {h:'dir-presupuestos.html',l:'Presupuestos'},
      // Incentivos y Calendario CRM se abrían afuera del panel (03/12/2026): ahora van en su marco.
      {h:'dir-incentivos.html',l:'Incentivos'},
      // Resumen apertura (14/12/2026): hoja "Resumen Gerencia" del Excel de Seba. Solo Fernando
      // en este menú; lo que decide de verdad es la función apertura-resumen.
      {h:'dir-apertura.html',l:'Resumen apertura',mails:['fmalanca@grandbar.com.ar']}
    ]},
    {g:'seguimiento',l:'Reportes y seguimiento',i:I.seguimiento,items:[
      {h:'reportes.html',l:'Reportes'},
      {h:'dir-calendario.html',l:'Calendario CRM'},
      // Procesos (16/12/2026): cumplimiento diario del equipo administrativo (Agente de Procesos),
      // KPIs e historial por persona con calendario y detalle del día (facturas, NC, ventas).
      {h:'procesos-direccion.html',l:'Procesos'},
      // Sara (22/12/2026): lo que la asistente "Sara" va aprendiendo del trabajo de cada persona,
      // charlando (perfil, tareas descubiertas, conocimiento). Solo Dirección. Page entrevistador-dir.
      {h:'entrevistador-dir.html',l:'Perfiles del equipo (Sara)'}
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

  // Qué grupos quedaron abiertos (la primera vez, solo Ventas).
  var KEY='gb_dirnav_abiertos', abiertos;
  try{ abiertos=JSON.parse(localStorage.getItem(KEY)); }catch(e){}
  if(!Array.isArray(abiertos)) abiertos=['ventas'];

  var st=document.createElement('style');
  st.textContent=
    '.sb-nav .sb-g{display:flex;align-items:center;gap:11px;width:100%;margin-top:8px;padding:8px 11px;border:0;border-radius:9px;background:none;color:#b8c7cf;font:inherit;font-size:13px;font-weight:600;text-align:left;cursor:pointer}'
   +'.sb-nav .sb-g:hover{background:var(--navy-2,#12303f);color:#fff}'
   +'.sb-nav .sb-g .chev{margin-left:auto;width:14px;height:14px;transition:transform .15s}'
   +'.sb-nav .sb-g[aria-expanded="false"] .chev{transform:rotate(-90deg)}'
   +'.sb-nav .sb-gi{display:flex;flex-direction:column;gap:2px;margin-top:2px}'
   +'.sb-nav .sb-gi[hidden],.sb-nav a[hidden]{display:none}'
   +'.sb-nav .sb-gi a{padding:7px 11px 7px 39px;font-size:12.5px}'
   +'.sb-nav > a + .sb-g{margin-top:10px}';
  document.head.appendChild(st);

  var link=function(it,sub){return '<a href="'+it.h+'" data-h="'+it.h+'"'+(it.mails?' data-mails="'+it.mails.join(' ')+'" hidden':'')+'>'+(sub?'':svg(it.i)+' ')+it.l+'</a>';};
  var nav=MENU.map(function(it){
    if(!it.g) return link(it,false);
    var abierto=delGrupo(it)||abiertos.indexOf(it.g)>-1;
    return '<button type="button" class="sb-g" data-g="'+it.g+'" aria-expanded="'+abierto+'">'+svg(it.i)+' '+it.l+svg(CHEV,'chev')+'</button>'
      +'<div class="sb-gi" id="sbg-'+it.g+'"'+(abierto?'':' hidden')+'>'+it.items.map(function(s){return link(s,true);}).join('')+'</div>';
  }).join('');

  el.innerHTML='<div class="sb-logo"><img src="/assets/logo-grandbar-claro.png" alt="GrandBar Distribuciones"></div>'
    +'<nav class="sb-nav">'+nav+'</nav>'
    +'<div class="sb-foot"><div class="sb-me" id="dlogout" title="Cerrar sesión"><div class="av" id="dav">F</div><div><div class="t" id="dname">Fernando</div><div class="s">Director</div></div></div></div>';

  // La pantalla en la que está, en dorado. En Cobranzas cuenta también la sección (#).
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
      caja.hidden=!abrir; b.setAttribute('aria-expanded',String(abrir));
      abiertos=abiertos.filter(function(x){return x!==g;}); if(abrir) abiertos.push(g);
      try{ localStorage.setItem(KEY,JSON.stringify(abiertos)); }catch(e){}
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
