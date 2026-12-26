// Nodo `transmision-armada` (F19, D-176): del primer diferencial a las ruedas. Cada rueda motriz gira por su cuenta; un diferencial puede mover a otro. Con uno solo y dos ruedas es la
// misma cuenta de `TrenDosRuedas` de F21 (lo comprueba una prueba). Puro.
import type { NodoGiro } from '../contratos/transmision';
import type { Uid } from '../contratos/comunes';
import { EFICIENCIA_CARDAN, EFICIENCIA_DIFERENCIAL, traspasoMaxNm } from '../taller-motores/transmision';
import { LlantaMotriz } from '../taller-motores/tren-motriz';
import type { ConfigArmada } from './medidas';

/** Lo que hay al final de un eje: una rueda, o un diferencial con las suyas. */
interface PuntaDeEje {
  /** Su giro, en rad/s, y el que tendría si nada patinara. */
  readonly giro: number;
  readonly rodando: number;
  /** Lo que pesa al girarla desde ese eje, en kg·m². */
  readonly inerciaKgM2: number;
  /** Un paso con ese par en el eje. */
  mover(dt: number, parNm: number): void;
  /** Le suma giro de un golpe: par × tiempo, en N·m·s. */
  impulsar(golpe: number): void;
}

/** Una rueda motriz con lo que el suelo le hace en este paso. */
export class RuedaMotriz implements PuntaDeEje {
  readonly llanta = new LlantaMotriz();
  velMs = 0;
  topeN = 0;
  frenoNm = 0;
  /** Suma de la fuerza contra el suelo en los pasos de este paso de física, en N. */
  sumaFuerzaN = 0;

  get giro(): number {
    return this.llanta.giro;
  }
  get rodando(): number {
    // Una rueda en el aire no sabe a qué velocidad va el suelo: cuenta su propio giro.
    return this.topeN > 0 ? this.velMs / this.llanta.radioM : this.llanta.giro;
  }
  get inerciaKgM2(): number {
    return this.llanta.inerciaKgM2;
  }
  mover(dt: number, parNm: number): void {
    this.llanta.paso(dt, parNm, this.velMs, this.topeN, this.frenoNm);
    this.sumaFuerzaN += this.llanta.fuerzaN;
  }
  impulsar(golpe: number): void {
    this.llanta.giro += golpe / this.llanta.inerciaKgM2;
  }
}

/** Lo que le pasa a una pieza de aquí en el paso de física, para su uso: suma del par sin signo, y su giro. */
export interface CargaEnPieza {
  pieza: Uid;
  papel: 'cardan' | 'diferencial';
  config: ConfigArmada;
  sumaParNm: number;
  giro: number;
}

export class DiferencialEnGiro implements PuntaDeEje {
  readonly salidas: PuntaDeEje[];
  private readonly carga: CargaEnPieza;
  /** Los cardanes que hay entre el diferencial de antes y este. */
  private readonly cardanes: CargaEnPieza[] = [];

  /** `nodo`: el diferencial, o el primer cardán que lleva a él. `rueda` da la de un uid; `cargas` recibe las piezas de aquí para abajo. */
  constructor(nodo: NodoGiro, private readonly config: ConfigArmada, medidas: ReadonlyMap<Uid, ConfigArmada>, rueda: (uid: Uid) => RuedaMotriz, cargas: CargaEnPieza[]) {
    let n = nodo;
    while (n.papel === 'cardan') {
      this.cardanes.push({ pieza: n.pieza, papel: 'cardan', config, sumaParNm: 0, giro: 0 });
      n = n.salidas[0]!;
    }
    this.carga = { pieza: n.pieza, papel: 'diferencial', config, sumaParNm: 0, giro: 0 };
    cargas.push(...this.cardanes, this.carga);
    this.salidas = n.salidas.map((s) => (s.papel === 'rueda' ? rueda(s.pieza) : new DiferencialEnGiro(s, medidas.get(s.pieza)!, medidas, rueda, cargas)));
  }

  /** Giro de la corona. Con las dos salidas unidas, su promedio, sea cual sea el diferencial; con una sola, la otra no lleva nada que la frene y se da por trabada. */
  get corona(): number {
    const [x, y] = this.salidas;
    return y ? (x!.giro + y.giro) / 2 : x!.giro;
  }
  get coronaRodando(): number {
    const [x, y] = this.salidas;
    return y ? (x!.rodando + y.rodando) / 2 : x!.rodando;
  }
  get inerciaCorona(): number {
    const [x, y] = this.salidas;
    return y ? 4 / (1 / x!.inerciaKgM2 + 1 / y.inerciaKgM2) : x!.inerciaKgM2;
  }

  get giro(): number {
    return this.corona * this.config.relacionFinal;
  }
  get rodando(): number {
    return this.coronaRodando * this.config.relacionFinal;
  }
  get inerciaKgM2(): number {
    return this.inerciaCorona / this.config.relacionFinal ** 2;
  }

  mover(dt: number, parNm: number): void {
    const eficiencia = EFICIENCIA_DIFERENCIAL * (this.cardanes.length ? EFICIENCIA_CARDAN : 1);
    // Empujando se pierde algo en los dientes; al frenar con el motor, las ruedas ponen de más.
    const empuja = parNm * this.giro >= 0;
    this.repartir(dt, parNm * this.config.relacionFinal * (empuja ? eficiencia : 1 / eficiencia));
  }

  impulsar(golpe: number): void {
    const enCorona = golpe * this.config.relacionFinal;
    for (const s of this.salidas) s.impulsar(enCorona / this.salidas.length);
  }

  /** Reparte el par que ya llegó a la corona. */
  repartir(dt: number, parNm: number): void {
    const [x, y] = this.salidas;
    this.carga.sumaParNm += Math.abs(parNm);
    for (const c of this.cardanes) c.sumaParNm += Math.abs(parNm / (this.config.relacionFinal * EFICIENCIA_DIFERENCIAL * EFICIENCIA_CARDAN));
    if (!y) {
      x!.mover(dt, parNm);
      return;
    }
    x!.mover(dt, parNm / 2);
    y.mover(dt, parNm / 2);
    // El abierto da lo mismo a las dos. Los otros quitan a la rápida lo que haría falta para que giren iguales, hasta donde puedan.
    const tope = traspasoMaxNm(this.config, parNm);
    if (tope === 0) return;
    const falta = (x!.giro - y.giro) / (dt * (1 / x!.inerciaKgM2 + 1 / y.inerciaKgM2));
    const pasa = Math.min(tope, Math.max(-tope, falta)) * dt;
    x!.impulsar(-pasa);
    y.impulsar(pasa);
  }

  /** Al terminar los pasos: el giro de cada pieza, para su uso. */
  anotarGiros(): void {
    this.carga.giro = this.corona;
    for (const c of this.cardanes) c.giro = this.giro;
    for (const s of this.salidas) if (s instanceof DiferencialEnGiro) s.anotarGiros();
  }
}
