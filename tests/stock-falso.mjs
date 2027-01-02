// Datos y Firestore falso para las pruebas que mueven stock. Se ejecuta dentro del navegador: page.evaluate(prepararStock).
// Aplica los increment() como el Firestore real y anota cada escritura en "stock/{depósito}", para poder revisar
// las dos cosas: cómo queda el stock y qué diferencias se mandaron.
//   __escrituras: [{ dep, stock: { clave: { inc: n } }, sectorMap: { clave: sector | 'BORRAR' } }]
//                 (si alguna vez se mandara un número absoluto, aparecería sin { inc } y la prueba falla)
//   __movs:       movimientos registrados
//   __foto():     espera los guardados y devuelve el stock y los sectores, en la app y en la base
export const prepararStock = () => {
  const copia = x => JSON.parse(JSON.stringify(x));
  const docs = {
    'stock/dep_a': { stock: { A: 5, B: 1, C: 2 }, sectorMap: { A: 's1', B: 's1', C: 's1' } },
    'stock/dep_b': { stock: { A: 2 }, sectorMap: { A: 'l1' } },
  };
  window.__docs = docs; window.__escrituras = []; window.__movs = [];
  window._fb = {
    auth: {}, onAuthStateChanged: () => () => {}, onSnapshot: () => () => {},
    db: {}, doc: (db, c, id) => c + '/' + id, collection: (db, c) => c,
    increment: n => ({ inc: n }), deleteField: () => 'BORRAR', serverTimestamp: () => 'ahora',
    getDoc: async ref => ({ exists: () => !!docs[ref], data: () => copia(docs[ref]) }),
    addDoc: async (c, d) => { if (c === 'movimientos') window.__movs.push(copia(d)); return {}; },
    setDoc: async (ref, datos, opt) => {
      if (ref.startsWith('stock/')) {
        const e = { dep: ref.slice(6) };
        if (datos.stock) e.stock = copia(datos.stock);
        if (datos.sectorMap) e.sectorMap = copia(datos.sectorMap);
        window.__escrituras.push(e);
      }
      const d = opt && opt.merge ? (docs[ref] = docs[ref] || {}) : (docs[ref] = {});
      for (const [campo, v] of Object.entries(datos)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) { d[campo] = v; continue; }
        d[campo] = d[campo] || {};
        for (const [k, x] of Object.entries(v)) {
          if (x === 'BORRAR') delete d[campo][k];
          else if (x && x.inc !== undefined) d[campo][k] = (d[campo][k] || 0) + x.inc;
          else d[campo][k] = x;
        }
      }
    },
    // Como la transacción real: lo que se escribe queda en espera y se aplica todo junto al final, o nada si algo falla
    runTransaction: async (db, fn) => {
      const enEspera = [];
      const res = await fn({ get: window._fb.getDoc, set: (ref, datos, opt) => { enEspera.push([ref, datos, opt]); } });
      for (const [ref, datos, opt] of enEspera) {
        if (ref.startsWith('movimientos/')) window.__movs.push(copia(datos));
        await window._fb.setDoc(ref, datos, opt);
      }
      return res;
    },
  };
  window.confirm = () => true;
  const ficha = k => ({ name: 'Zapatilla ' + k, sku: 'SKU-' + k, barcode: k, talle: '42', canonical: k });
  catalog = { A: ficha('A'), B: ficha('B'), C: ficha('C'), N: ficha('N') }; // N: está en el catálogo pero sin stock
  currentUser = { email: 'prueba@x', uid: 'u1' };
  empleados = { e1: { nombre: 'Ana', codigo: 'EMP-1' } };
  depositos = { dep_a: { id: 'dep_a', nombre: 'Depósito Soler' }, dep_b: { id: 'dep_b', nombre: 'Depósito Local' } };
  const sec = (id, nombre) => ({ id, nombre, codigo: 'SEC-' + id.toUpperCase() });
  sectoresDB = {
    dep_a: { s1: sec('s1', 'Rack 1'), s2: sec('s2', 'Rack 2'), u1: sec('u1', 'Únicos') },
    dep_b: { l1: sec('l1', 'Góndola 1'), l2: sec('l2', 'Góndola 2') },
  };
  sectorUnicoDB = { dep_a: ['u1'] };
  depActivo = 'dep_a'; sectorActivo = null;
  stockDB = {}; sectorMapDB = {};
  Object.keys(depositos).forEach(d => aplicarStockServidor(d, copia(docs['stock/' + d])));
  window.__foto = async () => {
    await _stockSaveChain;
    return copia({
      app: { a: stockDB.dep_a, b: stockDB.dep_b }, sectores: { a: sectorMapDB.dep_a, b: sectorMapDB.dep_b },
      base: { a: docs['stock/dep_a'].stock, b: docs['stock/dep_b'].stock },
      escrituras: window.__escrituras, movs: window.__movs,
    });
  };
};
