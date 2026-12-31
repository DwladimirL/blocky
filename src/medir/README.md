# `src/medir/` · medir, pesar y buscar choques (F22)

Cálculo puro sobre las piezas donde están. Nada aquí dibuja ni escribe el grafo.

| Archivo | Qué hace |
|---|---|
| `medir.ts` | `medir` entre dos referencias puestas: de eje a eje, de cara a cara, del eje a la cara o en línea recta, con su ángulo y lo más corto entre las dos. `cifrasDeMedida` y `cifrasDeReferencia` las dan como `Cifra`. |
| `masa.ts` | `masaDeGrupo`: peso y centro de masa de unas piezas. |
| `choques.ts` | `revisarChoques`: qué piezas se meten una en otra, desde `CHOQUE_DESDE_M` (0,5 mm), y si un eje no cabe en su agujero, sus dos diámetros. `masJusto`: el hueco más angosto entre piezas que se mueven. `revisarVuelta`: las dos cosas con el mecanismo dando la vuelta, con el ángulo de cada una. |

`revisarChoques` y `revisarVuelta` son generadores: el taller pide el paso siguiente mientras le quede tiempo en el cuadro, y corta cuando quiera.

No cuenta lo que va una dentro de otra a propósito: un eje en su agujero, un pistón en su cilindro, un cardán por su túnel, lo soldado, lo engranado y lo unido por un conector. Dos piezas unidas con una fija cuentan desde los 10 mm que perdona colocarlas.

Pruebas: `tests/unit/medir/`.

Límites: el cárter de un motor chico no está en su forma, así que lo que gira adentro no se juzga. En `revisarVuelta` no se ve lo que pasa entre dos posturas (15° de fábrica). Una pareja de mallas muy detalladas puede tardar unos 200 ms en un solo paso.
