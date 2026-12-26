// Nodo `mecanismos-vivos` (F19, D-178): qué articulaciones hechas a mano se mueven al manejar. Vacío: lo llena el bloque VIVOS; quien lo llama es `simulacion.ts`. Mientras no dé
// ninguna, fuera del banco todas quedan rígidas, como siempre. Puro: sin Rapier.
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { RepartoVivas, VigiaVivas } from '../contratos/vivos';
import type { BuscarDef } from '../vehiculo/geometria';

/**
 * Cuáles se mueven y cuáles quedan rígidas, con su razón. `porFormula`: las uniones de los motores y las cajas armados, que no se simulan. Las `vivas` se suman a las rótulas
 * entre vagones (`rotulasEntreRuedas`, D-78), que se mueven siempre y no salen aquí. Pura: no cambia el grafo (D-11).
 */
export function repartirVivas(_grafo: GrafoVehiculo, _def: BuscarDef, _porFormula: ReadonlySet<Uid>): RepartoVivas {
  return { vivas: new Set(), rigidas: [] };
}

/** Quien vigila las vivas de una prueba: cada paso recibe cuánto está abierta cada una y dice cuál dejar rígida. */
export function vigilarVivas(_vivas: ReadonlySet<Uid>): VigiaVivas {
  return { paso: () => [] };
}
