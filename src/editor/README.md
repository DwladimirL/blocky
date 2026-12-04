Carpeta del nodo `editor-construccion` de MAPA.md.

## Esculpir (`esculpido-piezas`, D-29)
- `esculpir.ts`: funciones puras que calculan el grafo nuevo al mover o sumar un punto de control, restar un hueco de caja o de cilindro, o volver a la forma de fábrica. Rechazan una cara invertida, un hueco que parte la pieza y la cara de una unión que se pierde; no tocan el modelo.
- `taller.ts` (herramienta «Esculpir»): arrastre de puntos con ratón o dedo (grilla de 0,125 m o libre de 0,01 m), botones − y + como alternativa de teclado y toque, y un solo paso de deshacer por gesto.
- `forma.ts`: `reemplazarYAcomodar` compartido con el esculpido (las piezas pegadas se corren con los puntos de unión). El esculpido le pasa su propia regla (`seguir`).
- Pivote fijo al esculpir (BL-VR-3): mover un punto no corre a las vecinas con el centro de la cara. Cada vecina se queda donde está y solo avanza o retrocede por su eje de unión hasta apoyarse en lo más alto de la cara nueva que tiene debajo; si la cara ya no queda debajo, o un hueco corrió el punto, sigue al punto como antes. Los choques del taller usan la caja justa de los puntos de una pieza esculpida (`cajaParaChoque` en `candidata.ts`), no la envolvente centrada de la física.

## Encaje en los ejes de la pieza (BL-VR-3)
`orientarEnPunto` (`candidata.ts`): la pieza nueva se alinea en los ejes de la pieza a la que se engancha (snap to local axes), no en los del vehículo. Sobre un bloque girado queda con su mismo giro, cara con cara. Como la rotación se guarda en ángulos XYZ de a 15° (D-21), se elige el giro sobre la normal más cercano al pedido que se escribe así sin error.

## F4 · actuador (BL-T4-TALLER)
`actuador.ts` (puro): `cambiarActuador` (grupo 1–9 o ninguno, modo, reposo y activo recortados al recorrido), `filasDeActuador` (▲▼ de recorrido, esfuerzo y tiempo de despliegue), `tambienMueve`. Una pieza actuador nueva se coloca con su configuración escrita (`configuracionInicial`).

## F4 · rueda (BL-T4-VISTA)
`rueda.ts` (puro): `cambiarRueda` (radio y ancho dentro de `rangosRueda`, de a 5 cm, con el aviso «El radio va de 0,2 a 0,8 m.»), `cifrasDeRueda` y `filasDeRueda` (▲▼ de par, fuerza en el suelo, aceleración, velocidad, frecuencia y hundimiento). «Ajustar» una rueda abre su sección en el panel; el cambio entra por `ModeloVehiculo.fijarRueda`, un solo paso de deshacer.
