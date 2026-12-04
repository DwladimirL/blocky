Carpeta del nodo `entrada-controles` de MAPA.md.

## F4 · grupos y cámara (BL-T4-TALLER)
- En manejo, `Digit1..9` y `Numpad1..9` mantienen `grupo1..9` y `KeyC` es `camaraSiguiente`; en el taller no hacen nada.
- `controles-tactiles.ts` arma, al entrar al manejo (evento `bl:vehiculo-en-manejo`), un botón por grupo usado (`accion-grupo-N`) y uno de cámara (`accion-camara`); se sueltan al levantar el dedo, al cancelar el toque y al perder el foco.
- Un toque más corto que un cuadro cuenta (`retenidos` en `EstadoEntrada`). «Cámara siguiente» sale como el evento `bl:camara-siguiente`.
