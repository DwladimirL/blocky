// Nodo `kit-etapas` (F18, D-167): la silueta de lo que falta de un kit. `Escena.silueta` la tiene en la escena, sobre el vehículo y en su mismo marco. Nace vacía: la dibuja el
// bloque KIT, fundida en estos dos grupos y dentro de `TOPE_SILUETA` (`src/contratos/kit.ts`).
import { Group } from 'three';

export class Silueta {
  /** Lo que está en la escena. No se toca con el rayo de las piezas (`raycastPiezas`), que solo mira el vehículo. */
  readonly grupo = new Group();
  /** Lo que falta de la etapa de ahora. */
  readonly etapa = new Group();
  /** Lo de las etapas que vienen, más tenue. */
  readonly resto = new Group();

  constructor() {
    this.grupo.name = 'bl-silueta';
    this.grupo.add(this.etapa, this.resto);
  }
}
