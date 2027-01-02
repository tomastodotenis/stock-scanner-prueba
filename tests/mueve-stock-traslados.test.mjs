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
      const transaccion = _fb.runTransaction;
      _fb.runTransaction = (...x) => { // justo antes de guardar entra una venta que este aparato todavía no vio: C 2→1
        __docs['stock/dep_a'].stock.C = 1;
        return transaccion(...x);
      };
      return __trasladar({ tipo: 'externo', codigos: ['B', 'C', 'C'], destinoDep: 'dep_b', destinoSec: 'l2' });
    });
    assert.deepEqual(r.app, { a: { A: 5 }, b: { A: 2, B: 1, C: 1 } });
    assert.deepEqual(r.base, { a: { A: 5, B: 0, C: 0 }, b: { A: 2, B: 1, C: 1 } });
    assert.deepEqual(r.movs.map(m => [m.canonicalKey, m.qty]), [['B', 1], ['C', 1]], 'el historial dice lo que se movió de verdad');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

// Arma el traslado de 2 C y 1 B de Soler al Local y lo deja listo para confirmar, sin confirmarlo.
const armar = page => page.evaluate(async () => {
  const confirmar = window.confirmarTraslado; window.confirmarTraslado = async () => {};
  await __trasladar({ tipo: 'externo', codigos: ['C', 'C', 'B'], destinoDep: 'dep_b', destinoSec: 'l2' });
  window.confirmarTraslado = confirmar;
  window.__avisos = []; window.showToast = (m, t) => __avisos.push([t, m]);
});
const SIN_MOVER = { a: { A: 5, B: 1, C: 2 }, b: { A: 2 } };
const MOVIDO = { a: { A: 5, B: 0, C: 0 }, b: { A: 2, B: 1, C: 2 } };

test('Traslado: si se corta al guardar, no queda a medias y se puede reintentar', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    await armar(page);
    const r = await page.evaluate(async () => {
      // La conexión se corta después del primer guardado de stock: lo que se mande por separado ya no llega
      const real = _fb.runTransaction, setDoc = _fb.setDoc; let n = 0;
      _fb.runTransaction = async () => { throw new Error('unavailable'); };
      _fb.setDoc = async (ref, ...x) => { if (ref.startsWith('stock/') && n++ > 0) throw new Error('unavailable'); return setDoc(ref, ...x); };
      await confirmarTraslado();
      const corte = { ...(await __foto()), lista: traslado.productos.map(p => [p.key, p.qty]), avisos: __avisos.splice(0) };
      _fb.runTransaction = real; _fb.setDoc = setDoc;
      // otro guardado del mismo depósito no puede arrastrar medio traslado
      await fbSaveStock('dep_a'); const despues = await __foto();
      await confirmarTraslado();
      return { corte, despues, final: await __foto(), lista: traslado.productos.length, bloqueada: document.getElementById('page-traslados').inert };
    });
    assert.deepEqual(r.corte.base, SIN_MOVER, 'en la base no cambia nada'); assert.deepEqual(r.corte.app, SIN_MOVER, 'en la pantalla tampoco');
    assert.deepEqual(r.corte.movs, []); assert.deepEqual(r.corte.lista, [['C', 2], ['B', 1]], 'la lista queda para reintentar');
    assert.ok(r.corte.avisos.some(([t, m]) => t === 'err' && /No se pudo/.test(m))); assert.ok(!r.corte.avisos.some(([, m]) => /completado/.test(m)));
    assert.deepEqual(r.despues.base, SIN_MOVER);
    assert.deepEqual(r.final.base, MOVIDO); assert.equal(r.final.movs.length, 2); assert.equal(r.lista, 0); assert.equal(r.bloqueada, false);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: sin conexión no arranca y avisa', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    await armar(page);
    await page.context().setOffline(true);
    const r = await page.evaluate(async () => { await confirmarTraslado(); return { ...(await __foto()), avisos: __avisos, lista: traslado.productos.length }; });
    assert.deepEqual(r.base, SIN_MOVER); assert.deepEqual(r.app, SIN_MOVER); assert.deepEqual(r.escrituras, []); assert.deepEqual(r.movs, []);
    assert.equal(r.lista, 2); assert.match(r.avisos[0][1], /Sin conexión/);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: confirmar dos veces con la red lenta mueve una sola vez', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    await armar(page);
    const r = await page.evaluate(async () => {
      for (const f of ['runTransaction', 'addDoc', 'setDoc']) { const real = _fb[f]; _fb[f] = async (...x) => { await new Promise(s => setTimeout(s, 100)); return real(...x); }; }
      const primera = confirmarTraslado();
      const bloqueada = document.getElementById('page-traslados').inert;
      await processTScan('A'); // un escaneo en el medio tampoco entra en la lista que se está guardando
      await Promise.all([primera, confirmarTraslado()]);
      return { ...(await __foto()), bloqueada };
    });
    assert.deepEqual(r.base, MOVIDO); assert.deepEqual(r.app, { a: { A: 5 }, b: { A: 2, B: 1, C: 2 } });
    assert.equal(r.movs.length, 2, 'un movimiento por producto'); assert.equal(r.bloqueada, true);
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});

test('Traslado: si se guardó pero la respuesta se perdió, reintentar no lo duplica', async () => {
  for (const cambiaLista of [false, true]) {
    const { page, errores, cerrar } = await abrirTraslados();
    try {
      await armar(page);
      const r = await page.evaluate(async cambia => {
        const real = _fb.runTransaction;
        _fb.runTransaction = async (...x) => { await real(...x); throw new Error('unavailable'); };
        await confirmarTraslado();
        _fb.runTransaction = real;
        aplicarStockServidor('dep_a', JSON.parse(JSON.stringify(__docs['stock/dep_a']))); aplicarStockServidor('dep_b', JSON.parse(JSON.stringify(__docs['stock/dep_b'])));
        if (cambia) await processTScan('A');
        __avisos.length = 0;
        await confirmarTraslado();
        return { ...(await __foto()), avisos: __avisos, lista: traslado.productos.length };
      }, cambiaLista);
      assert.deepEqual(r.base, MOVIDO); assert.deepEqual(r.app, { a: { A: 5 }, b: { A: 2, B: 1, C: 2 } });
      assert.equal(r.movs.length, 2); assert.equal(r.lista, 0);
      if (cambiaLista) assert.match(r.avisos.at(-1)[1], /ya se había guardado.*lo que falte/, 'avisa que lo agregado después no se movió');
      else assert.match(r.avisos.at(-1)[1], /completado/);
      assert.deepEqual(errores, []);
    } finally { await cerrar(); }
  }
});

test('Traslado: si la base se actualiza sola mientras se guarda, no se cuenta dos veces', async () => {
  const { page, errores, cerrar } = await abrirTraslados();
  try {
    await armar(page);
    const r = await page.evaluate(async () => {
      const real = _fb.runTransaction;
      _fb.runTransaction = async (...x) => { // el aviso de la base llega antes que la respuesta, y ya trae una venta de A posterior
        const res = await real(...x);
        __docs['stock/dep_a'].stock.A = 4;
        for (const d of ['dep_a', 'dep_b']) aplicarStockServidor(d, JSON.parse(JSON.stringify(__docs['stock/' + d])));
        return res;
      };
      await confirmarTraslado(); await fbSaveStock('dep_a'); await fbSaveStock('dep_b');
      return __foto();
    });
    assert.deepEqual(r.app, { a: { A: 4 }, b: { A: 2, B: 1, C: 2 } });
    assert.deepEqual(r.base, { a: { A: 4, B: 0, C: 0 }, b: { A: 2, B: 1, C: 2 } });
    assert.equal(r.escrituras.length, 2, 'no queda nada pendiente por mandar');
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
