// Nodo `transmision-armada` (F19, D-172, D-175): la entrada del cálculo de la transmisión que se arma. Un motor sin árbol sigue por el camino de siempre
// (`src/fisica/tren-motriz.ts`). Puro: sin Rapier, sin Three y sin DOM.
import type { ArbolGiro, MotorDeTransmision } from '../contratos/transmision';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { TransmisionArmada } from './paso';

export { arbolesDeGiro, esUnionDeBridas, grafoSinBridas } from './arbol';
export { cajaDePieza, cajasArmadas, llevaCaja, unionesDeCajas, type DatosDeCaja } from './caja-armada';
export { crearConductor, type ConductorDeMarchas, type LecturaConductor, type MandoDeTransmision } from './automatico';
export { TransmisionesDePrueba, type RuedaEnPrueba } from './en-prueba';
export { estimarTransmision, type MarchaEstimada, type TransmisionEstimada } from './estimar';
export { conMasaDeTransmision, masasDeTransmisionKg, medidasDeTransmision, type ConfigArmada } from './medidas';
export { datosDeMotor, motorDeTransmision, resultadoDeMotor, type DatosMotor } from './motores';
export { GiroMotor, TransmisionArmada, telemetriaSinCamino } from './paso';

/** La transmisión de un árbol para una prueba, parada y en neutro, o null si el árbol no mueve nada (`ArbolGiro.falta`). `motorDe` da el motor de un uid. */
export function crearTransmision(arbol: ArbolGiro, grafo: GrafoVehiculo, def: BuscarDef, motorDe: (uid: Uid) => MotorDeTransmision): TransmisionArmada | null {
  return arbol.falta || !arbol.ruedas.length ? null : new TransmisionArmada(arbol, grafo, def, motorDe(arbol.motor));
}
