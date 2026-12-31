Carpeta del nodo `presupuesto-rendimiento` de MAPA.md.

## Mediciones de FPS en dispositivos reales

Medidas a mano en el dispositivo, con la rebanada de F0 (`main` en `d3d4ab7`), el 2026-11-28:

| Dispositivo | FPS | Estado |
| --- | --- | --- |
| PC (navegador de escritorio) | 61 | medido |
| iPhone 18 Pro Max | 61 | medido |
| iPhone 12 (dispositivo de la meta) | — | sin medir |
| iPad más nuevo | — | sin medir |

Las cifras de la nube (12 FPS a 1280 × 800, 36 a 390 × 844) son de un Chromium sin GPU: no valen como meta.

Medidas a mano con la build de F4 (`develop`), el 2026-12-03: iPhone 12, iPhone 18 Pro Max, un iPad más nuevo y la laptop dan unos 61 FPS cada uno.

`META_FPS` (en `medidor.ts`) **vale 60** desde el cierre de la tanda 2 de F5 (D-12): por debajo de 60 FPS sale el aviso de fluidez baja. El iPad de prueba ya no es el iPad 9.

## Tiempo de un paso de física

Prueba `tests/unit/carro/tiempo-paso.test.ts`: el carro de 5 filas (4 rayos, suspensión y neumáticos por rueda) conduciendo 15 s por las lomas del escenario nuevo, en Node, con reloj de pared.

| Medida | Valor (3 corridas) |
| --- | --- |
| Media por paso | 0,29 a 0,30 ms |
| Percentil 95 | 0,68 a 0,81 ms |
| Máximo | 2,8 a 5,1 ms (picos aislados) |

El paso fijo dura 16,7 ms (1/60 s), así que la física ocupa cerca del 2 % del presupuesto en esa máquina. Es una medida de la nube (CPU de servidor), **no** de un teléfono: en el iPhone 12 el tiempo será mayor y sigue sin medir. La prueba solo exige que la media quede bajo 4 ms para que el CI no falle por máquinas lentas.

## Calidad gráfica adaptativa (BL-MJ-6)

`calidad.ts` lleva el controlador `ControlCalidad` y la escalera `ESCALONES_CALIDAD`; `Escena.dibujar()` (`src/render/escena.ts`) le pasa la hora de cada cuadro y aplica el escalón sin recrear la escena.

| Escalón | Nivel | Resolución (× pixel ratio del aparato, tope 2, mínimo 0,6) | Sombras | Antialias | Efectos |
| --- | --- | --- | --- | --- | --- |
| 0 | alta | 1 | sí | sí | 1 |
| 1 | alta | 0,85 | sí | sí | 1 |
| 2 | media | 0,75 | no | sí | 0,6 |
| 3 | media | 0,6 | no | sí | 0,6 |
| 4 | baja | 0,5 | no | no | 0,3 |
| 5 | baja | 0,4 | no | no | 0,3 |
| 6 | baja | 0,3 | no | no | 0,3 |

- Baja un escalón si la mediana de FPS de 2 s queda bajo 50 (dos si queda bajo 30); sube uno si la mediana de cada uno de los últimos 5 s pasa de 58. Si una subida se deshace en menos de 10 s, la próxima espera el doble (hasta 60 s).
- El material de estudio del taller (F20) se quita en el nivel «baja» (`materialEstudio` del escalón). Para probar, se apaga aparte de las sombras: `?estudio=0` y `?sombras=0`, o las claves `blocky.estudio` y `blocky.sombras` en «0». La oclusión ambiental (*ambient occlusion*) queda fuera (D-191).
- Un cuadro de más de 250 ms (pestaña oculta, carga) descarta las muestras: no cuenta como fluidez baja.
- El antialias lo fija WebGL al crear el lienzo: un cambio rige desde la próxima carga, que arranca en el último escalón automático guardado.
- Ajuste: `ajustes.ts` (`calidadElegida`, `fijarCalidadElegida`; clave `blocky.calidad`), `?calidad=automatica|alta|media|baja` para una visita, o el evento `bl:fijar-calidad` con el ajuste en `detail`. La escena avisa cada cambio con `bl:calidad-cambio`.

Medido en el contenedor (Chromium sin GPU, SwiftShader; **no es el iPad**), prueba con `?ejemplo=chasis-esculpido`, mediana tras 20 s:

| Tamaño | Sueltos | Antes (develop) | Después |
| --- | --- | --- | --- |
| 1280 × 800, 1× | 0 | 51 FPS | 61 FPS (escalón 2) |
| 1280 × 800, 1× | 40 | 40 FPS | 61 FPS (escalón 2) |
| 1024 × 1366, 2× | 0 | 9 FPS | 61 FPS (escalón 6) |
| 1024 × 1366, 2× | 40 | 8 FPS | 61 FPS (escalón 5–6) |
