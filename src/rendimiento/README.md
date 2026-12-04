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
