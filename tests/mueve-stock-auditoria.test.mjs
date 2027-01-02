import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';
import { prepararStock } from './stock-falso.mjs';

async function abrirAuditoria() {
  const app = await abrirApp();
  await app.page.evaluate(prepararStock);
  await app.page.evaluate(() => {
    isAdmin = true; iniciarAuditoria();
    window.__contar = async (dep, codigos) => { depActivo = dep; for (const c of codigos) await processAuditCode(c); };
  });
  return app;
}

test('Auditoría: contar no mueve stock; corregir un producto deja lo contado y manda la diferencia', async () => {
  const { page, errores, cerrar } = await abrirAuditoria();
  try {
    const r = await page.evaluate(async () => {
      await __contar('dep_a', ['A', 'A', 'A', 'B', 'C', 'C', 'C', 'C']); // A 5→3, B igual, C 2→4
      const contado = await __foto();
      depActivo = 'dep_b'; // se corrige Soler aunque el aparato esté en el Local
      await aplicarCorreccion('dep_a', 'A');
      await aplicarCorreccion('dep_a', 'B'); // coincide: no hace nada
      await aplicarCorreccion('dep_a', 'C');
      return { contado, final: await __foto(), dep: depActivo };
    });
    assert.deepEqual(r.contado.escrituras, [], 'contar no escribe stock');
    assert.deepEqual(r.final.app, { a: { A: 3, B: 1, C: 4 }, b: { A: 2 } });
    assert.deepEqual(r.final.base, r.final.app);
    assert.deepEqual(r.final.escrituras, [{ dep: 'dep_a', stock: { A: { inc: -2 } } }, { dep: 'dep_a', stock: { C: { inc: 2 } } }]);
    assert.deepEqual(r.final.movs.map(m => [m.tipo, m.canonicalKey, m.qtySigno + m.qty, m.ajusteDetalle, m.depositoId]),
      [['ajuste', 'A', '-2', '5 → 3', 'dep_a'], ['ajuste', 'C', '+2', '2 → 4', 'dep_a']]);
    assert.equal(r.dep, 'dep_b', 'el depósito activo no cambia');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Auditoría: "Aplicar todas" corrige cada depósito una sola vez y pone en 0 lo que no se encontró', async () => {
  const { page, errores, cerrar } = await abrirAuditoria();
  try {
    const r = await page.evaluate(async () => {
      await __contar('dep_a', ['A', 'A', 'A', 'A', 'A', 'C', 'C']); // falta B
      await __contar('dep_b', ['A', 'A', 'A']);                     // sobra 1 A
      await aplicarTodasCorrecciones();
      await aplicarTodasCorrecciones(); // ya no queda nada pendiente
      return __foto();
    });
    assert.deepEqual(r.app, { a: { A: 5, C: 2 }, b: { A: 3 } });
    assert.deepEqual(r.base, { a: { A: 5, B: 0, C: 2 }, b: { A: 3 } });
    assert.deepEqual(r.escrituras, [{ dep: 'dep_a', stock: { B: { inc: -1 } } }, { dep: 'dep_b', stock: { A: { inc: 1 } } }]);
    assert.equal(r.movs.length, 2);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Auditoría: sin permiso de administrador no se corrige nada', async () => {
  const { page, errores, cerrar } = await abrirAuditoria();
  try {
    const r = await page.evaluate(async () => {
      await __contar('dep_a', ['A']);
      isAdmin = false;
      await aplicarCorreccion('dep_a', 'A'); await aplicarTodasCorrecciones();
      return __foto();
    });
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.escrituras, []);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
