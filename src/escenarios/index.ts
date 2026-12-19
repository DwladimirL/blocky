// Nodo `escenario-armado` (F12, D-105/D-110): lo que exporta a los demás nodos. La pantalla del modo «Escenario» (BL-T12-MODO) y el enganche en la prueba
// (cierre de F12) leen de aquí; la física de los objetos sueltos y cinemáticos está en `src/fisica/objetos.ts`.
export {
  AlmacenEscenarios,
  exportarEscenario,
  idEscenarioNuevo,
  nombreArchivoEscenario,
  type EscenarioIlegible,
  type OpcionesAlmacenEscenarios,
  type ResultadoAlmacenEscenario,
} from './almacen';
