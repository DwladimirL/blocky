# Planos fijos de antes de F20

Generados una sola vez con el código de `develop` 3855d5d (F19, el último antes de los contratos de F20, F22 y F23), dos veces con el mismo resultado. **No se
regeneran**: son la prueba de que un plano viejo abre igual.

- `ejemplos.json`: cada ejemplo del juego (`ejemplosDelTaller`) y cada kit de fábrica (`kit:…`), serializado.
- `todo.blocky.json`: el carro con un dibujo en un bloque, un conjunto de dos vigas chicas con sus medidas, una bisagra que se mueve al manejar y un kit de una etapa.
- `transmision.blocky.json`: el chasis de escalera con su acople, su caja, su cardán y su diferencial, un ajuste a mano y el interruptor «Irrompible».
- `enlace-f19.txt`: un enlace hecho con `crearEnlace` con el vehículo de `todo.blocky.json`.
- `medidas.json`: de cada uno, las cifras de su hoja y dónde quedó y cuánto se movió cada cuerpo en 3 s (`medir` de `../simular.ts`), en m.
