// ============================================================
//  Quién ve el panel de Dirección SOLO PARA MIRAR (01/12/2026)
//  Pedido del usuario: "todo lo que se creó en el panel de Fernando Malanca replicalo en el
//  panel de Sebastián, más que nada a modo de lectura". Sebastián (analista de datos) tiene el
//  rol equipo_admin, que también usan Andrea, Laura y Kathy: por eso va por MAIL y no por rol.
//  Las funciones de Dirección lo dejan leer como si fuera Dirección y le rechazan todo lo que
//  modifique (aprobar reportes, reenviar, cambiar cobranzas, etc.).
//  Se ve desde equipo-panel.html (bloque "Dirección"). La misma lista está en la base del
//  Portal (función mira_direccion(), lectura de presupuestos y crm_acciones) y en el navegador
//  (assets/embed-panel.js): si se suma alguien, sumarlo en los tres lugares.
//  (El "_" evita que Netlify lo publique como función.)
// ============================================================

const MAILS_MIRA_DIRECCION = ['sbertoldi@grandbar.com.ar'];

const miraDireccion = email => MAILS_MIRA_DIRECCION.includes(String(email || '').trim().toLowerCase());

module.exports = { MAILS_MIRA_DIRECCION, miraDireccion };
