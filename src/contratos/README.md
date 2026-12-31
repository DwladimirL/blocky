Contratos compartidos entre nodos (tipos TypeScript, un archivo por contrato) y sus datos de ejemplo en `ejemplos/`.
`transmision.ts` (F19): la transmisión armada; la marcha **pedida** es de `manejo-vehiculo` y la **puesta**, de `transmision-armada`. `vivos.ts` (F19): qué articulaciones se mueven al manejar.
`kit.ts` (F18): las etapas de un kit se leen siempre con `etapasDe`, que las ajusta al vehículo; el nombre de una etapa es texto de otra persona y se escribe con `textContent` o escapado.
`relaciones.ts` (F22): dónde queda una pieza respecto de otra; no une nada, la unión va aparte. `aspecto.ts` (F20): el color y el acabado de una pieza, por id.
`vista-piezas.ts` e `inspector.ts` (F20): lo que se ve, el corte, las poses pasajeras y cómo dar de alta una sección del panel; nada de eso va en el plano.
`pasos.ts` (F23): lo que se le hizo a una pieza, en orden; léelos con `pasosDePieza`, que también entiende los `rasgos` de F16. Las cotas viven en `rasgos.ts`, en el rasgo que nombra su `a`.
