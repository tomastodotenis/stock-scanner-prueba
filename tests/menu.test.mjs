import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, dirname } from 'node:path';
import { abrirApp } from './harness.mjs';

const raiz = resolve(dirname(new URL(import.meta.url).pathname), '..');

test('Menú por grupos: cada grupo muestra sus pestañas, lo de admin solo con PIN y cada aparato muestra lo que el admin habilita', async () => {
  const { page, errores, cerrar } = await abrirApp({});
  try {
    await page.addScriptTag({ path: resolve(raiz, 'menu.js') });
    const r = await page.evaluate(() => {
      const out = {};
      const vis = () => [...document.querySelectorAll('.tabs .tab')].filter(t => !t.classList.contains('tab-oculta') && t.style.display !== 'none').sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0)).map(t => t.dataset.tab);
      const grupos = () => [...document.querySelectorAll('#grupoBar [data-g]')].map(b => b.dataset.g);
      const activo = () => document.querySelector('.tab.active').dataset.tab;
      const grupoAbierto = () => { const b = document.querySelector('#grupoBar .activo'); return b ? b.dataset.g : null; };
      const barraVisible = () => document.querySelector('.tabs').style.display !== 'none';
      localStorage.removeItem('ss_menu_grupos');
      isAdmin = false; iniciarMenu();
      out.g1 = grupos();
      out.inicio = { tabs: vis(), grupo: grupoAbierto(), pagina: activo() }; // arranca en Escanear, dentro de Depósito
      document.querySelector('#grupoBar [data-g="ventas"]').click();
      out.ventas = { tabs: vis(), pagina: activo() };
      document.querySelector('#grupoBar [data-g="ventas"]').click(); // tocar de nuevo el grupo abierto lo contrae
      out.contraido = { tabs: vis(), pagina: activo(), barra: barraVisible(), grupo: grupoAbierto() };
      document.querySelector('#grupoBar [data-g="deposito"]').click();
      out.deposito = { tabs: vis(), barra: barraVisible() };
      document.querySelector('#grupoBar [data-g="analisis"]').click();
      out.analisis = vis();
      switchTab('mensajes'); out.alAvisar = { grupo: grupoAbierto(), tabs: vis() };
      // admin
      isAdmin = true; ['tabEmpleados', 'tabAlertas', 'tabAuditoria', 'tabMeli', 'tabDeposito'].forEach(id => { document.getElementById(id).style.display = 'flex'; }); // lo que hace el PIN
      Menu.aplicar(); out.g2 = grupos();
      document.querySelector('#grupoBar [data-g="admin"]').click(); out.adminTabs = vis();
      document.querySelector('#grupoBar [data-g="ventas"]').click(); out.ventasAdmin = vis();
      document.querySelector('#grupoBar [data-g="analisis"]').click(); out.analisisAdmin = vis();
      document.querySelector('#grupoBar [data-g="deposito"]').click(); out.depositoAdmin = vis();
      // al configurar el aparato no se puede dejar sin ningún grupo
      Menu.configurar();
      document.querySelectorAll('#menuModal [data-gid]').forEach(c => { c.checked = false; });
      document.getElementById('menuOk').click();
      out.sinGrupos = { guardado: localStorage.getItem('ss_menu_grupos'), abierto: document.getElementById('menuModal').classList.contains('show') };
      document.getElementById('menuNo').click();
      // aparato limitado a Depósito: Escanear sí, Ventas no
      localStorage.setItem('ss_menu_grupos', JSON.stringify(['deposito']));
      isAdmin = false; Menu.aplicar(); out.g3 = grupos(); out.puede = { ventas: Menu.puede('ventas'), stock: Menu.puede('stock'), scanner: Menu.puede('scanner') };
      isAdmin = true; out.puedeAdmin = Menu.puede('ventas');
      // aparato de caja (solo Ventas): no tiene Escanear y arranca en Ventas Local
      isAdmin = false; ['tabEmpleados', 'tabAlertas', 'tabAuditoria', 'tabMeli', 'tabDeposito'].forEach(id => { document.getElementById(id).style.display = 'none'; }); // lo que hace "salir de admin"
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'scanner'));
      localStorage.setItem('ss_menu_grupos', JSON.stringify(['ventas']));
      Menu.asegurar();
      out.caja = { scanner: Menu.puede('scanner'), pagina: activo(), grupos: grupos(), tabs: vis() };
      return out;
    });
    assert.deepEqual(r.g1, ['deposito', 'ventas', 'comunicacion', 'analisis'], 'sin admin no aparece Administración');
    assert.deepEqual(r.inicio, { tabs: ['scanner', 'stock', 'mapa', 'traslados', 'solicitudes', 'sectores'], grupo: 'deposito', pagina: 'scanner' });
    assert.deepEqual(r.ventas, { tabs: ['ventas', 'planilla'], pagina: 'ventas' }, 'Ventas: Ventas Local y Planilla (MeLi Sync es solo admin)');
    assert.deepEqual(r.contraido, { tabs: [], pagina: 'ventas', barra: false, grupo: null }, 'al contraer se queda en la pantalla actual');
    assert.deepEqual(r.deposito, { tabs: ['scanner', 'stock', 'mapa', 'traslados', 'solicitudes', 'sectores'], barra: true });
    assert.deepEqual(r.analisis, ['ranking', 'promos', 'import'], 'Promos MeLi va en Análisis');
    assert.equal(r.alAvisar.grupo, 'comunicacion'); assert.deepEqual(r.alAvisar.tabs, ['mensajes', 'historial']);
    assert.equal(r.g2.length, 5);
    assert.deepEqual(r.adminTabs.sort(), ['alertas', 'empleados']);
    assert.deepEqual(r.ventasAdmin, ['ventas', 'planilla', 'meli']);
    assert.deepEqual(r.analisisAdmin, ['ranking', 'promos', 'auditoria', 'import']);
    assert.deepEqual(r.depositoAdmin, ['scanner', 'stock', 'mapa', 'traslados', 'solicitudes', 'sectores', 'deposito']);
    assert.deepEqual(r.sinGrupos, { guardado: null, abierto: true });
    assert.deepEqual(r.g3, ['deposito']);
    assert.deepEqual(r.puede, { ventas: false, stock: true, scanner: true });
    assert.equal(r.puedeAdmin, true);
    assert.deepEqual(r.caja, { scanner: false, pagina: 'ventas', grupos: ['ventas'], tabs: ['ventas', 'planilla'] });
    assert.deepEqual(errores, []);
  } finally { await cerrar(); }
});
