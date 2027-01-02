import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';

// Base falsa: guarda lo que se escribe y devuelve lo que se pide.
const preparar = (page, { prueba, projectId, datos }) => page.evaluate(({ prueba, projectId, datos }) => {
  window.ENTORNO_PRUEBA = prueba;
  const escritos = [];
  window.__escritos = escritos;
  window._fb = {
    auth: {}, onAuthStateChanged: () => () => {}, // la app los usa apenas ve la base (revisa cada 100 ms): sin esto, fallaba al azar
    db: { app: { options: { projectId } } },
    doc: (db, c, i) => c + '/' + i,
    getDoc: async r => ({ exists: () => r in datos, data: () => datos[r] }),
    setDoc: async (r, d, o) => { escritos.push({ r, d, o: o || null }); },
  };
  isAdmin = true; // eslint-disable-line no-undef
  catalog = { '7790001000011': { name: 'Hoka Bondi 9', sku: 'HKA-9', barcode: '7790001000011', talle: '9', canonical: '7790001000011' } }; // eslint-disable-line no-undef
  window.showToast = () => {};
  window.confirm = () => true;
  window.CopiaStock.pintar();
}, { prueba, projectId, datos });

const DATOS = {
  'config/depositos': { depositos: { dep_a: { id: 'dep_a', nombre: 'Soler' } } },
  'stock/dep_a': { stock: { '7790001000011': 2, '7790001000012': 3 }, sectorMap: { '7790001000011': 's1' } },
  'config/sectores_dep_a': { sectores: { s1: { id: 's1', nombre: '1H-PA-M1A-E1' } } },
};

test('Copiar stock: en la app real solo se puede exportar y cargar un archivo no escribe nada', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    await page.addScriptTag({ path: new URL('../copia-stock.js', import.meta.url).pathname });
    await preparar(page, { prueba: false, projectId: 'stock-scanner-d7c67', datos: DATOS });
    const r = await page.evaluate(async () => {
      const hayCargar = !!document.getElementById('csArchivo');
      const f = new File([JSON.stringify({ tipo: 'tomidoo-stock', fecha: new Date().toISOString(), docs: { 'config/depositos': {} } })], 'x.json');
      await window.CopiaStock.importar(f);
      const exp = await window.CopiaStock._test.leerTodo();
      return { hayCargar, escritos: window.__escritos.length, cat: Object.keys(exp.catalogo) };
    });
    assert.equal(r.hayCargar, false);
    assert.equal(r.escritos, 0);
    assert.deepEqual(r.cat, ['7790001000011'], 'exporta el catálogo de los productos con stock');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Copiar stock: en Prueba reemplaza el stock, los sectores y los depósitos con lo exportado', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    await page.addScriptTag({ path: new URL('../copia-stock.js', import.meta.url).pathname });
    await preparar(page, { prueba: true, projectId: 'stock-scanner-prueba', datos: DATOS });
    const r = await page.evaluate(async () => {
      const hayCargar = !!document.getElementById('csArchivo');
      // Lo que exportaría la app real
      const fbPrueba = window._fb;
      const exp = { tipo: 'tomidoo-stock', origen: 'stock-scanner-d7c67', fecha: new Date().toISOString(), docs: {} };
      for (const k of ['config/depositos', 'stock/dep_a', 'config/sectores_dep_a']) exp.docs[k] = (await fbPrueba.getDoc(k)).data();
      exp.docs['movimientos/x'] = { no: 'debe escribirse' };
      exp.catalogo = { '7790001000012': { name: 'Hoka Bondi 9', sku: 'HKA-10', barcode: '7790001000012', talle: '10', canonical: '7790001000012' } };
      const recargas = []; window.__recargar = () => recargas.push(1);
      await window.CopiaStock.importar(new File([JSON.stringify(exp)], 'stock.json'));
      return { hayCargar, escritos: window.__escritos };
    });
    assert.equal(r.hayCargar, true);
    assert.deepEqual(r.escritos.map(e => e.r).sort(), ['config/catalogo_nuevos', 'config/depositos', 'config/sectores_dep_a', 'stock/dep_a']);
    assert.ok(r.escritos.filter(e => e.r !== 'config/catalogo_nuevos').every(e => e.o === null), 'reemplaza el documento entero (sin merge)');
    const cn = r.escritos.find(e => e.r === 'config/catalogo_nuevos');
    assert.deepEqual(cn.o, { merge: true }, 'al catálogo solo le suma, no lo reemplaza');
    assert.equal(cn.d.items['7790001000012'].sku, 'HKA-10');
    assert.deepEqual(r.escritos.find(e => e.r === 'stock/dep_a').d.stock, { '7790001000011': 2, '7790001000012': 3 });
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
