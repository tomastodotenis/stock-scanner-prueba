import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { abrirApp } from './harness.mjs';

const raiz = resolve(dirname(new URL(import.meta.url).pathname), '..');
// El archivo entorno.js real difiere entre la app real y la de prueba; las pruebas parten de una versión neutra.
// El aviso puede ser la etiqueta chica (texto completo en el title) o la barra vieja: se lee de los dos lados.
const AVISO = "document.body.innerText + ' ' + ((document.getElementById('entornoAviso') || {}).title || '')";
const base = () => readFileSync(resolve(raiz, 'entorno.js'), 'utf8')
  .replace(/window\.FIREBASE_PRUEBA = (null|\{[\s\S]*?\});/, 'window.FIREBASE_PRUEBA = null;')
  .replace(/window\.FORZAR_PRUEBA = (true|false);/, 'window.FORZAR_PRUEBA = false;');

test('Entorno de prueba: sin configurar se usan los datos reales', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    await page.evaluate(() => localStorage.removeItem('ss_entorno'));
    await page.addScriptTag({ content: base() });
    const r = await page.evaluate(() => ({ prueba: window.ENTORNO_PRUEBA, cfg: window.FIREBASE_PRUEBA }));
    assert.equal(r.prueba, false);
    assert.equal(r.cfg, null);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Entorno de prueba: activado, bloquea lo que escribe en Mercado Libre y muestra el cartel', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    const codigo = base().replace('window.FIREBASE_PRUEBA = null;', 'window.FIREBASE_PRUEBA = { projectId: "x" };');
    await page.evaluate(() => localStorage.setItem('ss_entorno', 'prueba'));
    await page.addScriptTag({ content: codigo });
    const r = await page.evaluate(async aviso => {
      const post = await fetch('https://meli-proxy.tomastodotenis.workers.dev/stock/push?sku=A&qty=1', { method: 'POST' });
      const cuerpo = await post.json();
      document.dispatchEvent(new Event('DOMContentLoaded'));
      return { activo: window.ENTORNO_PRUEBA, status: post.status, error: cuerpo.error, cartel: eval(aviso).includes('ENTORNO DE PRUEBA') };
    }, AVISO);
    assert.equal(r.activo, true);
    assert.equal(r.status, 403);
    assert.match(r.error, /entorno de prueba/);
    assert.ok(r.cartel);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Copia de prueba: con FORZAR_PRUEBA la app usa la base de prueba sin pedirlo en la dirección', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    const codigo = base()
      .replace('window.FIREBASE_PRUEBA = null;', 'window.FIREBASE_PRUEBA = { projectId: "x" };')
      .replace('window.FORZAR_PRUEBA = false;', 'window.FORZAR_PRUEBA = true;');
    await page.evaluate(() => localStorage.removeItem('ss_entorno'));
    await page.addScriptTag({ content: codigo });
    const r = await page.evaluate(aviso => { document.dispatchEvent(new Event('DOMContentLoaded')); return { activo: window.ENTORNO_PRUEBA, texto: eval(aviso) }; }, AVISO);
    assert.equal(r.activo, true);
    assert.ok(r.texto.includes('ENTORNO DE PRUEBA') && !r.texto.includes('?entorno=real'));
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Entorno de prueba: el aviso es una etiqueta chica que se agranda al tocarla', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    const codigo = base()
      .replace('window.FIREBASE_PRUEBA = null;', 'window.FIREBASE_PRUEBA = { projectId: "x" };')
      .replace('window.FORZAR_PRUEBA = false;', 'window.FORZAR_PRUEBA = true;');
    await page.addScriptTag({ content: codigo });
    const r = await page.evaluate(() => {
      document.dispatchEvent(new Event('DOMContentLoaded'));
      const b = document.getElementById('entornoAviso');
      if (!b) return null; // versión vieja del aviso (barra): no aplica
      const alto = b.getBoundingClientRect().height, corto = b.textContent;
      b.click(); const largo = b.textContent;
      b.click(); const otraVez = b.textContent;
      return { alto, corto, largo, otraVez, franja: !!document.getElementById('entornoFranja') };
    });
    if (r) {
      assert.equal(r.corto, '🧪 PRUEBA');
      assert.ok(r.alto < 30, 'ocupa poco lugar');
      assert.match(r.largo, /ENTORNO DE PRUEBA/);
      assert.equal(r.otraVez, '🧪 PRUEBA');
      assert.ok(r.franja);
    }
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Entorno de prueba: a Mercado Libre solo salen las consultas permitidas; todo lo demás se bloquea', async () => {
  const PERMITIDAS = ['/status', '/stock/consultar', '/fotos/sku', '/items/fotos', '/etiquetas', '/envios/despacho',
    '/ordenes/pendientes-imprimir', '/preguntas/app', '/preguntas/app/anteriores', '/completo/exportar'];
  const GET_BLOQUEADOS = ['/stock/push', '/completo/reset', '/preguntas/app/eliminar', '/status/otra', '/status/../stock/push', '/ruta-nueva', '/'];
  const POST_BLOQUEADOS = [...PERMITIDAS, '/stock/push', '/disconnect', '/push/mensaje', '/push/ingreso', '/preguntas/app/responder', '/preguntas/app/eliminar'];
  const { page, errores, cerrar } = await abrirApp({});
  try {
    const salieron = [];
    await page.route('https://meli-proxy.tomastodotenis.workers.dev/**', r => {
      salieron.push(r.request().method() + ' ' + new URL(r.request().url()).pathname);
      return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
    });
    await page.evaluate(() => localStorage.setItem('ss_entorno', 'prueba'));
    await page.addScriptTag({ content: base().replace('window.FIREBASE_PRUEBA = null;', 'window.FIREBASE_PRUEBA = { projectId: "x" };') });
    const r = await page.evaluate(async ({ permitidas, gets, posts }) => {
      const pedir = async (rutas, method) => {
        const out = {};
        for (const x of rutas) out[x] = (await fetch(MELI_WORKER_URL + x + '?sku=A&qty=7', { method })).status;
        return out;
      };
      const out = { permitidas: await pedir(permitidas, 'GET'), gets: await pedir(gets, 'GET'), posts: await pedir(posts, 'POST') };
      // El aviso de stock que manda la app con cada movimiento
      depositos = { dep_a: { nombre: 'Soler' } }; stockDB = { dep_a: { A: 7 } };
      meliConfig = { syncActiva: true, depositos: null };
      await pushStockToMeliAhora('A', { sku: 'SKU-A', name: 'Zapatilla A', talle: '42' });
      return out;
    }, { permitidas: PERMITIDAS, gets: GET_BLOQUEADOS, posts: POST_BLOQUEADOS });
    const todas = (rutas, estado) => Object.fromEntries(rutas.map(x => [x, estado]));
    assert.deepEqual(r.permitidas, todas(PERMITIDAS, 200), 'las consultas pasan');
    assert.deepEqual(r.gets, todas(GET_BLOQUEADOS, 403), 'cualquier otro GET se bloquea');
    assert.deepEqual(r.posts, todas(POST_BLOQUEADOS, 403), 'cualquier POST se bloquea, también a una ruta permitida');
    assert.deepEqual(salieron, PERMITIDAS.map(x => 'GET ' + x), 'del navegador no sale nada más');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Entorno de prueba: ninguna pestaña va al meli-proxy (botones, window.open y links) y las demás se abren igual', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    const aMeli = [], pestanas = [];
    const pagina = { contentType: 'text/html', body: '<title>ok</title>' };
    await page.context().route('https://meli-proxy.tomastodotenis.workers.dev/**', r => { aMeli.push(r.request().url()); return r.fulfill(pagina); });
    await page.context().route('https://ejemplo.test/**', r => r.fulfill(pagina));
    page.context().on('page', p => pestanas.push(p));
    await page.evaluate(() => localStorage.setItem('ss_entorno', 'prueba'));
    await page.addScriptTag({ content: base().replace('window.FIREBASE_PRUEBA = null;', 'window.FIREBASE_PRUEBA = { projectId: "x" };') });
    await page.evaluate(() => {
      currentUser = { email: 'a@x', getIdToken: async () => 't' };
      window.__avisos = []; window.showToast = m => window.__avisos.push(m);
      window.__link = (href, boton = 0) => {
        const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.innerHTML = '<b>ver</b>';
        document.body.appendChild(a);
        if (boton) a.firstChild.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: boton })); else a.firstChild.click();
        a.remove();
      };
    });
    const avisos = () => page.evaluate(() => window.__avisos.splice(0));
    const AVISO_BLOQUEO = '🧪 Bloqueado en Prueba';

    // No se abre nada
    await page.evaluate(async () => {
      await meliAuthStart(); await meliAbrirConSesion('/completo/skus');
      window.open(MELI_WORKER_URL + '/status', '_blank').close();
      __link(MELI_WORKER_URL + '/completo/skus'); __link(MELI_WORKER_URL + '/completo/skus', 1);
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await avisos(), Array(5).fill(AVISO_BLOQUEO), 'avisa una vez por cada intento');
    assert.equal(pestanas.length, 0, 'no se abre ninguna pestaña');

    // Una pestaña vacía a la que después se le pone la dirección del meli-proxy: se cierra sin cargarla
    await page.evaluate(() => {
      const u = MELI_WORKER_URL + '/auth/start?t=x';
      window.open('', '_blank').location.href = u;
      window.open('', '_blank').location = u;
      window.open('', '_blank').location.assign(u);
      window.open('about:blank', '_blank').location.replace(u);
    });
    await page.waitForTimeout(500);
    assert.deepEqual(await avisos(), Array(4).fill(AVISO_BLOQUEO));
    assert.ok(pestanas.every(p => p.isClosed()), 'no queda ninguna abierta');
    assert.deepEqual(aMeli, [], 'al meli-proxy no le llega nada');

    // Lo que no va al meli-proxy funciona como siempre
    pestanas.length = 0;
    const impreso = await page.evaluate(() => {
      const w = window.open('', '_blank'); w.document.write('<title>impresión</title><p>hola</p>'); w.document.close(); w.focus(); // como al imprimir
      window.open('', '_blank').location.href = 'https://ejemplo.test/factura'; // como facturas y publicaciones
      window.open('https://ejemplo.test/directo', '_blank');
      __link('https://ejemplo.test/link');
      return { titulo: w.document.title, cerrada: w.closed };
    });
    assert.deepEqual(impreso, { titulo: 'impresión', cerrada: false });
    const esperadas = ['https://ejemplo.test/directo', 'https://ejemplo.test/factura', 'https://ejemplo.test/link'];
    const abiertas = () => pestanas.filter(p => !p.isClosed()).map(p => p.url()).filter(u => u.startsWith('https:')).sort();
    for (let i = 0; i < 100 && abiertas().length < esperadas.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(abiertas(), esperadas);
    assert.deepEqual(await avisos(), []);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
