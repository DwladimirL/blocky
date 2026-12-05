// Nodo `render-escena` (F7, BL-T7-CAPAS, `CapasAnalisis.md`): cómo se pinta una pieza con la capa de esfuerzo encendida, y el material rayado de «sin dato».
// El rayado va en pantalla (por `gl_FragCoord`), no en la textura de la pieza: funciona igual en una caja, una rueda, una pieza esculpida o una fusionada,
// tengan o no coordenadas UV, y su grosor no cambia con la distancia. Un solo programa para todas las piezas rayadas (`customProgramCacheKey`).
import type { Color, MeshToonMaterial } from 'three';

/** Lo que la capa de esfuerzo pide para una pieza: su color (el del tramo), contorno grueso (desde 80 %), insignia «!» (el causante) y rayado (sin dato). */
export interface PinturaCapa {
  color: Color;
  grueso: boolean;
  insignia: boolean;
  rayado: boolean;
}

/** Paso del rayado diagonal en px de pantalla (raya + hueco) y ancho de la raya. */
export const PASO_RAYADO_PX = 12;
export const RAYA_PX = 4;
/** Cuánto tiñe la raya con `--world-outline` (35 %, `CapasAnalisis.md`). */
export const OPACIDAD_RAYA = 0.35;

/**
 * Un material toon igual a `base` con rayas diagonales de `raya` al 35 %. Copia el color, la transparencia y la opacidad de `base`;
 * quien lo pone guarda `base` para devolverlo al quitar la capa.
 */
export function materialRayado(base: MeshToonMaterial, raya: Color): MeshToonMaterial {
  const m = base.clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.blRaya = { value: raya };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 blRaya;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (mod(gl_FragCoord.x + gl_FragCoord.y, ${PASO_RAYADO_PX.toFixed(1)}) < ${RAYA_PX.toFixed(1)}) diffuseColor.rgb = mix(diffuseColor.rgb, blRaya, ${OPACIDAD_RAYA.toFixed(2)});`,
      );
  };
  m.customProgramCacheKey = () => 'bl-rayado';
  m.userData.rayado = true;
  return m;
}
