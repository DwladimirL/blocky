// Contrato del nodo `mecanismos-vivos` (F19, D-178, BL-T19-CONTRATOS): qué articulaciones hechas a mano se mueven al manejar y cuáles quedan rígidas, con su motivo. Lo calcula
// `src/fisica/vivos.ts` y lo usa la física de la prueba. Solo tipos y constantes.
import type { Uid } from './comunes';

/**
 * Por qué una articulación queda rígida: `sin-soltar`, no lleva `Union.viva` (un plano de antes, o «Rígida al manejar»); `rueda`, cuelga de ella una rueda en el suelo sin resorte
 * ni actuador; `formula`, es de un motor o una caja armados, que van por fórmula; `banco`, tiene engranajes, correas, levas o escape; `tope`, hay más de `MAX_VIVAS`; `se-abrio`, se
 * separó demasiado durante la prueba.
 */
export type RazonRigida = 'sin-soltar' | 'rueda' | 'formula' | 'banco' | 'tope' | 'se-abrio';

/** Las que se mueven a la vez: pasado el tope quedan rígidas las que menos masa mueven. */
export const MAX_VIVAS = 40;
/** Una que se abre más de esto durante `SE_ABRE_S` seguidos queda rígida donde está. */
export const SE_ABRE_MM = 250;
export const SE_ABRE_S = 0.5;

export const MOTIVOS_RIGIDA: Record<RazonRigida, string> = {
  'sin-soltar': 'Está puesta como rígida al manejar.',
  rueda: 'Lleva una rueda que carga el vehículo y nada la sostiene: ponle un resorte o un actuador.',
  formula: 'Es de un motor o de una caja que se calculan enteros.',
  banco: 'Lleva engranajes, correas, levas o un escape: su sitio es el banco.',
  tope: `Hay más de ${MAX_VIVAS} que se mueven: esta es de las que menos masa llevan.`,
  'se-abrio': 'Se estaba separando y quedó rígida donde estaba.',
};

export interface ArticulacionRigida {
  union: Uid;
  razon: RazonRigida;
}

/** El reparto al empezar la prueba. Las uniones que no son articulaciones hechas a mano no salen en ninguna de las dos. */
export interface RepartoVivas {
  vivas: ReadonlySet<Uid>;
  rigidas: readonly ArticulacionRigida[];
}

/** Vigila las vivas durante la prueba. */
export interface VigiaVivas {
  /** Recibe cuánto está abierta cada una, en mm, y lo que duró el paso, en s. Devuelve las que tienen que quedar rígidas desde ahora; cada una sale una sola vez. */
  paso(aperturasMm: ReadonlyMap<Uid, number>, dtS: number): ArticulacionRigida[];
}
