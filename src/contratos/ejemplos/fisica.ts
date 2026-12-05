// Datos de ejemplo de `EstadoFisico` y `Telemetria`: un cuerpo quieto en el origen.
import { periodoPenduloS, potenciaDeParKW } from '../catalogo';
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

/**
 * Telemetría del banco con dinamómetro (F6): el motor de cilindros `mc1` frenado con 150 N·m a 4150 rpm, con dos puntos ya medidos de su curva,
 * y el escape `x1` de 0,994 m que avanzó 15 dientes (≈ 30 s de prueba).
 */
export const TELEMETRIA_DINAMOMETRO_EJEMPLO: Telemetria = {
  ...TELEMETRIA_BANCO_EJEMPLO,
  ejesBanco: [{ uid: 'mc1', rpm: 4150, parNm: 150, potenciaKW: potenciaDeParKW(150, 4150) }],
  escapesBanco: [{ uid: 'x1', periodoS: periodoPenduloS(0.994), dientesAvanzados: 15 }],
  dinamometro: {
    uid: 'mc1',
    cargaNm: 150,
    rpm: 4150,
    parNm: 150,
    potenciaKW: potenciaDeParKW(150, 4150),
    curvaMedida: [
      { rpm: 800, parNm: 132.5, potenciaKW: potenciaDeParKW(132.5, 800) },
      { rpm: 4150, parNm: 176.6, potenciaKW: potenciaDeParKW(176.6, 4150) },
    ],
  },
};
