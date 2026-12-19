Carpeta del nodo `guardado-planos` de MAPA.md.

- `almacen.ts`: los planos del jugador (base IndexedDB `blocky`) y exportar a `.blocky.json`.
- `tienda.ts` (BL-MJ-2): IndexedDB si el navegador lo deja; si no (navegación privada), la memoria de la pestaña con `persistente` false. La usan planos, vías (`src/rieles/almacen.ts`) y el autoguardado.
- `autoguardado.ts` (BL-MJ-2): el grafo del taller en una ranura aparte (base `blocky-autoguardado`), 2 s después del último cambio. La hoja «Seguir con lo de la última vez · Empezar de cero» está en `src/ui/recuperar.ts`; el enganche, en `src/arranque/planos.ts`. Recorrido en Chromium: `node tests/unit/autoguardado/recorrido.cjs` (tras `npx vite build`).
