Carpeta del nodo `editor-construccion` de MAPA.md.

## Esculpir (`esculpido-piezas`, D-29)
- `esculpir.ts`: funciones puras que calculan el grafo nuevo al mover o sumar un punto de control, restar un hueco de caja o de cilindro, o volver a la forma de fábrica. Rechazan una cara invertida, un hueco que parte la pieza y la cara de una unión que se pierde; no tocan el modelo.
- `taller.ts` (herramienta «Esculpir»): arrastre de puntos con ratón o dedo (grilla de 0,125 m o libre de 0,01 m), botones − y + como alternativa de teclado y toque, y un solo paso de deshacer por gesto.
- `forma.ts`: `reemplazarYAcomodar` compartido con el esculpido (las piezas pegadas se corren con los puntos de unión).

## F4 · actuador (BL-T4-TALLER)
`actuador.ts` (puro): `cambiarActuador` (grupo 1–9 o ninguno, modo, reposo y activo recortados al recorrido), `filasDeActuador` (▲▼ de recorrido, esfuerzo y tiempo de despliegue), `tambienMueve`. Una pieza actuador nueva se coloca con su configuración escrita (`configuracionInicial`).

## F4 · rueda (BL-T4-VISTA)
`rueda.ts` (puro): `cambiarRueda` (radio y ancho dentro de `rangosRueda`, de a 5 cm, con el aviso «El radio va de 0,2 a 0,8 m.»), `cifrasDeRueda` y `filasDeRueda` (▲▼ de par, fuerza en el suelo, aceleración, velocidad, frecuencia y hundimiento). «Ajustar» una rueda abre su sección en el panel; el cambio entra por `ModeloVehiculo.fijarRueda`, un solo paso de deshacer.
