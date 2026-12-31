// Nodo `relaciones` (F22): los datos de las relaciones de posición. Una relación dice dónde queda una pieza respecto de otra; no une nada: la unión (`Union`) es física y va aparte.
// Los tipos nacen aquí y el bloque de contratos los pasará a `src/contratos/`. Solo tipos y constantes; todo se puede escribir en un plano (JSON).
import type { Quat, Uid, Vec3 } from '../contratos/comunes';

/** `cara`: una cara plana. `eje`: el eje de un cilindro, de un agujero o de un borde redondo. `arista`: un borde recto. `punto`: una esquina. */
export type ClaseReferencia = 'cara' | 'eje' | 'arista' | 'punto';

/**
 * Algo que se tocó de una pieza, en el marco de esa pieza (el de su posición y su rotación; en una `espejada`, tal como se ve, ya reflejada). Es una pista: `ponerReferencia`
 * vuelve a buscarla en la forma de hoy, así que aguanta que la pieza se mueva o se estire. La usan las relaciones y las medidas.
 */
export interface Referencia {
  pieza: Uid;
  clase: ClaseReferencia;
  /** El centro de la cara, la mitad del eje o de la arista, o la esquina, en mm. */
  puntoMm: Vec3;
  /** Unitario: hacia afuera en una cara; a lo largo en un eje o una arista. Ausente en un punto. */
  direccion?: Vec3;
  /** El id del conector (`Conector.id`) del que sale un eje: con él se encuentra aunque la pieza cambie de tamaño. */
  conector?: string;
  /** El id de la cara de la malla (`CaraMalla.id`) si la pieza está moldeada. */
  caraMalla?: number;
}

/**
 * `concentrica`: el mismo eje. `coincidente`: pegadas (dos caras en el mismo plano, un punto o un borde sobre una cara, un cilindro que toca una cara con su costado, dos puntos juntos). `distancia`: paralelas y a una medida, que en un eje se cuenta desde su línea de en medio.
 * `paralela`: miran igual, sin fijar dónde. `angulo`: inclinadas una respecto de la otra, sin fijar dónde.
 */
export type TipoRelacion = 'concentrica' | 'coincidente' | 'distancia' | 'paralela' | 'angulo';
export const TIPOS_RELACION = ['concentrica', 'coincidente', 'distancia', 'paralela', 'angulo'] as const satisfies readonly TipoRelacion[];

/** Lo más lejos que puede pedir una relación de distancia, en m. */
export const DISTANCIA_MAX_M = 100;

export interface RelacionPosicion {
  /** Único entre las relaciones del vehículo. */
  id: string;
  tipo: TipoRelacion;
  a: Referencia;
  b: Referencia;
  /**
   * Hacia dónde miran una respecto de la otra, si las dos tienen dirección: −1, enfrentadas; 1, hacia el mismo lado. Al crearla, dos caras quedan enfrentadas y dos ejes, como
   * estén más cerca; cambiarle el signo es «Voltear». No cuenta entre una cara y un eje o una arista, que van de través.
   */
  sentido: 1 | -1;
  /** Solo `distancia`, en m, 0 o más. Desde una cara se mide hacia afuera de ella (de `b` si las dos son caras). */
  distanciaM?: number;
  /** Solo `angulo`, en grados: 0 es paralelas con su `sentido`. De 0 a 180, o a 90 entre una cara y un eje o una arista. */
  anguloGrados?: number;
  /** La unión que acompaña a esta relación, si la hay. Solo la nombra: ponerla o quitarla es de quien arma. */
  union?: Uid;
  /** La persona la apagó: no se resuelve. */
  apagada?: true;
}

/**
 * Cómo está una relación ahora mismo (`estadoDeRelaciones`). No se guarda: de esto, el plano solo lleva `apagada`. `cumple`: las piezas están como pide. `choca`: no lo están
 * (se movieron después, o no cabe junto con las otras). `perdida`: lo que se tocó ya no está en la pieza.
 */
export type EstadoRelacion = 'cumple' | 'apagada' | 'choca' | 'perdida';

/** Dónde está una pieza en el marco del vehículo: posición en m y giro como cuaternión. */
export interface Pose {
  posicion: Vec3;
  giro: Quat;
}

/** Lo que una pieza se puede mover todavía: 0 es que está fija; 6, que está suelta. */
export interface Libertad {
  total: number;
  /** Cuántos de esos son giros y cuántos, avances. */
  giros: number;
  avances: number;
}
