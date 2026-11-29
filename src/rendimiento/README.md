Carpeta del nodo `presupuesto-rendimiento` de MAPA.md.

## Mediciones de FPS en dispositivos reales

Medidas a mano en el dispositivo, con la rebanada de F0 (`main` en `d3d4ab7`), el 2026-11-28:

| Dispositivo | FPS | Estado |
| --- | --- | --- |
| PC (navegador de escritorio) | 61 | medido |
| iPhone 18 Pro Max | 61 | medido |
| iPhone 12 (dispositivo de la meta) | — | sin medir |
| iPad 9 | — | sin medir |

Las cifras de la nube (12 FPS a 1280 × 800, 36 a 390 × 844) son de un Chromium sin GPU: no valen como meta.

`META_FPS` (en `medidor.ts`) **sigue en `null`** (D-12): no se fija hasta medir el iPhone 12 y el iPad 9, así que el aviso de fluidez baja no se activa. Estas dos mediciones son la deuda declarada de F0 y se anotan aquí antes de cerrar F1.

## Tiempo de un paso de física

Prueba `tests/unit/carro/tiempo-paso.test.ts`: el carro de 5 filas (4 rayos, suspensión y neumáticos por rueda) conduciendo 15 s por las lomas del escenario nuevo, en Node, con reloj de pared.

| Medida | Valor (3 corridas) |
| --- | --- |
| Media por paso | 0,29 a 0,30 ms |
| Percentil 95 | 0,68 a 0,81 ms |
| Máximo | 2,8 a 5,1 ms (picos aislados) |

El paso fijo dura 16,7 ms (1/60 s), así que la física ocupa cerca del 2 % del presupuesto en esa máquina. Es una medida de la nube (CPU de servidor), **no** de un teléfono: en el iPhone 12 el tiempo será mayor y sigue sin medir. La prueba solo exige que la media quede bajo 4 ms para que el CI no falle por máquinas lentas.
