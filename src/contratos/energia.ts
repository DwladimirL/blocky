// Contrato del nodo `red-energia` (MAPA.md, D-7): reparto proporcional por paso y balance del vehículo.
import type { Uid } from './comunes';

export interface RepartoEnergia {
  paso: number;
  /** Fracción de 0 a 1 de lo pedido que recibe cada consumidor. */
  fracciones: Record<Uid, number>;
  /** Consumidores sin cable a ninguna fuente con carga: reciben 0 y el panel los marca. */
  sinEnergia: Uid[];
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
