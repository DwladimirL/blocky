// Nodo `interfaz-informacion` (F5): de dónde saca el monitor la lógica y los nombres de las piezas. Quien monta el taller (`Taller`) fija un proveedor;
// el monitor lo consulta en cada paso (la lógica no cambia mientras se prueba: D-11). Sin proveedor no hay monitor.
import type { LogicaVehiculo } from '../../contratos/logica';
import type { ContextoMonitor } from './monitor-modelo';

export interface ContextoLogicaVivo {
  logica: LogicaVehiculo | null;
  contexto: ContextoMonitor;
}

let proveedor: (() => ContextoLogicaVivo | null) | null = null;

/** Fija (o quita, con `null`) quién dice cuál es la lógica del vehículo y cómo se llaman sus piezas. */
export function fijarContextoLogica(p: (() => ContextoLogicaVivo | null) | null): void {
  proveedor = p;
}

export function contextoLogica(): ContextoLogicaVivo | null {
  return proveedor ? proveedor() : null;
}
