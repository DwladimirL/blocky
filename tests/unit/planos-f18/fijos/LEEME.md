# Planos fijos de antes de F18

Generados una sola vez con el código de `main` eb0ebc4 (F17, el último antes de F18), dos veces con el mismo resultado. **No se regeneran**: son la
prueba de que un plano viejo abre igual (criterio 8 de F18).

- `ejemplos.json`: cada ejemplo del juego (`ejemplosDelTaller`), serializado.
- `motor-chico.blocky.json`: un plano como lo escribe «Exportar»: un motor chico de F17 armado pieza por pieza con el encaje, con medidas elegidas,
  en un conjunto y listo para girar.
- `dibujos.blocky.json`: el carro de F16 con dibujos en una cara, su forma de partida, una unión hecha con un botón, material, nombre propio y daño.
- `enlace-f17.txt`: un enlace hecho con `crearEnlace` con ese motor chico; `enlace-f17.json`: el vehículo que lleva.
- `marcha.json`: dónde quedó cada cuerpo de cada uno tras 3 s a fondo (`marcha` de `../../planos-f16/simular.ts`), en m.
- `suelta.blocky.json`: el carro de ejemplo con un bloque sin unir a 20 m; `suelta-velocidad.json`: a cuánto iba a los 5 s a fondo, con el bloque y sin
  él. Lo suelto lo frenaba sin tocarlo. `D-165` lo arregla: este plano andará más rápido, y es la única excepción declarada del criterio 8.
