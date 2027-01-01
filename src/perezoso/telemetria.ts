// El trozo de las gráficas de la prueba (BL-VR-59): el panel y el CSV. El registro de muestras (`src/telemetria/muestras.ts`) sigue en la carga inicial. Lo pide `src/telemetria/registro.ts`.
export { PanelTelemetria, limitesPanel, lugarTelemetria } from '../ui/telemetria';
export { csvDeCorrida, nombreCsv } from '../telemetria/csv';
