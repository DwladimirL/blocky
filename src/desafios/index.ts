// Nodo `desafios` (BL-MJ-8): retos medibles con la creación propia. Cada intento dice «Logrado» o «Falta» con la cifra que lo mide; sin estrellas ni puntajes.
// Lo puro vive aquí (retos, medidores, progreso); la pantalla en `src/ui/desafios.ts` y el enganche con la prueba en `src/arranque/desafios.ts`.
export { DESAFIOS, desafioPorId, crearMedidor } from './catalogo';
export { datosDeCreacion, textoCorto, type DatosCreacion, type Medidor, type MuestraDesafio } from './medir';
export { CLAVE_PROGRESO, guardarProgreso, leerProgreso, progresoDe, progresoVacio, sumarIntento } from './progreso';
