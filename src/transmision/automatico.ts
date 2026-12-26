// Nodo `transmision-armada` (F19, D-179, D-185): de lo que pide quien maneja, el gas, el freno y la marcha. **Provisional**: es la regla más simple que anda, para poder probar la fuerza.
// La definitiva es de `manejo-vehiculo`, que cambia este archivo; la física solo usa `ConductorDeMarchas` y `crearConductor`. Puro.
import { ENTRE_CAMBIOS_S, MODO_MARCHA_INICIAL, NEUTRO, REVERSA, marchaTras, type MarchaPedida, type ModoMarcha, type PedidoMarcha } from '../contratos/transmision';

/** Lo que el conductor ve en cada paso. */
export interface LecturaConductor {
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
}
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
  /** El modo y la marcha que manda la pantalla. En automático, la regla sigue desde ahí. */
  fijar(m: MarchaPedida): void;
  decidir(l: LecturaConductor): MandoDeTransmision;
}

/** Más despacio que esto, en m/s, va parado: ahí se puede pasar de adelante a atrás. */
const PARADO_MS = 0.5;
/** Tras bajar con gas, lo que espera para volver a subir, en s: en una cuesta no va y viene. */
const TRAS_BAJAR_S = 2;

class ConductorSimple implements ConductorDeMarchas {
  private modo: ModoMarcha = MODO_MARCHA_INICIAL;
  private pedida = NEUTRO;
  private desdeCambioS = Infinity;
  private desdeBajarS = Infinity;

  pedir(pedido: PedidoMarcha, marchas: number): void {
    this.modo = 'manual';
    this.pedida = marchaTras(this.pedida, pedido, marchas);
  }
  fijar(m: MarchaPedida): void {
    this.modo = m.modo;
    this.pedida = m.pedida;
  }

  decidir(l: LecturaConductor): MandoDeTransmision {
    this.desdeCambioS += l.dtS;
    this.desdeBajarS += l.dtS;
    if (this.modo === 'automatico') this.elegir(l);
    const atras = this.pedida === REVERSA;
    // En una marcha hacia adelante, pedir atrás frena. En reversa y en Manual cualquiera de los dos sentidos es gas; en Automático, pedir adelante frena hasta parar.
    const frena = atras ? this.modo === 'automatico' && l.mando > 0 : l.mando < 0;
    const cuanto = Math.min(1, Math.abs(l.mando));
    return { gas: frena ? 0 : cuanto, freno: frena ? cuanto : 0, marcha: { modo: this.modo, pedida: this.pedida } };
  }

  private elegir(l: LecturaConductor): void {
    const { avanceMs, mando } = l;
    if (this.pedida <= NEUTRO || mando < 0) {
      if (mando < 0 && avanceMs < PARADO_MS) this.pedida = REVERSA;
      else if (mando >= 0 && this.pedida === REVERSA && (mando === 0 || avanceMs < -PARADO_MS)) return;
      else if (this.pedida <= NEUTRO) this.pedida = 1;
      if (this.pedida === REVERSA) return;
    }
    if (l.cambiando || l.puesta !== this.pedida || this.desdeCambioS < ENTRE_CAMBIOS_S) return;
    const gas = Math.max(0, mando);
    const sube = l.ralentiRpm + (0.4 + 0.52 * gas) * (l.rpmCorte - l.ralentiRpm);
    const rpm = l.rpmEn(this.pedida);
    if (rpm > sube && this.pedida < l.marchas && (this.desdeBajarS > TRAS_BAJAR_S || rpm > 0.97 * l.rpmCorte)) this.cambiar(1);
    // Baja cuando en la de abajo el motor aún queda lejos de donde volvería a subir.
    else if (this.pedida > 1 && l.rpmEn(this.pedida - 1) < 0.78 * sube) {
      this.cambiar(-1);
      if (gas > 0) this.desdeBajarS = 0;
    }
  }
  private cambiar(cuantas: 1 | -1): void {
    this.pedida += cuantas;
    this.desdeCambioS = 0;
  }
}

export const crearConductor = (): ConductorDeMarchas => new ConductorSimple();
