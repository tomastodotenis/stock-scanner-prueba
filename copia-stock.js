// Copia del stock entre la app real y la de Prueba (solo admin).
// - En cualquiera de las dos: "Exportar stock" baja un archivo con el stock, los sectores, los mapas,
//   los depósitos y la configuración de alertas. Solo lee: no cambia nada.
// - Solo en Prueba: "Cargar stock desde archivo" reemplaza esos mismos datos de Prueba por los del archivo.
//   En la app real ese botón no existe y, aunque se llamara, se niega a escribir.
// No toca movimientos, ventas, usuarios ni nada de Mercado Libre.
(function () {
  'use strict';
  const PRUEBA_ID = 'stock-scanner-prueba';
  const fb = () => window._fb;
  const projectId = () => { try { return fb().db.app.options.projectId; } catch (e) { return ''; } };
  const esPrueba = () => window.ENTORNO_PRUEBA === true && projectId() === PRUEBA_ID;
  const toast = (m, t) => { try { window.showToast(m, t); } catch (e) {} };
  // eslint-disable-next-line no-undef
  const esAdmin = () => { try { return typeof isAdmin !== 'undefined' && isAdmin === true; } catch (e) { return false; } };

  function rutas(depIds) {
    const r = [['config', 'depositos']];
    depIds.forEach(id => r.push(['stock', id], ['config', 'sectores_' + id], ['config', 'mapa_' + id]));
    r.push(['config', 'alertas']);
    return r;
  }

  async function leerTodo() {
    const { db, doc, getDoc } = fb();
    const dd = await getDoc(doc(db, 'config', 'depositos'));
    if (!dd.exists()) throw new Error('no hay depósitos cargados');
    const depIds = Object.keys(dd.data().depositos || {});
    const out = { tipo: 'tomidoo-stock', origen: projectId(), fecha: new Date().toISOString(), docs: {} };
    for (const p of rutas(depIds)) {
      const s = await getDoc(doc(db, p[0], p[1]));
      if (s.exists()) out.docs[p.join('/')] = s.data();
    }
    // Los productos del catálogo que tienen stock (nombre, SKU, código, talle), para que en Prueba
    // no aparezcan como "fuera del catálogo" si el catálogo de Prueba está atrasado.
    out.catalogo = {};
    const cat = (typeof catalog !== 'undefined' && catalog) || {}; // eslint-disable-line no-undef
    depIds.forEach(id => Object.keys(((out.docs['stock/' + id] || {}).stock) || {}).forEach(k => {
      const e = cat[k];
      if (e && e.canonical) out.catalogo[k] = { name: e.name || '', sku: e.sku || '', barcode: e.barcode || '', talle: e.talle || '', canonical: e.canonical };
    }));
    return out;
  }

  function resumen(out) {
    const dep = (out.docs['config/depositos'] || {}).depositos || {};
    return Object.keys(dep).map(id => {
      const st = (out.docs['stock/' + id] || {}).stock || {};
      const uni = Object.values(st).reduce((a, b) => a + (Number(b) || 0), 0);
      return `${dep[id].nombre || id}: ${Object.keys(st).length} productos, ${uni} unidades`;
    }).join(' · ');
  }

  async function exportar() {
    if (!esAdmin()) { toast('Solo el administrador puede hacer esto', 'err'); return; }
    try {
      const out = await leerTodo();
      const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `stock-tomidoo-${out.fecha.slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('📤 Stock exportado · ' + resumen(out), 'ok');
    } catch (e) { console.error(e); toast('No se pudo exportar: ' + e.message, 'err'); }
  }

  async function importar(file) {
    if (!esAdmin()) { toast('Solo el administrador puede hacer esto', 'err'); return; }
    if (!esPrueba()) { toast('Esto solo se puede hacer en la app de Prueba', 'err'); return; }
    if (!file) return;
    let out;
    try { out = JSON.parse(await file.text()); } catch (e) { toast('El archivo no es válido', 'err'); return; }
    if (!out || out.tipo !== 'tomidoo-stock' || !out.docs || !out.docs['config/depositos']) { toast('El archivo no es una exportación de stock de Tomidoo', 'err'); return; }
    if (!confirm(`¿Reemplazar el stock de PRUEBA por el del archivo?\n\n${resumen(out)}\n\nExportado el ${new Date(out.fecha).toLocaleString('es-AR')}.\nSe reemplazan el stock, los sectores, los mapas, los depósitos y las alertas de Prueba, y se suman al catálogo de Prueba los productos que le falten. La app real no se toca.`)) return;
    try {
      if (!esPrueba()) throw new Error('no es la base de Prueba');
      const { db, doc, setDoc } = fb();
      for (const [ruta, datos] of Object.entries(out.docs)) {
        const [col, id] = ruta.split('/');
        if (!['config', 'stock'].includes(col) || !id) continue;
        await setDoc(doc(db, col, id), datos);
      }
      // Suma al catálogo de Prueba los productos con stock que le falten (no borra ni cambia los que ya tiene).
      const items = {};
      Object.values(out.catalogo || {}).forEach(e => {
        if (!e || !e.canonical) return;
        const clave = String(e.canonical).replace(/[.\/\[\]*`~]/g, '_').slice(0, 120);
        items[clave] = { name: e.name || '', sku: e.sku || '', barcode: e.barcode || '', talle: e.talle || '', canonical: e.canonical };
      });
      if (Object.keys(items).length) await setDoc(doc(db, 'config', 'catalogo_nuevos'), { items, upd: new Date().toISOString() }, { merge: true });
      toast('📥 Stock cargado en Prueba. Recargando…', 'ok');
      setTimeout(() => location.reload(), 1200);
    } catch (e) { console.error(e); toast('No se pudo cargar: ' + e.message, 'err'); }
  }

  function pintar() {
    const el = document.getElementById('copiaStockBloque');
    if (!el) return;
    el.innerHTML = `<div class="slabel">Copiar stock a Prueba</div>
      <div class="card" style="padding:13px;">
        <div style="font-size:.76rem;color:var(--muted);line-height:1.5;margin-bottom:9px;">${esPrueba()
          ? 'Cargá acá el archivo exportado desde la app real: reemplaza el stock, los sectores y los mapas de Prueba. No se conecta con Mercado Libre.'
          : 'Baja el stock, los sectores y los mapas a un archivo, para cargarlo en la app de Prueba. Solo lee: no cambia nada.'}</div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          <button class="btn btn-ghost btn-sm" id="csExportar">📤 Exportar stock</button>
          ${esPrueba() ? '<label class="btn btn-ghost btn-sm" style="cursor:pointer;">📥 Cargar stock desde archivo<input type="file" id="csArchivo" accept=".json,application/json" style="display:none;"></label>' : ''}
        </div>
      </div>`;
    el.querySelector('#csExportar').addEventListener('click', exportar);
    const f = el.querySelector('#csArchivo');
    if (f) f.addEventListener('change', e => { const x = e.target.files && e.target.files[0]; e.target.value = ''; importar(x); });
  }

  window.CopiaStock = { pintar, exportar, importar, _test: { esPrueba, resumen, rutas, leerTodo } };
  document.addEventListener('DOMContentLoaded', pintar);
})();
