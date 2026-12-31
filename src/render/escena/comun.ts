// `src/render/escena/` · lo que comparten las capas de la escena: tipos, tokens y medidas.
import type { LineSegments, Quaternion, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CamaraSeguimiento } from '../camara-seguimiento';
import type { Uid } from '../../contratos/comunes';
import type { SesionClima } from '../../contratos/clima';
import type { DuenoDePoses, PosesTaller } from './vista-tipos';

/** En el banco, qué fracción del alto libre ocupa lo que se encuadra (el motor en corte o el vehículo), y desde dónde se mira: tres cuartos, adelante y arriba. */
export const FRACCION_ENCUADRE_BANCO = 0.55;

/** F17: la cámara «Motor»: su campo de visión y qué parte del alto libre llena el motor (de sobra para que se vea transparente). */
export const ID_CAMARA_MOTOR = 'camara:motor';

export const CAMPO_CAMARA_MOTOR_GRADOS = 45;

/** F17: lo que sigue la cámara «Motor»: la caja del motor y desde dónde se mira, en el marco del vehículo, y una pieza de su cuerpo. */
export interface MiraMotor {
  pieza: Uid;
  centro: Vector3;
  radio: number;
  direccion: Vector3;
}

export function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/** BL-VR-19 (`Dano.md` DA2): una fila de la hoja del daño para la escena: la pieza y su número. */
export interface FilaInsigniaDano {
  pieza: Uid;
  n: number;
}

export interface Marcas {
  /** F18 (D-165): lo suelto, por grupos de piezas unidas entre sí: cada uno lleva un anillo doble en el suelo y la placa de la cadena abierta. */
  sueltas?: readonly (readonly Uid[])[];
  /** La altura del suelo donde van los anillos (el piso de la mesa), en m. */
  sueloM?: number;
  sinEnergia?: Uid[];
  faltantes?: Uid[];
  resaltada?: Uid | null;
  aQuitar?: Uid | null;
  origenCable?: Uid | null;
  /** Piezas elegidas con la herramienta de forma o de soldar: se tiñen con el acento. */
  seleccion?: Uid[];
  /** Dibuja el lado móvil de cada actuador en su posición de reposo (D-39), en vez de como se armó. */
  reposo?: boolean;
  /** La pieza anclada a la mesa del banco (D-44): se ve con un aro de acento. */
  ancla?: Uid | null;
}

export interface Impacto {
  pieza: Uid;
  /** Punto en el marco del vehículo. */
  punto: Vector3;
  /** Normal de la cara tocada, en el marco del vehículo. */
  normal: Vector3;
}

/** F15: lo que guarda la escena mientras hay una repetición abierta. */
export interface RepeticionAbierta {
  abriendo: boolean;
  /** Abierta desde el taller: cómo devolver su vista. null desde la prueba. */
  vistaTaller: (() => void) | null;
  orbitaActiva: boolean;
  seguimiento: CamaraSeguimiento;
  camaraActiva: number;
  posicion: Vector3;
  giro: Quaternion;
  bancoListo: boolean;
  miraBanco: Vector3;
  tiempoPrueba: number;
  clima: SesionClima;
  cielo: string;
  /** El tiempo de la prueba al abrir y el que se dibuja ahora, en s, y el de las partículas al abrir. */
  relojInicialS: number;
  relojS: number;
  relojClimaS: number;
  libre: OrbitControls;
  camara: 'libre' | number;
  /** Dónde está el vehículo ahora: la cámara libre se mueve con él. */
  ancla: Vector3;
}

/** Una soldadura del taller: su contorno, el que queda con el motor en corte (sin las piezas de él) y los trozos en que la parten las poses o la capa de vista. */
export interface SoldaduraDibujada {
  uids: readonly Uid[];
  linea: LineSegments;
  resto: LineSegments | null;
  trozos: { firma: string; linea: LineSegments }[];
  /** El contorno de algunas de sus piezas, donde las dejó `construirTaller`. */
  de: (uids: readonly Uid[]) => LineSegments;
}

/** Las poses de paso puestas ahora y de quién son. */
export interface PosesPuestas {
  dueno: DuenoDePoses;
  mapa: PosesTaller;
  /** El vehículo con que se tomaron, para saber si cambió. */
  vehiculo: string;
}

/** El rayo dio en la tapa del corte de una pieza. */
export interface ToqueEnTapa {
  enTapa: Uid;
  point: Vector3;
  normal: Vector3;
  distance: number;
}
