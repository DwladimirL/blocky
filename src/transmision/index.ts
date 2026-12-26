// Nodo `transmision-armada` (F19, D-172, D-175): la entrada del cálculo de la transmisión que se arma. Vacío: lo llena el bloque FUERZA. Mientras no dé ningún árbol, todo motor sigue
// por el camino de siempre (`src/fisica/tren-motriz.ts`). Puro: sin Rapier, sin Three y sin DOM.
import type { ArbolGiro, MotorDeTransmision, TransmisionEnPrueba } from '../contratos/transmision';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';

/** El árbol de giro de cada motor cuya brida da a una pieza de la transmisión, completo o con lo primero que le falta. Un motor que no sale aquí usa el camino de siempre. */
export function arbolesDeGiro(_grafo: GrafoVehiculo, _def: BuscarDef): ArbolGiro[] {
  return [];
}

/** La transmisión de un árbol para una prueba, parada y en neutro, o null si el árbol no mueve nada (`ArbolGiro.falta`). `motorDe` da el motor de un uid. */
export function crearTransmision(_arbol: ArbolGiro, _grafo: GrafoVehiculo, _def: BuscarDef, _motorDe: (uid: Uid) => MotorDeTransmision): TransmisionEnPrueba | null {
  return null;
}
