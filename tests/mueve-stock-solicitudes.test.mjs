import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirApp } from './harness.mjs';
import { prepararStock } from './stock-falso.mjs';

// El Local le pide a Soler 2 de A, 2 de C y 1 de B. Se abre desde Soler, que es quien envía.
async function abrirSolicitud() {
  const app = await abrirApp();
  await app.page.evaluate(prepararStock);
  await app.page.evaluate(() => {
    const it = (key, pedido) => ({ key, nombre: 'Zapatilla ' + key, sku: 'SKU-' + key, talle: '42', pedido });
    const sol = { depPide: 'dep_b', depProvee: 'dep_a', estado: 'pendiente', creadoEn: new Date().toISOString(), items: [it('A', 2), it('C', 2), it('B', 1)] };
    __docs['solicitudes/S1'] = sol;
    solDB = { S1: { id: 'S1', ...JSON.parse(JSON.stringify(sol)) } }; solDetalleId = 'S1';
    solRenderDetalle();
    window.__enviar = async (cantidades, sector) => {
      cantidades.forEach((n, i) => { document.querySelector(`#solDetalleView .solApr[data-i="${i}"]`).value = String(n); });
      document.getElementById('solDestSec').value = sector || '';
      await solConfirmarEnvio();
      return { ...(await __foto()), estado: __docs['solicitudes/S1'].estado };
    };
  });
  return app;
}

test('Solicitud: el envío resta en quien provee, suma en quien pide y respeta los sectores', async () => {
  const { page, errores, cerrar } = await abrirSolicitud();
  try {
    const r = await page.evaluate(() => __enviar([2, 2, 0], 'l2')); // B no se envía
    assert.deepEqual(r.app, { a: { A: 3, B: 1 }, b: { A: 4, C: 2 } });
    assert.deepEqual(r.base, { a: { A: 3, B: 1, C: 0 }, b: { A: 4, C: 2 } });
    assert.deepEqual(r.sectores, { a: { A: 's1', B: 's1' }, b: { A: 'l1', C: 'l2' } }, 'A conserva sector en los dos lados; C toma el elegido');
    assert.deepEqual(r.escrituras, [
      { dep: 'dep_a', stock: { A: { inc: -2 }, C: { inc: -2 } }, sectorMap: { C: 'BORRAR' } },
      { dep: 'dep_b', stock: { A: { inc: 2 }, C: { inc: 2 } }, sectorMap: { C: 'l2' } },
    ]);
    assert.deepEqual(r.movs.map(m => [m.tipo, m.canonicalKey, m.qty, m.solicitudId]), [['traslado', 'A', 2, 'S1'], ['traslado', 'C', 2, 'S1']]);
    assert.equal(r.estado, 'parcial');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Solicitud: si se pone más de lo que hay, se envía solo lo disponible', async () => {
  const { page, errores, cerrar } = await abrirSolicitud();
  try {
    const r = await page.evaluate(() => __enviar([0, 9, 0]));
    assert.deepEqual(r.app, { a: { A: 5, B: 1 }, b: { A: 2, C: 2 } });
    assert.deepEqual(r.escrituras.map(e => [e.dep, e.stock]), [['dep_a', { C: { inc: -2 } }], ['dep_b', { C: { inc: 2 } }]]);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Solicitud: si otro aparato ya la respondió, no se vuelve a mover stock', async () => {
  const { page, errores, cerrar } = await abrirSolicitud();
  try {
    const r = await page.evaluate(() => { __docs['solicitudes/S1'].estado = 'enviada'; return __enviar([2, 2, 1]); });
    assert.deepEqual(r.app, { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } });
    assert.deepEqual(r.escrituras, []); assert.deepEqual(r.movs, []);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
