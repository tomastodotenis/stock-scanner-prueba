import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';
import { prepararStock } from './stock-falso.mjs';

test('Escanear entrada: suma lo escaneado (1 o la cantidad puesta), asigna el sector activo y manda solo la diferencia', async () => {
  const { page, errores, cerrar } = await abrirApp();
  try {
    await page.evaluate(prepararStock);
    const r = await page.evaluate(async () => {
      setModo('entrada');
      await processCode('A');
      sectorActivo = 's2'; document.getElementById('scanQty').value = '3';
      await processCode('N');
      return { ...(await __foto()), cantidad: document.getElementById('scanQty').value };
    });
    assert.deepEqual(r.app, { a: { A: 6, B: 1, C: 2, N: 3 }, b: { A: 2 } });
    assert.deepEqual(r.base, r.app);
    assert.deepEqual(r.escrituras, [
      { dep: 'dep_a', stock: { A: { inc: 1 } } },
      { dep: 'dep_a', stock: { N: { inc: 3 } }, sectorMap: { N: 's2' } },
    ]);
    assert.deepEqual(r.movs.map(m => [m.tipo, m.canonicalKey, m.qty, m.depositoId]), [['entrada', 'A', 1, 'dep_a'], ['entrada', 'N', 3, 'dep_a']]);
    assert.equal(r.cantidad, '1', 'la cantidad vuelve a 1 para no repetirla sin querer');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Escanear salida: resta, llega a 0 y nunca descuenta más de lo que hay', async () => {
  const { page, errores, cerrar } = await abrirApp();
  try {
    await page.evaluate(prepararStock);
    const r = await page.evaluate(async () => {
      const cant = n => { document.getElementById('scanQty').value = String(n); };
      setModo('salida');
      cant(3); await processCode('A');  // 5 → 2
      await processCode('B');           // 1 → 0
      await processCode('B');           // ya no hay: no hace nada
      cant(3); await processCode('C');  // hay 2, pide 3: no hace nada
      return __foto();
    });
    assert.deepEqual(r.app, { a: { A: 2, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.base, { a: { A: 2, B: 0, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.escrituras, [
      { dep: 'dep_a', stock: { A: { inc: -3 } } },
      { dep: 'dep_a', stock: { B: { inc: -1 } } },
    ], 'los dos escaneos rechazados no escriben nada');
    assert.deepEqual(r.movs.map(m => [m.tipo, m.canonicalKey, m.qty]), [['salida', 'A', 3], ['salida', 'B', 1]]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Escanear único: cambia solo el sector, el stock no se toca', async () => {
  const { page, errores, cerrar } = await abrirApp();
  try {
    await page.evaluate(prepararStock);
    const r = await page.evaluate(async () => {
      setModo('unico');
      await processCode('B');            // 1 unidad: va directo
      const directo = (await __foto()).escrituras.length;
      await processCode('A');            // 5 unidades: pregunta y no escribe
      const pregunta = (await __foto()).escrituras.length;
      enviarAUnicoIgual();
      return { ...(await __foto()), directo, pregunta };
    });
    assert.deepEqual([r.directo, r.pregunta], [1, 1], 'con más de una unidad no se mueve hasta confirmar');
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.base, r.app);
    assert.deepEqual(r.escrituras, [{ dep: 'dep_a', sectorMap: { B: 'u1' } }, { dep: 'dep_a', sectorMap: { A: 'u1' } }]);
    assert.deepEqual(r.movs, []);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
