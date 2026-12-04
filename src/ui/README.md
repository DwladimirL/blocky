Carpeta del nodo `interfaz-informacion` de MAPA.md.

## F4 · mecanismos y banco (BL-T4-TALLER)
`hud-mecanismos.ts` (puro): una línea por actuador con grupo (posición en ° o m y si llegó), avisos `sin-fuerza`, `objetivo-recortado` y `sin-energia` con su cifra, y el panel del banco (rpm, N·m, kW). `panel-motor.ts` suma las secciones «Mecanismo» y «Banco de pruebas»; `mecanismos.css` trae su estilo y el del medidor de FPS (siempre en la barra).

## F4 · ruedas y diagnóstico en pantalla (BL-T4-VISTA)
- `panel-motor.ts` suma la sección «Rueda» (`.bl-rueda`, `rueda.css`): radio y ancho con deslizador, − y + (de a 5 cm, dentro de `rangosRueda`) y la vista previa ▲▼ de seis cifras con unidad (par en esta rueda, fuerza en el suelo, aceleración, velocidad máxima, frecuencia y hundimiento). La «dureza» del contrato visual queda fuera: `vehiculo` no la tiene.
- `Interfaz.mostrarDiagnostico(d: Diagnostico | null)` + `diagnostico-html.ts` (puro) + `diagnostico.css`: el aviso `.bl-diag` con la cifra, la insignia «!» del causante y, en el taller, «estimado sin simular». También se puede mostrar con el evento del documento `bl:diagnostico`.
- Avisos de mecanismos de una sola fuente: `hud-mecanismos.ts` toma el criterio (`esfuerzoPedido` contra `esfuerzoMax`) y el texto (`textoAvisoActuador`) de la física; el aviso emergente que repite al del HUD no sale (`Interfaz.aviso`).
