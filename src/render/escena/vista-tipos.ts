// `src/render/escena/` · lo que un nodo le da a la escena para mirar el taller de otra manera sin tocar el vehículo (D-189, D-190, D-195).
import type { Mesh, Plane } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';

/** Dónde se dibuja una pieza, en el marco del vehículo: `posicion` en m y `giro` como cuaternión unitario x, y, z, w. */
export interface PoseTaller {
  posicion: Vec3;
  giro: readonly [number, number, number, number];
}

/** Una pose por pieza; la que falta se queda donde se armó. */
export type PosesTaller = ReadonlyMap<Uid, PoseTaller>;

/** Por qué la escena cerró las poses: las tomó otro, cambió el vehículo o empezó la prueba. */
export type MotivoDeCierre = 'otro-dueno' | 'vehiculo' | 'prueba';

/** Quien mueve piezas de paso: arrastrar el mecanismo o la vista explotada. Solo uno a la vez. */
export interface DuenoDePoses {
  id: string;
  /** Las piezas ya volvieron a su sitio cuando se llama. No se llama al soltarlas uno mismo. */
  alCerrar?(motivo: MotivoDeCierre): void;
}

/** Lo que recibe el dueño de las poses. Cuando deja de ser vigente, no hace nada. */
export interface ControlDePoses {
  readonly vigente: boolean;
  /** Dibuja estas poses en lugar de las de antes. Falso, sin cambiar nada, si ya no es vigente o si una pose no tiene números válidos. */
  poner(poses: PosesTaller): boolean;
  /** Devuelve todo a su sitio y deja libre el lugar. */
  soltar(): void;
}

/** Cómo se ve una pieza en el taller (`VerYCorte.md`). */
export type ModoDePieza = 'maciza' | 'transparente' | 'lineas' | 'oculta';

/** Una pieza dibujada en el taller, como quedó. No se guarda: `construirTaller` hace mallas nuevas. */
export interface PiezaDibujada {
  uid: Uid;
  malla: Mesh;
  modo: ModoDePieza;
  /** ¿La corta el plano? */
  cortada: boolean;
}

/** La capa de «Ver»: el modo de cada pieza y el plano de corte. La escena la lee al rehacer el taller y en `refrescarVista()`. */
export interface CapaVista {
  modoDe(uid: Uid): ModoDePieza;
  /** El corte: se ve lo que queda del lado de la normal del plano. `entera`: las piezas que no se cortan. null: sin corte. */
  corte: { plano: Plane; entera?(uid: Uid): boolean } | null;
  /** Tras aplicarla, para dibujar la tapa sobre estas mallas (en `Escena.scene`). Vacía al empezar la prueba o al quitar la capa: la tapa se va. */
  alAplicar?(piezas: readonly PiezaDibujada[]): void;
}

/** `VerYCorte.md`: cuánto se ve una pieza transparente, la misma si está elegida, y sus bordes. */
export const OPACIDAD_TRANSPARENTE = 0.17;
export const OPACIDAD_TRANSPARENTE_ELEGIDA = 0.42;
export const OPACIDAD_BORDE_TRANSPARENTE = 0.5;
