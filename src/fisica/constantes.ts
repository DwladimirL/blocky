// Constantes de la física simplificada (D-9). Las usan `simulacion-fisica` y `calculo-stats`,
// para que la estimación (D-6) y la medida salgan de las mismas fórmulas.
import type { Box3 } from 'three';

export const PASO_FISICA_S = 1 / 60;
export const DENSIDAD_AIRE_NIVEL_MAR = 1.225;
/** Resistencia a la rodadura (adimensional). */
export const COEF_RODADURA = 0.015;
/** Coeficiente de arrastre por el área frontal de la caja envolvente. */
export const COEF_ARRASTRE = 0.9;

/** Área frontal (vista desde adelante) de la caja del vehículo, en m². */
export function areaFrontalM2(caja: Box3): number {
  if (caja.isEmpty()) return 0;
  return Math.max(0, caja.max.x - caja.min.x) * Math.max(0, caja.max.y - caja.min.y);
}
