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

// — Carro (BL-T1-CARRO): suspensión, agarre, dirección y freno por rueda. Las usan la física y las cifras de stats. —

/** Par de freno por rueda con el pedal a fondo, en N·m. El agarre lo limita antes en suelo firme. */
export const PAR_FRENO_NM = 700;
/** Ángulo de las ruedas delanteras con el carro quieto, en grados. */
export const ANGULO_GIRO_MAX_GRADOS = 32;
/** A esta velocidad el ángulo máximo baja a la mitad (m/s). Más rápido, la dirección se cierra: menos vuelco. */
export const VELOCIDAD_GIRO_REF_MS = 12;
/** El volante no pasa del ángulo con que el carro pediría esta fracción de μ·g de aceleración lateral: pasado eso, derrapa sin girar sobre su eje. */
export const FACTOR_GIRO_AGARRE = 1.3;
/** Qué tan rápido gira el volante hacia lo pedido, en °/s. */
export const VELOCIDAD_VOLANTE_GRADOS_S = 220;
/** Una rueda delantera está a más de esto por delante del centro de masa, en m. */
export const UMBRAL_DELANTERA_M = 0.1;

/** Rigidez y recorrido de suspensión si la pieza no los declara (carros de ejemplo viejos). */
export const RIGIDEZ_DEFECTO_NM = 30000;
export const RECORRIDO_DEFECTO_M = 0.2;
/** Agarre de neumático (μ) si la pieza no lo declara. */
export const AGARRE_DEFECTO = 1;
/** Fracción del amortiguamiento crítico de cada rueda. */
export const AMORTIGUAMIENTO_RELATIVO = 0.55;
/** Con el recorrido agotado, la suspensión se endurece (tope de goma): múltiplo de la rigidez. */
export const FACTOR_TOPE = 8;

/** Deslizamiento lateral (v lateral / v adelante) donde el neumático llega a su tope de agarre. */
export const DESLIZAMIENTO_PICO = 0.18;
/** Las ruedas que no giran agarran de lado un poco más que las delanteras: al límite el carro empuja recto (subvira) en vez de girar sobre sí mismo. */
export const FACTOR_AGARRE_LATERAL_TRASERO = 1.2;
/** Velocidad mínima con que se mide el deslizamiento, en m/s: evita dividir por ~0 al arrancar. */
export const VELOCIDAD_MIN_DESLIZAMIENTO_MS = 2;
/** El freno y la tracción nunca bajan de esta fracción del agarre aunque el neumático derrape de lado. */
export const PISO_LONGITUDINAL = 0.25;
/** Altura (fracción de la que hay al centro de masa) donde actúan las fuerzas del neumático: 1 = sin cabeceo. */
export const ALTURA_FUERZA_LONGITUDINAL = 1;
export const ALTURA_FUERZA_LATERAL = 0.45;

/** Velocidad de referencia para la distancia de frenado y el radio de giro, en km/h. */
export const VELOCIDAD_FRENADO_REF_KMH = 60;
export const VELOCIDAD_GIRO_CIFRA_KMH = 10;
