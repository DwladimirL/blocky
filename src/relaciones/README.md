# `src/relaciones/` · relaciones de posición y mover un mecanismo (F22)

Cálculo puro: dónde queda una pieza cuando se le pide que una cara, un eje, una arista o un punto suyo quede de cierta manera respecto de otro, y a dónde va un mecanismo cuando se jala una de sus piezas. Nada aquí dibuja, lee teclas ni escribe el grafo: todo devuelve posturas y el taller decide. Una relación de posición no es una unión: acomoda, no sujeta.

| Archivo | Qué hace |
|---|---|
| `tipos.ts` | Reexporta el contrato (`src/contratos/relaciones.ts`): `Referencia`, `RelacionPosicion`, `EstadoRelacion`, `Pose`, `Libertad` y `relacionesPosibles`. |
| `forma.ts` | `formaDePieza`: las caras planas, los cilindros y las aristas de una pieza, sacados de su forma. |
| `referencia.ts` | `tocar`: qué cara, eje, arista o punto toca un rayo, listo para guardarse. `ponerReferencia`: encuentra lo guardado en la pieza de ahora, o null si ya no está. |
| `ecuaciones.ts` | Las ecuaciones de cada relación. Un eje macizo «pegado» a una cara queda tocándola; el de un agujero queda en ella. |
| `resolver.ts` | `crearRelacion`, `resolverRelaciones` (todo o nada: si algo choca, dice cuáles y no mueve nada), `resolverJuntas` (lo mismo con varios cuerpos a la vez: `centra`, qué parejas van centradas; `evita`, una postura que cuesta; `firmes`, relaciones que no se voltean), `estadoDeRelaciones`, `libertadDe`, `libertadDondeEsta`, `libertadConLosSuyos` (con lo suelto relacionado moviéndose también), `loQueSeAcomoda` y `piezasEnPoses`. Lo unido con fijas o soldado se mueve entero. |
| `arrastre.ts` | `Mecanismo`: `agarrar` y `arrastrar` mueven lo que está unido con bisagras, correderas, engranajes, correas, cremalleras y levas, con sus topes; `girar` lo mueve sin el dedo («Dar una vuelta» y las flechas); `volver` lo deja como estaba. |
| `nucleo/minimos.ts` | Mínimos cuadrados con amortiguación; `rendirse` corta un intento que ya no mejora. No sabe de piezas. |

Pruebas: `tests/unit/relaciones/`.

Límites: `Mecanismo` no sigue una unión rota ni pasa el giro por las bridas de la transmisión. El ritmo en una tablet no está medido.
