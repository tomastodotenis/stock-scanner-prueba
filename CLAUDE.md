# Tomidoo (stock-scanner) — reglas para trabajar en este repo

Tomidoo es la PWA de stock de Todo Tenis & Running (Bahía Blanca). La usa todo el equipo a diario
(depósito Soler, Local, MeLi, caja del salón). Se habla y se escribe en español rioplatense.

## Lo más importante: el stock

Un error de stock genera ventas sin mercadería en Mercado Libre, reclamos, reputación y plata perdida.
Ya pasó (16/12/2026: las ventas de MeLi dejaron de descontar durante una semana por un cambio en un Worker).

- Ningún cambio que toque stock se publica sin una prueba automática que lo cubra.
- Nunca escribir stock "absoluto" a mano: `fbSaveStock` manda **diferencias** con `increment()`. Respetarlo.
- Las ventas de MeLi las descuenta el Worker `meli-proxy` (Cloudflare) escribiendo en Firestore. La app no debe
  volver a descontarlas. "Marcar como juntado" en la Planilla **no** toca stock.
- Nunca corregir ni "arreglar" stock real con scripts. Si hay diferencias, se informan y decide Tomi.
- Ante la duda sobre algo que mueve stock: preguntar antes de cambiar.

## Dos repos, un mismo código

| Repo | Firebase | Para qué |
| --- | --- | --- |
| `tomastodotenis/stock-scanner-prueba` | `stock-scanner-prueba` | Se prueba todo acá primero |
| `tomastodotenis/stock-scanner` | `stock-scanner-d7c67` | La app real del equipo |

- Todo cambio va **primero a Prueba**. Recién cuando Tomi lo aprueba, los mismos archivos pasan a la real.
- **No se copian entre repos:** `entorno.js`, `manifest.json` y los `icon-*.png` (son distintos en cada uno).
- En Prueba `entorno.js` bloquea todo POST al Worker de MeLi. No tocar ese bloqueo.
- Antes de trabajar, comparar Prueba con la real: Prueba puede quedar atrasada.

## Antes de cada commit

1. `npm run lint` y `npm test` tienen que dar todo OK (hoy: 130 pruebas).
2. Subir `APP_BUILD` en `index.html` (formato `AAAAMMDDNN`) en cada entrega.
3. Si cambia un `.js`, subir su `?v=` en el `<script>` de `index.html` (el workflow después lo reemplaza por el SHA).
4. Una prueba nueva por cada bug corregido o función nueva.
5. Commits chicos y con mensaje claro en español. Nunca mezclar un refactor con un cambio de comportamiento.

El workflow `.github/workflows/publicar.yml` corre "probar" y solo si pasa, "publicar".

## Cosas que no se hacen

- No commitear claves, tokens ni el archivo de la cuenta de servicio. Las claves viven como secretos de Cloudflare.
- No saltear el PIN de admin ni las reglas de Firestore (`firestore.rules`).
- No mandar mensajes a compradores de MeLi de forma automática (MeLi los modera; el de Flex es manual).
- No cambiar Workers (`meli-proxy`, `odoo-proxy`) sin avisar: se despliegan a mano en Cloudflare.

## Cómo está armada

Ver `ARQUITECTURA.md`. Resumen: `index.html` (~8.600 líneas, la mayor parte de la app) + módulos aparte
(`planilla.js`, `ingresos.js`, `mensajes.js`, `ventas-pendientes.js`, `copia-stock.js`, etc.).
Firestore: `stock/{depId}` (stock + sectorMap), `config/*` (depósitos, sectores, mapas, alertas),
`movimientos`, `ventasMeli`, `impresiones`, `noEncontrados`, `publicaciones`, `ingresos`, `chats`.
Depósitos: `dep_a` = Soler, `dep_b` = Local.

## Plan de trabajo (en orden, todo en Prueba)

Objetivo: que un cambio no rompa otra cosa, que la app sea más rápida y que sumar funciones no dé miedo.

1. **Red de seguridad primero.** Agregar `publicar.yml` a Prueba (hoy publica sin correr pruebas) y sumar pruebas
   de todo lo que mueve stock: escaneo (entrada/salida/único), traslados, ventas del Local, solicitudes, auditoría.
2. **Un solo camino para mover stock.** Juntar todas las escrituras de stock en un módulo (`stock.js`) con una
   función única que registra el movimiento y guarda la diferencia. El resto de la app llama solo a esa.
3. **Partir `index.html` en módulos**, una pantalla por vez (Escanear, Stock, Traslados, Sectores, Mapa, Ventas Local,
   Solicitudes, Admin), sin cambiar comportamiento. Cada paso: mover, correr pruebas, commit.
4. **Velocidad.** Medir primero (carga inicial, catálogo de ~120.000 códigos en IndexedDB, listeners de Firestore)
   y después optimizar lo que más pese: cargar cada pantalla cuando se abre, menos lecturas en vivo.
5. **Vite + TypeScript**, recién con los módulos separados. Empezar por `stock.js` y los tipos de Firestore.

Cada etapa se muestra en Prueba y Tomi decide cuándo pasa a la real.
