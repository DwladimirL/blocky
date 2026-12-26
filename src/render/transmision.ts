// Nodo `piezas-transmision` (F19, D-174): el dibujo de la transmisión armada: el cardán estirado entre sus dos bridas, los semiejes y lo que gira en la prueba. `Escena.transmision` lo
// tiene en la escena, en el marco del vehículo, y le avisa de cada momento. Nace vacío: lo llenan los bloques PIEZAS y CAJA.
import { Group, type Object3D } from 'three';
import type { Uid } from '../contratos/comunes';
import type { TelemetriaTransmision } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';

export class DibujoTransmision {
  /** Lo que está en la escena. No se toca con el rayo de las piezas, que solo mira el vehículo. */
  readonly grupo = new Group();

  constructor() {
    this.grupo.name = 'bl-transmision';
  }

  /** El taller volvió a armar el vehículo con este grafo (entero, también con la mesa abierta). */
  enTaller(_grafo: GrafoVehiculo, _def: BuscarDef): void {}

  /** Empieza una prueba, o reaparece el vehículo: `cuerpoDe` da el objeto que se mueve con el cuerpo de esa pieza, o null si no está. */
  enManejo(_grafo: GrafoVehiculo, _def: BuscarDef, _cuerpoDe: (uid: Uid) => Object3D | null): void {}

  /** Terminó la prueba: el taller vuelve como estaba. */
  alTaller(): void {}

  /** Lo que dice la física de cada transmisión (`Telemetria.transmisiones`): con sus vueltas gira el dibujo. */
  poner(_transmisiones: readonly TelemetriaTransmision[]): void {}

  /** Antes de dibujar cada cuadro. `pasaronS`: el tiempo desde el anterior, en s. */
  cuadro(_pasaronS: number): void {}
}
