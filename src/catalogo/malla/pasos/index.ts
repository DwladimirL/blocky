// Nodo `pasos-pieza` (F23, D-199): los pasos de una pieza, de la receta a la malla. El contrato está en `src/contratos/pasos.ts`; la pantalla es de BL-T23-PASOS.
export { CachePasos, TOPE_CACHE_FORMAS, TOPE_CACHE_TRIANGULOS } from './cache';
export { apagarPaso, cambiarPaso, dependencias, idDePasoLibre, insertarPaso, moverPaso, MOTIVOS_LISTA, pasoNuevo, ponerDibujos, quitarPaso, type CambioPaso, type ResultadoLista } from './lista';
export { CERCA_MM, EXACTA_MM } from './lugares';
export { aplicarPasos, choqueDePasos, conChoqueDePasos, convexosDePasos, huecoSinDetalle, fundirPasos, partidaDePasos, pasosARasgos, referenciasAAristas, referenciasACaras, type ChoqueDePasos, type ResultadoAplicarPasos } from './pieza';
export { MOTIVOS_PASO, rehacerPasos, type EstadoPasoRehecho, type FallaPasos, type OpcionesRehacer, type ResultadoRehacer } from './rehacer';
