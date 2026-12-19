Carpeta del nodo `desafios` de MAPA.md (BL-MJ-8).

- `catalogo.ts`: los cinco retos (`DESAFIOS`) y `crearMedidor(id, datos)`.
- `retos/`: un archivo por reto, con su `Desafio` y su medidor (cuesta, carga, volar, frenar, reloj).
- `medir.ts`: la muestra que llega de la prueba (`MuestraDesafio`: tiempo, posición del chasis, velocidad, escapes del banco), `datosDeCreacion` y cómo se arma un `ResultadoIntento`.
- `progreso.ts`: estado y mejor cifra de cada reto en `localStorage` (`blocky.desafios.progreso`).

Cada reto dice «Logrado» o «Falta» con su cifra y unidad (contrato `src/contratos/desafios.ts`). Los medidores no tocan la física: leen la telemetría.
