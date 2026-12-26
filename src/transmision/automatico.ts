// Nodos `transmision-armada` y `manejo-vehiculo` (F19, D-179, D-185): de lo que pide quien maneja, el gas, el freno y la marcha. En una prueba la marcha la decide `src/manejo/marchas.ts`,
// que usa la misma `ReglaAutomatica` con lo que mide del vehículo, y el conductor obedece lo que le fija. Sin nadie que le fije nada, la regla la corre él. Puro.
import { ENTRE_CAMBIOS_S, MODO_MARCHA_INICIAL, NEUTRO, REVERSA, marchaTras, type MarchaPedida, type ModoMarcha, type PedidoMarcha } from '../contratos/transmision';

/** Lo que la regla mira en cada paso. */
export interface LecturaRegla {
  dtS: number;
  /** De −1 a 1: adelante o atrás, como la orden `acelerar`. */
  mando: number;
  /** Lo que avanza el vehículo, en m/s. */
  avanceMs: number;
  puesta: number;
  cambiando: boolean;
  /** Cuántas marchas hacia adelante hay. */
  marchas: number;
  rpmCorte: number;
  ralentiRpm: number;
  /** Las vueltas a las que iría el motor en una marcha sin que patine ninguna rueda. */
  rpmEn: (marcha: number) => number;
  /** ¿Puede esa marcha con lo que el vehículo tiene encima (la cuesta, la carga, el aire)? Ausente, no se sabe y no se mira. */
  puede?: (marcha: number) => boolean;
}
export type LecturaConductor = Omit<LecturaRegla, 'puede'>;
export interface MandoDeTransmision {
  /** De 0 a 1. */
  gas: number;
  /** De 0 a 1: el freno que se suma al de su pedal. */
  freno: number;
  marcha: MarchaPedida;
}
export interface ConductorDeMarchas {
  /** Una orden `marcha`: pasa a Manual. */
  pedir(pedido: PedidoMarcha, marchas: number): void;
  /** El modo y la marcha que manda `manejo-vehiculo`. Desde ahí también en automático decide él: el conductor ya no corre su regla. */
  fijar(m: MarchaPedida): void;
  decidir(l: LecturaConductor): MandoDeTransmision;
}

/** Más despacio que esto, en m/s, va parado: ahí se puede pasar de adelante a atrás. */
export const PARADO_MS = 0.5;
/** Tras bajar con gas, lo que espera para volver a subir, en s: en una cuesta no va y viene. */
const TRAS_BAJAR_S = 2;

/** Cambiar solo (D-179): sube cerca del corte, baja cuando la de abajo aún queda lejos de él o cuando la puesta no puede, y deja pasar `ENTRE_CAMBIOS_S` entre dos cambios. */
export class ReglaAutomatica {
  private desdeCambioS = Infinity;
  private desdeBajarS = Infinity;

  /** La marcha que toca, si la pedida hasta ahora es `pedida`. */
  elegir(pedida: number, l: LecturaRegla): number {
    this.desdeCambioS += l.dtS;
    this.desdeBajarS += l.dtS;
    const { avanceMs, mando } = l;
    if (pedida <= NEUTRO || mando < 0) {
      if (mando < 0 && avanceMs < PARADO_MS) return REVERSA;
      if (pedida === REVERSA && (mando === 0 || avanceMs < -PARADO_MS)) return REVERSA;
      if (pedida <= NEUTRO) pedida = 1;
    }
    if (l.cambiando || l.puesta !== pedida || this.desdeCambioS < ENTRE_CAMBIOS_S) return pedida;
    const gas = Math.max(0, mando);
    const sube = l.ralentiRpm + (0.4 + 0.52 * gas) * (l.rpmCorte - l.ralentiRpm);
    const rpm = l.rpmEn(pedida);
    const puede = (m: number) => l.puede?.(m) ?? true;
    if (rpm > sube && pedida < l.marchas && (this.desdeBajarS > TRAS_BAJAR_S || rpm > 0.97 * l.rpmCorte) && puede(pedida + 1)) return this.cambiar(pedida, 1);
    if (pedida > 1) {
      const abajo = l.rpmEn(pedida - 1);
      if (abajo < 0.78 * sube || (gas > 0 && abajo < 0.9 * l.rpmCorte && !puede(pedida))) {
        if (gas > 0) this.desdeBajarS = 0;
        return this.cambiar(pedida, -1);
      }
    }
    return pedida;
  }
  private cambiar(pedida: number, cuantas: 1 | -1): number {
    this.desdeCambioS = 0;
    return pedida + cuantas;
  }
}

class Conductor implements ConductorDeMarchas {
  private modo: ModoMarcha = MODO_MARCHA_INICIAL;
  private pedida = NEUTRO;
  /** null desde que alguien le fija la marcha. */
  private regla: ReglaAutomatica | null = new ReglaAutomatica();

  pedir(pedido: PedidoMarcha, marchas: number): void {
    this.modo = 'manual';
    this.pedida = marchaTras(this.pedida, pedido, marchas);
  }
  fijar(m: MarchaPedida): void {
    this.modo = m.modo;
    this.pedida = m.pedida;
    this.regla = null;
  }

  decidir(l: LecturaConductor): MandoDeTransmision {
    if (this.modo === 'automatico' && this.regla) this.pedida = this.regla.elegir(this.pedida, l);
    // Pedir atrás frena, salvo en la reversa del automático: ahí es el gas, y lo que frena es pedir adelante. En manual, atrás solo frena (D-179).
    const alReves = this.modo === 'automatico' && this.pedida === REVERSA;
    const frena = alReves ? l.mando > 0 : l.mando < 0;
    const cuanto = Math.min(1, Math.abs(l.mando));
    return { gas: frena ? 0 : cuanto, freno: frena ? cuanto : 0, marcha: { modo: this.modo, pedida: this.pedida } };
  }
}

export const crearConductor = (): ConductorDeMarchas => new Conductor();
