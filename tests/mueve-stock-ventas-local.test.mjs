import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';
import { prepararStock } from './stock-falso.mjs';

// La caja vende desde el Local aunque el aparato tenga Soler como depósito activo.
async function abrirCaja() {
  const app = await abrirApp();
  await app.page.evaluate(prepararStock);
  await app.page.evaluate(async () => {
    vlConfig = { depId: null, sheetUrl: '', sheetToken: '', pinCajaHash: await vlHashPin('5678'), vendedores: { v1: { nombre: 'Juan', activo: true } } };
    window.__vender = async codigos => {
      for (const c of codigos) await vlScanCode(c);
      vlElegirVendedor('v1');
      await vlCerrarVenta();
      return Object.keys(vlHoyDB).pop();
    };
    window.__anular = async id => {
      vlAnular(id);
      document.getElementById('vlPinInput').value = '5678'; await vlPinOk();
    };
  });
  return app;
}

test('Ventas Local: cerrar descuenta del Local y anular devuelve lo mismo, una sola vez', async () => {
  const { page, errores, cerrar } = await abrirCaja();
  try {
    const r = await page.evaluate(async () => {
      const id = await __vender(['A']);
      const venta = await __foto();
      await __anular(id); await __foto();
      await __anular(id); // ya está anulada: no hace nada
      return { venta, final: await __foto() };
    });
    assert.deepEqual(r.venta.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 1 } }, 'Soler no se toca');
    assert.deepEqual(r.venta.base, r.venta.app);
    assert.deepEqual(r.venta.escrituras, [{ dep: 'dep_b', stock: { A: { inc: -1 } } }]);
    assert.deepEqual(r.final.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.final.base, r.final.app);
    assert.deepEqual(r.final.escrituras.slice(1), [{ dep: 'dep_b', stock: { A: { inc: 1 } } }]);
    assert.deepEqual(r.final.movs.map(m => [m.tipo, m.canonicalKey, m.qty, m.depositoId]), [['salida', 'A', 1, 'dep_b'], ['entrada', 'A', 1, 'dep_b']]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Ventas Local: si se vende más de lo que hay, descuenta y devuelve solo lo que había', async () => {
  const { page, errores, cerrar } = await abrirCaja();
  try {
    const r = await page.evaluate(async () => {
      const id = await __vender(['A', 'A', 'A', 'C']); // en el Local hay 2 de A y nada de C
      const venta = await __foto();
      await __anular(id);
      return { venta, final: await __foto() };
    });
    assert.deepEqual(r.venta.app.b, {});
    assert.deepEqual(r.venta.base.b, { A: 0 }, 'nunca queda negativo');
    assert.deepEqual(r.venta.escrituras, [{ dep: 'dep_b', stock: { A: { inc: -2 } } }]);
    assert.deepEqual(r.final.app.b, { A: 2 }, 'al anular no aparecen pares que no estaban');
    assert.deepEqual(r.final.base.b, { A: 2 });
    assert.deepEqual(r.final.escrituras.slice(1), [{ dep: 'dep_b', stock: { A: { inc: 2 } } }]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
