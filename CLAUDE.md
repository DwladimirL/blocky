# Blocky · convenciones del código

Sandbox 3D de vehículos en el navegador. Mapa de nodos y decisiones: el mapa partido de la carpeta del proyecto, fuera del repo (`BL/mapa/PUERTA.md` es la entrada; `BL/MAPA.md` apunta ahí). Qué documento lleva qué y qué lee cada sesión al arrancar: `BL/DOCUMENTACION.md`, también fuera del repo.

## Pila (D-1, D-2)
TypeScript estricto, Vite, Three.js, Rapier (`@dimforge/rapier3d-compat`), Vitest. Build estático en `dist/`. La interfaz es HTML y CSS sobre el lienzo 3D (D-3).

## Carpetas: una por nodo de nivel 1 del mapa
`src/catalogo` (catalogo-piezas) · `src/vehiculo` (modelo-vehiculo) · `src/editor` (editor-construccion) · `src/stats` (calculo-stats) · `src/fisica` (simulacion-fisica) · `src/energia` (red-energia) · `src/entrada` (entrada-controles) · `src/manejo` (manejo-vehiculo) · `src/render` (render-escena) · `src/ui` (interfaz-informacion) · `src/mundo` (mundo-pruebas) · `src/planos` (guardado-planos) · `src/desafios` · `src/primeros-pasos` · `src/estilo` (estilo-visual) · `src/rendimiento` (presupuesto-rendimiento) · `src/logica` (logica-programable) · `src/diagnostico` (diagnostico-fallas) · `src/ensambles` (ensambles) · `src/vistas` (vistas-analisis) · `src/rieles` (rieles, D-77) · `src/kits` (kit-etapas) · `src/transmision` (transmision-armada) · `src/relaciones` (relaciones-posicion, F22) · `src/medir` (medir-revisar, F22) · `src/motor-propio` (motor-propio, F24) · `src/audio` (sonido-juego) · `tools/mcp` (servidor MCP).
- `src/pwa/` no es un nodo del mapa (BL-MJ-1): registro del service worker (`registro.ts`, lo carga `index.html`) y placa «Hay una versión nueva» (`aviso-version.ts`). El manifiesto y el precache viven en `vite.config.ts` (`vite-plugin-pwa`).
- `mecanismos` no tiene carpeta propia (D-59): su código está repartido en las carpetas de los nodos que toca (física, actuadores, acoples, uniones y reconocimiento).
- `src/contratos/`: los contratos entre nodos, un archivo por contrato, solo tipos y validadores puros. Sus datos de ejemplo están en `src/contratos/ejemplos/` para trabajar un nodo sin los demás. Cambiar un contrato es un cambio de contrato: se pide en la entrega, no se hace en silencio.
- Archivos comunes: `src/main.ts` (arranque corto: crea el contexto y llama, en orden, al `registrar…` de cada nodo), `src/arranque/` (un archivo de enganche por nodo, con `contexto.ts` como lo compartido), `src/editor/taller.ts` (fachada del taller) y `src/editor/taller/` (el taller repartido por responsabilidad, una capa de clase por archivo), `src/bucle.ts` (paso fijo de física con acumulador y dibujo interpolado), `src/estilo/tokens.css` (tokens de diseño), `index.html`, `package.json`.
- Un nodo lee de otro solo lo que exporta; nadie modifica el grafo del vehículo fuera de `ModeloVehiculo` (`src/vehiculo/modelo.ts`).

## Nombres
- Archivos en español, en minúsculas y con guiones: `controles-tactiles.ts`.
- Tipos e interfaces en PascalCase y en español: `GrafoVehiculo`, `HojaStats`. Funciones y variables en camelCase: `calcularHoja`.
- Unidades en el nombre cuando no son obvias: `potenciaW`, `cargaWh`, `densidadKgM3`, `tiempoPasoMs`.
- Ejes: X a la izquierda del vehículo, Y arriba, Z adelante. Grilla de 0,5 m (`CELDA_M`). Rotaciones en grados: al colocar, pasos de 15°; al mover un grupo, libre de 1 a 90° (D-49). Con el gizmo, una pieza gira de a 15° y se mueve de a 0,5 m; lo unido o varias giran y se mueven con los pasos que se eligen en «Más» de la barra contextual (giro 1–90°; mover 0,1 · 0,25 · 0,5 · 1 m o libre de 0,01 a 10 m, por defecto 0,5 m; `PASOS_MOVER_GRUPO_M` y `acotarPasoMoverM` de `src/contratos/seleccion.ts`).
- Mover, girar y estirar lo elegido (pieza, punto, grupo o varias) es un solo gizmo (D-84, `src/editor/gizmo.ts` + `src/render/gizmo.ts`): con el dedo o el ratón sobre sus asas, y con teclado por las acciones `BOTONES_TALLER_F9` de `src/contratos/entrada.ts` (flechas mueven 0,5 m, R / Mayús + R giran ±15°, Alt + flechas estiran o encogen, Tab recorre las asas, Esc suelta un nivel).

## Reglas que no se rompen
- **Toda cifra en pantalla lleva unidad y dice qué la sube o la baja** (tipo `Cifra` de `src/contratos/stats.ts`). Lo que no se puede calcular sale «—» con su motivo, nunca 0.
- **Todo control funciona con teclado y con toque.** La entrada pasa por `src/entrada/` como acciones abstractas; ningún sistema lee teclas directamente. Si un dedo sale del área o la pestaña pierde el foco, los ejes vuelven a 0.
- Probar el vehículo no modifica el grafo (D-11): la física trabaja sobre una copia. Excepción de D-121 (con F13 encendida, salvo `?f13=0`): al volver al taller, el daño de la prueba (`DanoDePrueba`) entra al grafo por `ModeloVehiculo.aplicarDanoDePrueba` como el paso «Daño de la prueba», que se deshace; «Reparar» (`ModeloVehiculo.reparar`) lo quita, también como un paso. La prueba nunca escribe el grafo: el taller lo aplica (`src/vehiculo/dano.ts`).
- Los colores y medidas de la interfaz salen de `src/estilo/tokens.css`; no se escriben a mano en otro lado.
- **Cada sesión escribe solo en su territorio; lo demás se pide en la entrega.**

## Cómo se prueba
- `npm test`: Vitest en Node. Al menos una prueba por contrato en `tests/unit/`. Las que miden tiempo (usan `performance.now`) corren al final y de una en una (`vitest.config.ts`); sus topes no se aflojan.
- `npm run build`: `tsc --noEmit` y `vite build`. Debe quedar sin errores.
- `npm run capturas`: la rebanada de punta a punta en Chromium (Playwright ya instalado en la máquina), en 1280 × 800 y en 390 × 844 con toque; capturas en `tests/capturas/`. No corre en el CI.
- CI (`.github/workflows/ci.yml`): instalar, `tsc --noEmit`, `vitest run`, `vite build` en cada PR y en `develop`.
- `npm run humo` (tras `npx vite build`): prueba de humo en Chromium sobre `dist/` (arranca, coloca un bloque, prueba `?ejemplo=chasis-esculpido` 5 s y vuelve al taller, sin errores de consola). El CI la corre en su trabajo `humo`, aparte de `verificar`.
- `npm run sin-conexion`: construye y comprueba en Chromium que, tras la primera visita, el taller abre sin red y que sale la placa de versión nueva (`tests/unit/pwa/sin-conexion.cjs`). El CI la corre en el trabajo `humo`.
- `npm run dev -- --host` abre el servidor a la red de casa para probar en tablet y teléfono.
