# Planos fijos de antes de F24

Generados una sola vez con el código de `develop` 64e3163 (el último antes de los contratos de F24), dos veces con el mismo resultado. **No se regeneran**: son la prueba de
que un plano viejo abre igual.

- `ejemplos.json`: cada ejemplo del juego (`ejemplosDelTaller`, menos los de las capas) y cada kit de fábrica (`kit:…`), serializado.
- `transmision.blocky.json`: el chasis de escalera con su acople, su caja, su cardán y su diferencial.
- `taller-tecnico.blocky.json`: el carro con una pieza con pasos, color y acabado, y cinco relaciones.
- `enlace-f23.txt`: un enlace hecho con `crearEnlace` con el vehículo de `taller-tecnico.blocky.json`.
- `medidas.json`: de cada uno, las cifras de su hoja y dónde quedó y cuánto se movió cada cuerpo en 3 s (`medir` de `../../planos-f19/simular.ts`), en m.
