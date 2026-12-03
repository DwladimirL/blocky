// Datos de ejemplo de `EstadoFisico` y `Telemetria`: un cuerpo quieto en el origen.
import type { EstadoFisico, Telemetria } from '../fisica';

export const ESTADO_FISICO_EJEMPLO: EstadoFisico = {
  paso: 1,
  tiempoS: 1 / 60,
  cuerpos: [{ id: 0, piezas: ['b1'], posicion: [0, 0.4, 0], rotacion: [0, 0, 0, 1], velocidadLineal: [0, 0, 0], velocidadAngular: [0, 0, 0] }],
  fuerzas: [],
  contactos: [],
};

export const TELEMETRIA_EJEMPLO: Telemetria = { velocidadKmh: 36, altitudM: 0.4, aceleracionG: 0.2, inclinacionGrados: 2, tiempoPasoMs: 0.8 };

/** La telemetría con la bisagra `a1` de `PUERTA_EJEMPLO` a medio camino de 0° a 90° (D-39). */
export const TELEMETRIA_ACTUADORES_EJEMPLO: Telemetria = {
  ...TELEMETRIA_EJEMPLO,
  actuadores: [{ uid: 'a1', unidad: 'grados', posicion: 45, objetivo: 90, velocidad: 90, esfuerzo: 60, esfuerzoMax: 200, llego: false }],
};

/** La telemetría del banco de pruebas (D-44): el motor `m1` frenado en la mesa. potenciaKW = par × rpm × 2π / 60 / 1000. */
export const TELEMETRIA_BANCO_EJEMPLO: Telemetria = {
  ...TELEMETRIA_EJEMPLO,
  velocidadKmh: 0,
  ejesBanco: [{ uid: 'm1', rpm: 1000, parNm: 60, potenciaKW: (60 * 1000 * 2 * Math.PI) / 60 / 1000 }],
};
