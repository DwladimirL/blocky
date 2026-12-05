# `src/vistas/` · vistas-analisis (F7, D-68)

Cálculo puro de las tres capas de análisis, con las firmas de `src/contratos/vistas.ts`. Aproximaciones con lo que ya se calcula, sin FEA ni CFD (D-41). Nada aquí dibuja, lee teclas ni conoce un vehículo de ejemplo; nada escribe el grafo (D-11).

| Archivo | Qué calcula |
|---|---|
| `esfuerzo.ts` | `calcularEsfuerzo`: el uso de cada pieza. Prueba: `Telemetria.usoCapacidad` y los actuadores (como `diagnosticarPrueba`). Taller: el tren a pleno y de arranque (como `diagnosticarTaller`). Sin capacidad: null con motivo. `tramoEsfuerzo`: el tramo de 20 % de la rampa. |
| `aire.ts` | `calcularAire`: fuerzas de aire por pieza, centro de presión, sustentación, arrastre, centro de masa y líneas. Prueba: las fuerzas del paso, pasadas al marco del vehículo con la pose de antes del paso. Taller: las fórmulas de la física con el viento del túnel. |
| `lineas.ts` | `trazarLineas`: líneas que nacen en una rejilla delante de la creación y se tuercen cerca de cada pieza en proporción a su fuerza. |
| `flujo.ts` | `calcularFlujo`: caudal por cable en W o L/h, del reparto de `red-energia`, repartido por la red como cables iguales (cuadra en cada fuente). `calcularFlujoConSentido` da además el sentido y lo que entrega cada fuente. |
| `fluidez.ts` | `lineasSegunFluidez` y `aireConFluidez`: menos líneas si los FPS caen bajo `META_FPS`, nunca menos de `LINEAS_AIRE_MIN`, y lo dice. |

Pruebas: `tests/unit/vistas/` (criterios 3, 4, 5, 7, 8, 9 y 13 de F7).
