// Contrato del nodo `modelo-vehiculo` (MAPA.md, D-10): el grafo del vehículo y su JSON versionado.
import type { TipoUnion } from './catalogo';
import type { Uid, Vec3 } from './comunes';

export const VERSION_GRAFO = 1;
export const FORMATO_GRAFO = 'blocky.vehiculo';

/** Tamaño de la celda de la grilla, en m. */
export const CELDA_M = 0.5;

/** Parámetros de forma (`piezas-parametricas`, D-21). Solo piezas de estructura. */
export interface ParametrosForma {
  escala: Vec3;
  /** 0 = sin ahusado; 1 = la cara de arriba se reduce a un punto. */
  ahusado: number;
  densidadKgM3: number;
}

export interface PiezaColocada {
  uid: Uid;
  /** id de la `DefinicionPieza`. */
  tipo: string;
  /** Centro de la pieza en el marco del vehículo, en m. */
  posicion: Vec3;
  /** Rotación en grados, ángulos de Euler XYZ, en pasos de 15° (D-21, angle snapping). */
  rotacion: Vec3;
  /** true si está en la grilla; false si se colocó libre (free placement). */
  enGrilla: boolean;
  parametros?: ParametrosForma;
  /** Id del grupo soldado (D-25): las piezas con el mismo id se mueven y se quitan juntas y son un solo cuerpo en la física. Ausente si no está soldada. */
  soldadura?: string;
}

export interface ExtremoUnion {
  pieza: Uid;
  punto: string;
}

export interface Union {
  uid: Uid;
  tipo: TipoUnion;
  a: ExtremoUnion;
  b: ExtremoUnion;
}

/** Cable de energía de una fuente (batería o generador) a un consumidor. */
export interface Cable {
  uid: Uid;
  desde: Uid;
  hasta: Uid;
}

/** Acciones de manejo a las que se asigna una pieza activa. */
export type AccionControl = 'acelerar' | 'girar' | 'frenar' | 'empujar' | 'cabeceo' | 'alabeo' | 'guinada';

export interface AsignacionControl {
  pieza: Uid;
  accion: AccionControl;
  invertir: boolean;
}

export interface GrafoVehiculo {
  nombre: string;
  piezas: PiezaColocada[];
  uniones: Union[];
  cables: Cable[];
  controles: AsignacionControl[];
}

/** Forma del JSON guardado. `version` sube cuando cambia el grafo; los planos viejos se migran al cargar. */
export interface GrafoSerializado {
  formato: typeof FORMATO_GRAFO;
  version: number;
  grafo: GrafoVehiculo;
}

/** Resultado de leer un JSON de vehículo. */
export type ResultadoLectura =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** Piezas cuyo tipo ya no está en el catálogo: se cargan como «pieza faltante», visibles. */
      faltantes: Uid[];
      /** true si vino de una versión anterior y se migró. */
      migrado: boolean;
      /** true si no se pudo migrar: se abre en solo lectura con `motivo`. */
      soloLectura: boolean;
      motivo?: string;
    }
  | { ok: false; motivo: string };

export function grafoVacio(nombre = 'Vehículo sin nombre'): GrafoVehiculo {
  return { nombre, piezas: [], uniones: [], cables: [], controles: [] };
}
