// Nodo `escenario-armado` (F12, D-105/D-110): lo que exporta a los demás nodos. La pantalla del modo «Escenario» (BL-T12-MODO) y el enganche en la prueba
// (cierre de F12) leen de aquí; la física de los objetos sueltos y cinemáticos está en `src/fisica/objetos.ts`.
export {
  AlmacenEscenarios,
  abrirAlmacenEscenarios,
  claveUltimoAbierto,
  escenarioAAbrir,
  fijarUltimoAbierto,
  leerUltimoAbierto,
  exportarEscenario,
  idEscenarioNuevo,
  nombreArchivoEscenario,
  TiendaMemoria,
  type AlmacenClaves,
  type EscenarioIlegible,
  type OpcionesAlmacenEscenarios,
  type ResultadoAlmacenEscenario,
  type TiendaEscenarios,
} from './almacen';
// BL-T12-ARREGLOS (pedido de BL-T12-MODO): el editor del escenario (puro, sin DOM) y sus cifras.
export * from './editor-escenario';
