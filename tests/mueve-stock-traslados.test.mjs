import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';
import { prepararStock } from './stock-falso.mjs';

// Abre la app y deja lista __trasladar(), que hace el traslado con los mismos pasos que la pantalla.
async function abrirTraslados() {
  const app = await abrirApp();
  await app.page.evaluate(prepararStock);
  await app.page.evaluate(() => {
    window.__trasladar = async ({ tipo, codigos, todoElSector, destinoDep, destinoSec }) => {
      setTipoTraslado(tipo);
      document.getElementById('tResp').value = 'EMP-1'; confirmarResp();
      setOrigenDep('dep_a'); setOrigen('s1');
      if (todoElSector) tTraerTodoSector();
      for (const c of codigos || []) await processTScan(c);
      if (tipo === 'externo') setDestinoDep(destinoDep);
      setDestino(destinoSec);
      await confirmarTraslado();
      return __foto();
    };
  });
  return app;
}
const suma = o => Object.values(o).reduce((t, n) => t + n, 0);

test('Traslado interno: cambia el sector y el stock queda igual', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'interno', codigos: ['C', 'C'], destinoSec: 's2' }));
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.base, r.app);
    assert.deepEqual(r.sectores.a, { A: 's1', B: 's1', C: 's2' });
    assert.deepEqual(r.escrituras, [{ dep: 'dep_a', sectorMap: { C: 's2' } }], 'no se manda ninguna diferencia de stock');
    assert.deepEqual(r.movs.map(m => [m.tipo, m.canonicalKey, m.qty, m.motivo, m.usuario]), [['traslado', 'C', 2, 'Traslado interno', 'Ana']]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado interno de todo el sector: mueve todos los productos sin cambiar el stock', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'interno', todoElSector: true, destinoSec: 's2' }));
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.base, r.app);
    assert.deepEqual(r.escrituras, [{ dep: 'dep_a', sectorMap: { A: 's2', B: 's2', C: 's2' } }]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado entre depósitos completo: lo que sale de uno entra en el otro', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'externo', codigos: ['C', 'B', 'C'], destinoDep: 'dep_b', destinoSec: 'l2' }));
    assert.deepEqual(r.app, { a: { A: 5 }, b: { A: 2, B: 1, C: 2 } });
    assert.deepEqual(r.base, { a: { A: 5, B: 0, C: 0 }, b: { A: 2, B: 1, C: 2 } });
    assert.deepEqual(r.sectores, { a: { A: 's1' }, b: { A: 'l1', B: 'l2', C: 'l2' } });
    assert.deepEqual(r.escrituras, [
      { dep: 'dep_a', stock: { B: { inc: -1 }, C: { inc: -2 } }, sectorMap: { B: 'BORRAR', C: 'BORRAR' } },
      { dep: 'dep_b', stock: { B: { inc: 1 }, C: { inc: 2 } }, sectorMap: { B: 'l2', C: 'l2' } },
    ]);
    assert.deepEqual(r.movs.map(m => [m.tipo, m.canonicalKey, m.qty, m.esExterno]), [['traslado', 'C', 2, true], ['traslado', 'B', 1, true]]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado entre depósitos parcial: resta y suma solo lo escaneado', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'externo', codigos: ['A', 'A'], destinoDep: 'dep_b', destinoSec: 'l2' }));
    assert.deepEqual(r.app, { a: { A: 3, B: 1, C: 2 }, b: { A: 4 } });
    assert.deepEqual(r.base, r.app);
    assert.deepEqual(r.escrituras.map(e => [e.dep, e.stock]), [['dep_a', { A: { inc: -2 } }], ['dep_b', { A: { inc: 2 } }]]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: un producto que no está en el sector de origen no se agrega ni mueve nada', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'externo', codigos: ['N'], destinoDep: 'dep_b', destinoSec: 'l2' }));
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.escrituras, []); assert.deepEqual(r.movs, []);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: escanear más pares de los que hay no crea stock (entre depósitos e interno)', async () => {
  for (const [tipo, destinoDep, destinoSec] of [['externo', 'dep_b', 'l2'], ['interno', 'dep_a', 's2']]) {
    const { page, errores, cerrar } = await abrirTraslados();
    try {
      const r = await page.evaluate(o => __trasladar(o), { tipo, codigos: ['C', 'C', 'C'], destinoDep, destinoSec }); // hay 2
      assert.equal(suma(r.base.a) + suma(r.base.b), 10, tipo + ': el total era 10 y sigue en 10');
      assert.deepEqual(r.movs.map(m => [m.canonicalKey, m.qty]), [['C', 2]], 'el tercer escaneo no se agrega');
      assert.deepEqual(r.escrituras.map(e => e.stock), tipo === 'externo' ? [{ C: { inc: -2 } }, { C: { inc: 2 } }] : [undefined]);
      assert.deepEqual(errores, []);
    } finally { await cerrar(); }
  }
});

test('Traslado parcial entre depósitos: lo que queda en el origen conserva su sector', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(() => __trasladar({ tipo: 'externo', codigos: ['A', 'A'], destinoDep: 'dep_b', destinoSec: 'l2' }));
    assert.deepEqual(r.sectores, { a: { A: 's1', B: 's1', C: 's1' }, b: { A: 'l2' } }, 'quedan 3 unidades de A en el Rack 1');
    assert.deepEqual(r.escrituras, [{ dep: 'dep_a', stock: { A: { inc: -2 } } }, { dep: 'dep_b', stock: { A: { inc: 2 } }, sectorMap: { A: 'l2' } }]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: si el stock bajó después de escanear, avisa y no mueve nada', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(async () => {
      const original = window.setDestino; // justo antes de confirmar entra una venta: C 2→1
      window.setDestino = id => { original(id); __docs['stock/dep_a'].stock.C = 1; aplicarStockServidor('dep_a', JSON.parse(JSON.stringify(__docs['stock/dep_a']))); };
      const f = await __trasladar({ tipo: 'externo', codigos: ['B', 'C', 'C'], destinoDep: 'dep_b', destinoSec: 'l2' });
      return { ...f, lista: traslado.productos.length };
    });
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 1 }, b: { A: 2 } });
    assert.deepEqual(r.escrituras, []); assert.deepEqual(r.movs, []);
    assert.equal(r.lista, 2, 'la lista queda para corregirla');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: si el stock baja mientras se confirma, entra en el destino solo lo que salió del origen', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    const r = await page.evaluate(async () => {
      const registrar = _fb.addDoc; let vendido = false;
      _fb.addDoc = async (...x) => { // mientras se registra B entra una venta: C 2→1
        if (!vendido) { vendido = true; __docs['stock/dep_a'].stock.C = 1; aplicarStockServidor('dep_a', JSON.parse(JSON.stringify(__docs['stock/dep_a']))); }
        return registrar(...x);
      };
      return __trasladar({ tipo: 'externo', codigos: ['B', 'C', 'C'], destinoDep: 'dep_b', destinoSec: 'l2' });
    });
    assert.deepEqual(r.app, { a: { A: 5 }, b: { A: 2, B: 1, C: 1 } });
    assert.deepEqual(r.base, { a: { A: 5, B: 0, C: 0 }, b: { A: 2, B: 1, C: 1 } });
    assert.deepEqual(r.movs.map(m => [m.canonicalKey, m.qty]), [['B', 1], ['C', 1]], 'el historial dice lo que se movió de verdad');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
