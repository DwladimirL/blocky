# Planos fijos de antes de F19

Generados una sola vez con el código de `develop` c36294f (F18, el último antes de F19), dos veces con el mismo resultado. **No se regeneran**: son la
prueba de que un plano viejo abre igual (criterio 10 de F19).

- `ejemplos.json`: cada ejemplo del juego (`ejemplosDelTaller`) y cada kit de fábrica (`kit:…`), serializado.
- `exportado.blocky.json`: un plano como lo escribe «Exportar»: el kit del carro, entero, con sus etapas.
- `kit-a-medias.blocky.json`: un kit a medio armar: lo armado y, en `armando`, su referencia.
- `cajon-y-tapa.blocky.json`: el carro de ejemplo con un cajón en corredera y una tapa en bisagra, hechos con «Unir». Fuera del banco quedan rígidos.
- `enlace-f18.txt`: un enlace hecho con `crearEnlace` con un motor chico; `enlace-f18.json`: el vehículo que lleva.
- `medidas.json`: de cada uno, las cifras de su hoja y dónde quedó y cuánto se movió cada cuerpo en 3 s (`medir` de `../simular.ts`), en m.
  `cajon-y-tapa:en-vivo` es el mismo plano con «Mecanismos en vivo» encendido.
