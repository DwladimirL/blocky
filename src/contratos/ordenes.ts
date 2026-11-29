// Contrato del nodo `manejo-vehiculo` (MAPA.md): órdenes por pieza activa en cada paso.
import type { Uid } from './comunes';

export type TipoOrden = 'acelerar' | 'frenar' | 'girar' | 'empujar' | 'cabeceo' | 'guinada';

export interface OrdenPieza {
  pieza: Uid;
  tipo: TipoOrden;
  /** De -1 a 1 (frenar: de 0 a 1). */
  intensidad: number;
  /** Energía que pide esta orden, en W (0 si la pieza no consume). */
  demandaW: number;
}

export interface OrdenesPiezas {
  paso: number;
  ordenes: OrdenPieza[];
  /** Suma de `demandaW`, en W. */
  demandaTotalW: number;
}

export type ResultadoManejo = { ok: true } | { ok: false; motivo: string };
