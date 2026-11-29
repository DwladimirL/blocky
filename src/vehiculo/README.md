Carpeta del nodo `modelo-vehiculo` de MAPA.md.

## Pieza esculpida
- `geometria.ts`: con `PiezaColocada.esculpido`, el volumen, la masa (volumen × densidad), los puntos de unión y la caja que envuelve salen de los puntos de control y los huecos (`src/catalogo/parametricas/esculpido.ts`).
- `colliders-esculpidos.ts`: `convexosDePieza` entrega los convexos de la forma esculpida para la física (hoy la física usa la caja que envuelve; ver `FISICA_USA_CONVEXOS_ESCULPIDOS`).
- `serializacion.ts`: `esculpido` es un campo opcional; si viene mal armado se descarta y la pieza abre sin esculpir (`esculpidosDescartados`).
