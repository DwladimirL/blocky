// Taller de motores (F21) · cómo refleja la luz cada metal del motor.
import { DoubleSide } from 'three';

/** Los acabados. El color lo pone cada pieza; esto dice cuánto refleja y qué tan pulida está. */
export const ACERO = { metalness: 0.92, roughness: 0.26 } as const;
export const HIERRO = { metalness: 0.65, roughness: 0.42 } as const;
export const ALUMINIO = { metalness: 0.7, roughness: 0.36 } as const;
export const TUBO = { metalness: 0.9, roughness: 0.28, side: DoubleSide } as const;
