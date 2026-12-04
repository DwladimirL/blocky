Carpeta del nodo `render-escena` de MAPA.md.

## F4 · cámaras (BL-T4-TALLER)
`camaras.ts` (puro): lista de cámaras (persecución + cada pieza cámara, mira hacia su +Z con su campo de visión), `camaraSiguiente`, `encuadreDeCamara` y `piezasQueEnvuelven` (los sólidos que contienen la cámara se dibujan transparentes). `escena.ts` dibuja el taller con el reposo de los actuadores y resalta piezas en amarillo o rojo por aviso.

## F4 · ruedas y diagnóstico (BL-T4-VISTA)
`rueda-dibujo.ts` (puro): una rueda con medida elegida se dibuja con la misma medida que usa la física (`medidaDeRueda`, la de `parametrosDeRueda`). `marcas-diagnostico.ts` (puro) + `Escena.marcarPiezas(d: Diagnostico | null)`: pinta cada pieza por su `uid` (amarillo desde el 80 %, rojo al pasar, contorno a escala 1,10 y la insignia «!» en el causante), en el taller (estimado) y en la prueba (en vivo). Los tokens `--diag-cerca` y `--diag-pasado` llegan con la tanda 4; mientras, `--accent-edge` y `--worse`.
