// Arranque · F24 (nodos `motor-propio` y `motor-en-taller`): el enganche del motor que se armó en el taller de motores. BL-T24-CONTRATOS lo deja vacío: FUERZA pone aquí los motores vivos de
// la prueba y PIEZA lo del taller. Nada de este archivo puede traer `src/taller-motores/` a la carga inicial (D-210): su código baja por `src/perezoso/cargador.ts`.
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import type { Contexto } from './contexto';

/** Lo que los motores propios comparten con los demás archivos de enganche (`ctx.motorPropio`). */
export interface MotorPropioEnJuego {
  /** Los motores propios de la prueba en este cuadro, en el orden de las piezas. Vacío fuera de la prueba o sin ninguno. Los leen el sonido y el dibujo. */
  readonly estados: readonly EstadoMotorPropio[];
}

export function registrarMotorPropio(_ctx: Contexto): void {
  // Lo llenan FUERZA y PIEZA.
}
