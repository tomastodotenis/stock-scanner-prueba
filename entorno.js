// Entorno de PRUEBA: la misma app, pero conectada a otra base de datos con datos de ejemplo,
// para probar cambios sin tocar lo que usa el equipo.
//
//  · Para entrar:  https://tomastodotenis.github.io/stock-scanner/?entorno=prueba
//  · Para volver:  https://tomastodotenis.github.io/stock-scanner/?entorno=real
//
// Para activarlo hay que crear un segundo proyecto de Firebase y pegar acá su configuración
// (ver tools/README-entorno-prueba.md). Mientras FIREBASE_PRUEBA sea null, la app siempre usa los datos reales.
window.FIREBASE_PRUEBA = {
  apiKey: "AIzaSyDCaYr6zL68EI_E0z0FQ7xBtHhZganBm-4",
  authDomain: "stock-scanner-prueba.firebaseapp.com",
  projectId: "stock-scanner-prueba",
  storageBucket: "stock-scanner-prueba.firebasestorage.app",
  messagingSenderId: "838619977788",
  appId: "1:838619977788:web:657110e3a4757251b2cb39"
};
window.FORZAR_PRUEBA = true; // solo true en la copia "stock-scanner-prueba": ahí la app SIEMPRE usa la base de prueba
/* Ejemplo de cómo queda cuando esté creado:
window.FIREBASE_PRUEBA = {
  apiKey: "...", authDomain: "stock-scanner-prueba.firebaseapp.com", projectId: "stock-scanner-prueba",
  storageBucket: "stock-scanner-prueba.firebasestorage.app", messagingSenderId: "...", appId: "..."
};
*/
(function () {
  let pedido = false;
  try {
    const q = new URLSearchParams(location.search).get('entorno');
    if (q === 'prueba') localStorage.setItem('ss_entorno', 'prueba');
    if (q === 'real') localStorage.removeItem('ss_entorno');
    pedido = localStorage.getItem('ss_entorno') === 'prueba';
  } catch (e) {}
  if (window.FORZAR_PRUEBA === true) pedido = true;
  window.ENTORNO_PRUEBA = pedido && !!window.FIREBASE_PRUEBA;
  const sinConfig = pedido && !window.FIREBASE_PRUEBA;

  // Aviso de "entorno de prueba" chico, para no robar lugar: una franja fina arriba y una etiqueta en la esquina.
  // Tocando la etiqueta se ve el aviso completo unos segundos.
  document.addEventListener('DOMContentLoaded', () => {
    if (!window.ENTORNO_PRUEBA && !sinConfig) return;
    const rayas = sinConfig ? '#ff3b30,#ff3b30 8px,#fff 8px,#fff 16px' : '#ffd400,#ffd400 8px,#000 8px,#000 16px';
    const franja = document.createElement('div');
    franja.id = 'entornoFranja';
    franja.style.cssText = `position:fixed;left:0;right:0;top:0;height:3px;z-index:100000;pointer-events:none;background:repeating-linear-gradient(45deg,${rayas});`;
    const completo = window.ENTORNO_PRUEBA
      ? '🧪 ENTORNO DE PRUEBA · datos de ejemplo · no se envía nada a Mercado Libre' + (window.FORZAR_PRUEBA ? '' : ' · ?entorno=real para volver')
      : '⚠ Pediste el entorno de prueba pero todavía no está configurado: estás usando los datos REALES';
    const corto = window.ENTORNO_PRUEBA ? '🧪 PRUEBA' : '⚠ REAL';
    const b = document.createElement('div');
    b.id = 'entornoAviso';
    b.title = completo;
    b.textContent = corto;
    b.style.cssText = 'position:fixed;left:6px;bottom:calc(6px + env(safe-area-inset-bottom, 0px));z-index:100000;padding:3px 8px;border-radius:999px;font:800 .62rem system-ui,sans-serif;letter-spacing:.03em;color:#000;background:' + (sinConfig ? '#ff8a80' : '#ffd400') + ';border:1.5px solid #000;opacity:.85;cursor:pointer;max-width:calc(100vw - 12px);box-shadow:0 1px 4px rgba(0,0,0,.25);';
    let t = null;
    b.addEventListener('click', () => {
      const abierto = b.textContent !== corto;
      clearTimeout(t);
      b.textContent = abierto ? corto : completo;
      b.style.borderRadius = abierto ? '999px' : '10px';
      if (!abierto) t = setTimeout(() => { b.textContent = corto; b.style.borderRadius = '999px'; }, 5000);
    });
    document.body.appendChild(franja);
    document.body.appendChild(b);
  });

  // En prueba, al servidor de Mercado Libre (meli-proxy) solo pueden salir estas consultas, pedidas con GET.
  // Todo lo demás se bloquea: cualquier POST y cualquier otro GET (/stock/push y /completo/reset escriben aunque sean GET).
  // Así un stock de prueba nunca se manda a publicaciones reales. Una ruta nueva queda bloqueada hasta agregarla acá.
  const MELI_PERMITIDAS = ['/status', '/stock/consultar', '/fotos/sku', '/items/fotos', '/etiquetas', '/envios/despacho',
    '/ordenes/pendientes-imprimir', '/preguntas/app', '/preguntas/app/anteriores', '/completo/exportar'];
  if (window.ENTORNO_PRUEBA) {
    const real = window.fetch.bind(window);
    window.fetch = (url, opts) => {
      const u = String(url && url.url || url), m = String((opts && opts.method) || (url && url.method) || 'GET').toUpperCase();
      if (u.toLowerCase().includes('meli-proxy')) {
        let ruta = '';
        try { ruta = new URL(u, location.href).pathname; } catch (e) {}
        if (m !== 'GET' || !MELI_PERMITIDAS.includes(ruta)) { // ruta exacta: /preguntas/app no habilita /preguntas/app/eliminar
          return Promise.resolve(new Response(JSON.stringify({ error: 'Bloqueado: estás en el entorno de prueba' }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
        }
      }
      return real(url, opts);
    };

    // Las páginas del meli-proxy que se abren en otra pestaña no pasan por fetch: se bloquean acá, todas.
    const esMeli = u => { try { return new URL(String(u), location.href).hostname.includes('meli-proxy'); } catch (e) { return false; } };
    const avisar = () => { try { window.showToast('🧪 Bloqueado en Prueba', 'err'); } catch (e) {} };

    // 1) Los botones que abren una pestaña vacía y recién después le ponen la dirección: avisan sin abrir nada.
    const taparBotones = () => ['meliAuthStart', 'meliAbrirConSesion'].forEach(f => { if (window[f]) window[f] = async () => avisar(); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', taparBotones); else taparBotones();

    // 2) window.open. Una pestaña vacía se abre igual (se usa para imprimir, facturas, publicaciones…), pero si después
    //    se la quiere llevar al meli-proxy se cierra sin cargar nada.
    const vigilada = w => {
      const ir = (u, seguir) => { if (!esMeli(u)) { seguir(); return; } w.close(); avisar(); };
      const leer = (o, k) => (typeof o[k] === 'function' ? o[k].bind(o) : o[k]);
      const loc = new Proxy({}, {
        get: (_, k) => (k === 'assign' || k === 'replace' ? u => ir(u, () => w.location[k](u)) : leer(w.location, k)),
        set: (_, k, v) => { if (k === 'href') ir(v, () => { w.location.href = v; }); else w.location[k] = v; return true; },
      });
      return new Proxy({}, {
        get: (_, k) => (k === 'location' ? loc : leer(w, k)),
        set: (_, k, v) => { if (k === 'location') ir(v, () => { w.location = v; }); else w[k] = v; return true; },
      });
    };
    const abrir = window.open.bind(window);
    window.open = (url, ...resto) => {
      if (url && esMeli(url)) { avisar(); return { closed: true, close() {}, focus() {}, location: {} }; }
      const w = abrir(url, ...resto);
      return w && (!url || url === 'about:blank') ? vigilada(w) : w;
    };

    // 3) Links, con clic común o con la rueda del mouse.
    const frenarLink = e => {
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (a && esMeli(a.href)) { e.preventDefault(); e.stopImmediatePropagation(); avisar(); }
    };
    document.addEventListener('click', frenarLink, true);
    document.addEventListener('auxclick', frenarLink, true);
  }
})();
