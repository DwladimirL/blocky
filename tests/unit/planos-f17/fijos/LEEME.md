# Planos fijos de antes de F17

Generados una sola vez con el código de `develop` fd1cbca (el último antes de F17), dos veces con el mismo resultado. **No se regeneran**: son la
prueba de que un plano viejo abre igual (criterio 9 de F17).

- `ejemplos.json`: cada ejemplo del juego (`ejemplosDelTaller`), serializado; entre ellos «Mi primer motor» (`primer-motor`).
- `exportado.blocky.json`: un plano como lo escribe «Exportar»: el carro de F16 con dibujos en una cara, su forma de partida, una unión hecha con un botón,
  material, nombre propio y daño.
- `enlace-f16.txt`: un enlace hecho con `crearEnlace`: «Mi primer motor» más una viga, una varilla y un engranaje puestos con el encaje de F16 (eje en
  agujero) y un bloque; `enlace-f16.json`: el vehículo que lleva.
- `marcha.json`: dónde quedó cada cuerpo de cada uno tras 3 s a fondo (`marcha` de `../../planos-f16/simular.ts`), en m.
