// Contrato del nodo `relaciones-posicion` (F22, D-193, D-194, BL-T20-CONTRATOS): dónde queda una pieza respecto de otra. Una relación no une nada: la unión (`Union`) es física y va
// aparte; una relación puede nombrar la suya, nunca la crea. Se guardan en `GrafoVehiculo.relaciones`. Las formas nacieron en `src/relaciones/tipos.ts`, que reexporta estas; resolverlas y
// decir su estado es de esa carpeta. Aquí, los tipos y lo que se comprueba al leer un plano. Solo tipos, constantes y funciones puras.
import type { Quat, Uid, Vec3 } from './comunes';
import { idConectorBienFormado } from './conectores';
import { COORDENADA_MAX_MM } from './malla';
import type { GrafoVehiculo, PiezaColocada, Union } from './vehiculo';

/** `cara`: una cara plana. `eje`: el eje de un cilindro, de un agujero o de un borde redondo. `arista`: un borde recto. `punto`: una esquina. */
export type ClaseReferencia = 'cara' | 'eje' | 'arista' | 'punto';
export const CLASES_REFERENCIA = ['cara', 'eje', 'arista', 'punto'] as const satisfies readonly ClaseReferencia[];

/**
 * Algo que se tocó de una pieza, en el marco de esa pieza (el de su posición y su rotación; en una `espejada`, tal como se ve, ya reflejada). Es una pista: `ponerReferencia` de
 * `src/relaciones/` vuelve a buscarla en la forma de hoy, así que aguanta que la pieza se mueva o se estire. La usan las relaciones, las medidas y los pasos (`src/contratos/pasos.ts`).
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
 * `concentrica`: el mismo eje. `coincidente`: pegadas (dos caras en el mismo plano, un punto o un borde sobre una cara, dos puntos juntos); entre una cara y el
 * eje de un cilindro macizo, el cilindro la toca con su costado, y el de un agujero queda dentro de ella. `distancia`: paralelas y a una medida, que en un eje se cuenta desde su línea de en medio.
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
   * Hacia dónde miran una respecto de la otra, si las dos tienen dirección: −1, enfrentadas; 1, hacia el mismo lado. Al crearla, dos caras «pegadas» quedan enfrentadas
   * y las demás relaciones conservan el sentido que ya tenían (dos ejes, el más cercano); cambiarle el signo es «Voltear». No cuenta entre una cara y un eje o una arista, que van de través.
   */
  sentido: 1 | -1;
  /** Solo `distancia`, en m, 0 o más. Desde una cara (`b`, si las dos lo son) se mide hacia el lado donde ya estaba la otra al crearla. */
  distanciaM?: number;
  /** Solo `angulo`, en grados: 0 es paralelas con su `sentido`. De 0 a 180, o a 90 entre una cara y un eje o una arista. */
  anguloGrados?: number;
  /** La unión que acompaña a esta relación, si la hay. Solo la nombra: ponerla o quitarla es de quien arma. */
  union?: Uid;
  /** La persona la apagó: no se resuelve. */
  apagada?: true;
}

/**
 * Cómo está una relación ahora mismo. No se guarda: de esto, el plano solo lleva `apagada`. `cumple`: las piezas están como pide. `choca`: no lo están (se movieron después, o no cabe junto
 * con las otras). `perdida`: lo que se tocó ya no está en la pieza; la relación sigue en la lista.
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

/** Las que admite un vehículo. */
export const MAX_RELACIONES = 600;

const esLinea = (c: ClaseReferencia): boolean => c === 'eje' || c === 'arista';

/** Qué relaciones admiten dos cosas tocadas, con la más natural primero. Pura. */
export function relacionesPosibles(a: ClaseReferencia, b: ClaseReferencia): TipoRelacion[] {
  if (a === 'punto' && b === 'punto') return ['coincidente', 'distancia'];
  const conEje = a === 'eje' || b === 'eje';
  if (a === 'punto' || b === 'punto') return conEje ? ['concentrica', 'distancia'] : ['coincidente', 'distancia'];
  if (esLinea(a) && esLinea(b)) return [conEje ? 'concentrica' : 'coincidente', 'paralela', 'distancia', 'angulo'];
  return a === b ? ['coincidente', 'distancia', 'paralela', 'angulo'] : ['coincidente', 'paralela', 'angulo', 'distancia'];
}

/** El ángulo más grande que admite una relación `angulo` entre esas dos cosas, en grados. Pura. */
export const anguloMaxGrados = (a: ClaseReferencia, b: ClaseReferencia): number => ((a === 'cara') !== (b === 'cara') ? 90 : 180);

// — Comprobar —

const esNumeroEn = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const esVec = (v: unknown, tope: number): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => esNumeroEn(n, -tope, tope));

/** ¿Está bien armado lo tocado, sin mirar de qué pieza es? Pura. */
export function referenciaBienFormada(x: unknown): x is Omit<Referencia, 'pieza'> {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<Referencia>;
  if (!(CLASES_REFERENCIA as readonly unknown[]).includes(r.clase) || !esVec(r.puntoMm, COORDENADA_MAX_MM)) return false;
  if (r.clase === 'punto' ? r.direccion !== undefined : !esVec(r.direccion, 2) || Math.abs(Math.hypot(...r.direccion) - 1) > 0.01) return false;
  if (r.conector !== undefined && !(r.clase === 'eje' && idConectorBienFormado(r.conector))) return false;
  return r.caraMalla === undefined || (r.clase === 'cara' && Number.isInteger(r.caraMalla) && r.caraMalla >= 0);
}

/** Por qué una relación no vale, o null. `hayPieza` dice si esa pieza está en el vehículo. No mira la lista (ids repetidos) ni la unión que nombra. Pura. */
export function problemaDeRelacion(x: unknown, hayPieza: (uid: Uid) => boolean): string | null {
  if (!x || typeof x !== 'object') return 'no se puede leer';
  const r = x as Partial<RelacionPosicion>;
  if (!idConectorBienFormado(r.id)) return 'su id no vale';
  if (!(TIPOS_RELACION as readonly unknown[]).includes(r.tipo)) return 'es de un tipo que el juego no tiene';
  if (!referenciaBienFormada(r.a) || !referenciaBienFormada(r.b)) return 'no dice bien qué se tocó';
  const [a, b] = [r.a, r.b] as [Referencia, Referencia];
  if (typeof a.pieza !== 'string' || typeof b.pieza !== 'string' || !hayPieza(a.pieza) || !hayPieza(b.pieza)) return 'nombra una pieza que no está';
  if (a.pieza === b.pieza) return 'es de una pieza consigo misma';
  if (!relacionesPosibles(a.clase, b.clase).includes(r.tipo!)) return 'no se puede entre esas dos cosas';
  if (r.sentido !== 1 && r.sentido !== -1) return 'no dice hacia dónde miran';
  if (r.tipo === 'distancia' && !esNumeroEn(r.distanciaM, 0, DISTANCIA_MAX_M)) return `necesita una distancia de 0 a ${DISTANCIA_MAX_M} m`;
  const max = anguloMaxGrados(a.clase, b.clase);
  if (r.tipo === 'angulo' && !esNumeroEn(r.anguloGrados, 0, max)) return `necesita un ángulo de 0° a ${max}°`;
  return null;
}

function referenciaLimpia(r: Referencia): Referencia {
  const { pieza, clase, puntoMm, direccion, conector, caraMalla } = r;
  return { pieza, clase, puntoMm: [...puntoMm], ...(direccion ? { direccion: [...direccion] as Vec3 } : {}), ...(conector !== undefined ? { conector } : {}), ...(caraMalla !== undefined ? { caraMalla } : {}) };
}

/** Una relación buena, solo con los campos que su tipo usa. Pura. */
export function relacionLimpia(r: RelacionPosicion): RelacionPosicion {
  return {
    id: r.id,
    tipo: r.tipo,
    a: referenciaLimpia(r.a),
    b: referenciaLimpia(r.b),
    sentido: r.sentido,
    ...(r.tipo === 'distancia' ? { distanciaM: r.distanciaM } : {}),
    ...(r.tipo === 'angulo' ? { anguloGrados: r.anguloGrados } : {}),
    ...(r.union !== undefined ? { union: r.union } : {}),
    ...(r.apagada === true ? { apagada: true as const } : {}),
  };
}

/**
 * Las relaciones después de quitar piezas o uniones: se va la que pierde una pieza, y la que nombraba una unión que ya no está sigue sin nombrarla. Las mismas si nada cambia. La que solo
 * perdió la cara que tocaba no se quita: queda `perdida`. Pura.
 */
export function relacionesAlDia(relaciones: readonly RelacionPosicion[], piezas: readonly Pick<PiezaColocada, 'uid'>[], uniones: readonly Pick<Union, 'uid'>[]): RelacionPosicion[] {
  const hay = new Set(piezas.map((p) => p.uid));
  const unidas = new Set(uniones.map((u) => u.uid));
  return relaciones
    .filter((r) => hay.has(r.a.pieza) && hay.has(r.b.pieza))
    .map((r) => {
      if (r.union === undefined || unidas.has(r.union)) return r;
      const { union: _quitada, ...resto } = r;
      return resto;
    });
}

/** Las relaciones de un vehículo leído que valen; `quitar` recibe el motivo de cada cosa que se quita. Cuesta lo que mide la lista, hasta el tope. Pura. */
export function relacionesQueValen(grafo: Pick<GrafoVehiculo, 'relaciones' | 'piezas' | 'uniones'>, quitar: (motivo: string, entera: boolean) => void): RelacionPosicion[] {
  const leidas: unknown = grafo.relaciones;
  if (leidas === undefined) return [];
  if (!Array.isArray(leidas) || !leidas.length) {
    quitar('la lista está vacía o no se puede leer', true);
    return [];
  }
  const hay = new Set(grafo.piezas.map((p) => p.uid));
  const uniones = new Set(grafo.uniones.map((u) => u.uid));
  const vistas = new Set<string>();
  const buenas: RelacionPosicion[] = [];
  for (const x of leidas) {
    if (buenas.length === MAX_RELACIONES) {
      quitar(`hay más de ${MAX_RELACIONES}`, true);
      break;
    }
    const problema = problemaDeRelacion(x, (u) => hay.has(u)) ?? (vistas.has((x as RelacionPosicion).id) ? 'su id está repetido' : null);
    if (problema !== null) {
      quitar(problema, true);
      continue;
    }
    const r = relacionLimpia(x as RelacionPosicion);
    vistas.add(r.id);
    if (r.union !== undefined && !uniones.has(r.union)) {
      delete r.union;
      quitar('la unión que nombraba no está', false);
    }
    const apagada: unknown = (x as RelacionPosicion).apagada;
    if (apagada !== undefined && apagada !== true) quitar('no se entiende si está apagada: se abre encendida', false);
    buenas.push(r);
  }
  return buenas;
}
