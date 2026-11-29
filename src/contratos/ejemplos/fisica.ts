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
