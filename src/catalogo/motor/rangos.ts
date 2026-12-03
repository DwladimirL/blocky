// Rangos del motor de cilindros (D-32, `motor-cilindros`): hasta dónde se puede mover cada elección.
import type { RangosMotorCilindros } from '../../contratos/catalogo';

export const RANGOS_MOTOR: RangosMotorCilindros = {
  cilindros: [1, 12],
  diametroMm: [40, 120],
  carreraMm: [40, 120],
  anguloBancadaGrados: [-90, 90],
  pasoAnguloGrados: 15,
  largoBloqueMm: 1600,
};

/** Grosor de la pared entre dos cilindros, en mm. */
export const PARED_ENTRE_CILINDROS_MM = 8;
/** Distancia del cigüeñal a donde la bancada ya es un cilindro redondo, en mm: con ella se ve si dos bancadas se tocan. */
export const RADIO_DEL_BLOQUE_MM = 150;
