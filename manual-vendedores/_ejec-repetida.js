// ============================================================
//  Aviso de ejecución repetida (31/12/2026)
//  A Trade le llegaba la misma ejecución dos o tres veces: el vendedor la volvía a
//  cargar horas después. Antes de enviar se mira si ya cargó ESA ejecución en ESE
//  cliente en los últimos 7 días. Solo avisa, no frena: puede haber dos exhibidores
//  distintos en el mismo cliente.
//  Lo usan ejecuciones.html (vendedor y KAF) y visita.html (Evidencias en el PDV),
//  con las ejecuciones propias que ya devuelve la función (sin otro pedido).
// ============================================================
(function (g) {
  const DIAS = 7;
  const CUENTAN = { pendiente: 'está para validar', aprobada: 'ya está aprobada' }; // si pidieron rehacerla o no se aprobó, volver a cargarla es lo esperado
  const nrm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const sinCeros = v => String(v == null ? '' : v).trim().replace(/^0+/, '');

  // El cliente puede venir elegido de la lista (con código) o escrito a mano: "(05154) La Estafeta",
  // "Level 3 (9970)", "3115" o "Capitán Drinks".
  function cliente(codigo, nombre, cartera) {
    const txt = String(nombre == null ? '' : nombre).trim();
    const propio = sinCeros(codigo);
    const m = /^\(?\s*(\d{3,6})\s*\)?(?=\s|-|$)/.exec(txt) || /\(\s*(\d{3,6})\s*\)?\s*$/.exec(txt);
    const escrito = m ? sinCeros(m[1]) : '';
    const cod = propio || escrito;
    const enLista = cod && (cartera || []).find(c => sinCeros(c.codigo) === cod);
    const corto = m ? nrm(txt.replace(m[0], ' ')) : '';
    return { propio, cod, entero: nrm(txt), nombres: [nrm(txt), corto, enLista ? nrm(enLista.label) : ''].filter(x => x.length > 2 && !/^\d+$/.test(x)) };
  }
  function mismo(a, b) {
    if (a.cod && b.cod) {
      if (a.cod === b.cod) return true;
      if (a.propio && b.propio) return false;
      return a.entero.length > 2 && a.entero === b.entero; // "1884 Restaurante": el número es parte del nombre
    }
    return a.nombres.some(n => b.nombres.includes(n));
  }

  // q = { tipo_nombre, proveedor, codigo, nombre, cartera } → null o { veces, ultima }
  function buscar(mias, q) {
    if (!q || !q.tipo_nombre) return null;
    const c = cliente(q.codigo, q.nombre, q.cartera);
    if (!c.cod && !c.nombres.length) return null;
    const desde = Date.now() - DIAS * 864e5;
    const l = (Array.isArray(mias) ? mias : []).filter(e => e && CUENTAN[e.estado] && +new Date(e.created_at) >= desde
      && nrm(e.tipo_nombre) === nrm(q.tipo_nombre) && nrm(e.proveedor) === nrm(q.proveedor)
      && mismo(c, cliente(e.cliente_codigo, e.cliente_nombre, q.cartera)))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return l.length ? { veces: l.length, ultima: l[0] } : null;
  }
  function texto(r) {
    const f = new Date(r.ultima.created_at), z = { timeZone: 'America/Argentina/Mendoza' };
    const dia = f.toLocaleDateString('es-AR', Object.assign({ day: '2-digit', month: '2-digit' }, z));
    const hora = f.toLocaleTimeString('es-AR', Object.assign({ hour: '2-digit', minute: '2-digit', hour12: false }, z));
    const en = r.ultima.cliente_nombre ? ' en ' + r.ultima.cliente_nombre : '';
    return (r.veces > 1 ? 'Ya cargaste esta ejecución ' + r.veces + ' veces' + en + '. La última, el ' + dia + ' a las ' + hora + ', ' : 'Ya cargaste esta ejecución' + en + ' el ' + dia + ' a las ' + hora + ' y ')
      + CUENTAN[r.ultima.estado] + '. Si es la misma, no la mandes de nuevo. Si es otra, mandala igual.';
  }
  g.EjecRepetida = { DIAS, buscar, texto };
})(typeof window !== 'undefined' ? window : globalThis);
