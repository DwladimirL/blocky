// Nodo `transmision-armada` (F19, D-172, D-175): la entrada del cálculo de la transmisión que se arma. El árbol está en `arbol.ts`; el paso, por
// llenar. Un motor sin árbol sigue por el camino de siempre (`src/fisica/tren-motriz.ts`). Puro: sin Rapier, sin Three y sin DOM.
import type { ArbolGiro, MotorDeTransmision, TransmisionEnPrueba } from '../contratos/transmision';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';

export { arbolesDeGiro, esUnionDeBridas } from './arbol';

/** La transmisión de un árbol para una prueba, parada y en neutro, o null si el árbol no mueve nada (`ArbolGiro.falta`). `motorDe` da el motor de un uid. */
export function crearTransmision(_arbol: ArbolGiro, _grafo: GrafoVehiculo, _def: BuscarDef, _motorDe: (uid: Uid) => MotorDeTransmision): TransmisionEnPrueba | null {
  return null;
}
