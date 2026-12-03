// Contrato del nodo `red-energia` (MAPA.md, D-7): reparto proporcional por paso y balance del vehículo.
import type { Uid } from './comunes';

export interface RepartoEnergia {
  paso: number;
  /** Fracción de 0 a 1 de lo pedido que recibe cada consumidor. */
  fracciones: Record<Uid, number>;
  /** Consumidores sin cable a ninguna fuente con carga: reciben 0 y el panel los marca. */
  sinEnergia: Uid[];
  /**
   * Fracción de 0 a 1 del combustible pedido que recibe cada motor de cilindros (D-32, `repartirCombustible`); 0 = sin combustible, se detiene.
   * Ausente si no se repartió combustible: la física toma 1 (hay combustible). Es un campo añadido; el reparto eléctrico no cambia.
   */
  fraccionesCombustible?: Record<Uid, number>;
}

export interface BalanceEnergia {
  /** Lo que las fuentes pueden dar ahora, en W. */
  produccionW: number;
  /** Lo que se consume ahora, en W. */
  consumoW: number;
  /** Lo que falta si la demanda supera la producción, en W (0 si alcanza). */
  faltanteW: number;
  /** Carga restante de cada batería, en Wh. */
  cargaWh: Record<Uid, number>;
  cargaTotalWh: number;
  capacidadTotalWh: number;
}

/** Balance del combustible (D-32): tanques en litros que alimentan motores de cilindros. Aparte del eléctrico. */
export interface BalanceCombustible {
  /** Lo que gastan los motores ahora, en L/h. */
  consumoLh: number;
  /** Lo que falta si los tanques no alcanzan, en L/h (0 si alcanza). */
  faltanteLh: number;
  /** Combustible restante de cada tanque, en L. */
  litros: Record<Uid, number>;
  litrosTotal: number;
  capacidadTotalL: number;
  /** Motores de cilindros sin cable a un tanque con combustible: dan 0 y el panel los marca. */
  sinCombustible: Uid[];
}
