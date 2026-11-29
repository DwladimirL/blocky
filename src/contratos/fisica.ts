// Contrato del nodo `simulacion-fisica` (MAPA.md, D-5, D-17): estado de cada paso y telemetría.
import type { Quat, Uid, Vec3 } from './comunes';

export interface EstadoCuerpo {
  id: number;
  /** Piezas que forman este cuerpo (compound body: las unidas fijas van juntas). */
  piezas: Uid[];
  posicion: Vec3;
  rotacion: Quat;
  velocidadLineal: Vec3;
  velocidadAngular: Vec3;
}

export interface FuerzaPieza {
  pieza: Uid;
  /** En N, marco del mundo. */
  fuerza: Vec3;
  /** En N·m, marco del mundo. */
  torque: Vec3;
  punto: Vec3;
  /** Qué fuerza de la rueda es (D-24), o del cohete (D-26: `empuje` del propulsor, `arrastre` del aire sobre cuerpo, cono o aleta). Ausente en el arrastre del aire de un vehículo sin propulsor. */
  tipo?: 'suspension' | 'traccion' | 'freno' | 'lateral' | 'empuje' | 'arrastre';
}

export interface Contacto {
  cuerpo: number;
  punto: Vec3;
  normal: Vec3;
}

export interface EstadoFisico {
  paso: number;
  tiempoS: number;
  cuerpos: EstadoCuerpo[];
  fuerzas: FuerzaPieza[];
  contactos: Contacto[];
}

export interface Telemetria {
  velocidadKmh: number;
  altitudM: number;
  aceleracionG: number;
  inclinacionGrados: number;
  /** Lo que tardó el último paso de física, en ms. */
  tiempoPasoMs: number;
}

/** Avisos que la simulación da a la interfaz. */
export type AvisoFisica = 'reaparicion-explosion' | 'reaparicion-borde' | 'paso-lento';
