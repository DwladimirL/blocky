// El trozo de la física (D-124, BL-T14-CARGA): lo que la prueba y el taller usan de Rapier, juntos detrás de un `import()`.
// Solo lo importa `cargar.ts` con `import('./modulo-fisica')`; nadie del arranque lo importa de forma estática (`tests/unit/f14/imports-taller.test.ts`).
// Con él vienen Rapier compat (su WebAssembly va en base64 dentro del JS), `simulacion.ts`, `manejo/prueba.ts` (con el intérprete de lógica) y los convexos de malla.
export { iniciarRapier, SimulacionVehiculo } from './simulacion';
export { SesionPrueba } from '../manejo/prueba';
export { mallaConConvexos } from '../vehiculo/colliders-malla';
