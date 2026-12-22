// Nodo `simulacion-fisica` (F6, D-44, D-47): el eje del motor anclado solo en el banco y el dinamómetro que lo frena.
// Puro (sin Rapier): un motor de cilindros sin camino a las ruedas no tiene cuerpo que gire, así que su cigüeñal es un volante con inercia propia:
//   I · dω/dt = par del motor (curva × acelerador × combustible) − roce interno − carga del freno.
// El freno variable (`OrdenPieza.cargaNm`) se pide desde el panel del banco: a mano (una carga fija) o con el barrido automático (`BarridoDinamometro`),
// que ajusta la carga para sostener cada rpm de `curvaEnPasos`. El dinamómetro mide el par al freno cuando el giro queda estable: la curva medida.
import type { PuntoCurvaMotor, ResultadoMotorCilindros } from '../contratos/catalogo';
import { potenciaDeParKW } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import { curvaEnPasos } from '../catalogo/motor/ayudas-pantalla';
import { parACurvaNm } from '../catalogo/motor/mecanica';

/** Paso de rpm entre los puntos del barrido (los de `curvaEnPasos`): de 1 000 a 7 000 rpm en un motor de 7 500 rpm, 13 puntos. */
export const PASO_BARRIDO_RPM = 500;
/** Roce interno a plena carga: esta fracción del par máximo a las rpm máximas, y proporcional al giro (viscoso). Es lo que separa el par al freno del de la curva. */
export const ROCE_INTERNO = 0.015;
/** Pérdida de bombeo con el acelerador cerrado: esta fracción del par máximo por (1 − acelerador) a las rpm máximas. A plena carga es 0. */
export const PERDIDA_BOMBEO = 2;
/** Un punto se mide cuando el giro queda a menos de esta fracción de su rpm… */
export const TOLERANCIA_RPM = 0.01;
/** …durante este tiempo seguido (s), y se toma el par promedio de la carga en ese tiempo. */
export const TIEMPO_ESTABLE_S = 0.4;
/** El motor se considera parado bajo estas rpm. */
export const RPM_PARADO = 30;

const A_RAD_S = (2 * Math.PI) / 60;

/** Las rpm que mide el barrido: las de `curvaEnPasos` con `PASO_BARRIDO_RPM`. Vacía sin cilindros. */
export function rpmsDelBarrido(r: ResultadoMotorCilindros): number[] {
  return curvaEnPasos(r, PASO_BARRIDO_RPM).map((p) => p.rpm);
}

/** Inercia del cigüeñal y el volante, en kg·m²: 0,05 más 0,05 por litro de cilindrada (un 2 L, 0,15). */
export function inerciaMotorKgM2(r: Pick<ResultadoMotorCilindros, 'cilindradaCm3'>): number {
  return 0.05 + 0.05 * Math.max(0, r.cilindradaCm3) / 1000;
}

/** Roce interno y bombeo del motor a `rpm` con `acelerador` (0 a 1), en N·m: siempre frena el giro. */
export function roceMotorNm(r: Pick<ResultadoMotorCilindros, 'parMaxNm' | 'rpmMax'>, rpm: number, acelerador: number): number {
  if (!(r.rpmMax > 0) || !(r.parMaxNm > 0)) return 0;
  const x = Math.max(0, rpm) / r.rpmMax;
  return r.parMaxNm * x * (ROCE_INTERNO + PERDIDA_BOMBEO * (1 - Math.min(1, Math.abs(acelerador))));
}

/** Lo que le llega a un eje del banco en un paso. */
export interface EntradaEjeMotor {
  /** Acelerador del motor, de −1 a 1 (se usa su valor absoluto: el banco no da marcha atrás). */
  acelerador: number;
  /** Fracción del combustible pedido que recibió (0 = sin combustible). */
  combustible: number;
  /** Carga del freno variable, en N·m (0 o más). Ausente: sin freno. */
  cargaNm?: number;
}

/**
 * El cigüeñal de un motor anclado solo (sin camino a las ruedas). Gira con su propio par contra el roce y la carga del freno; nunca va hacia atrás.
 * Lleva su ángulo (para dibujar el motor por dentro) y lo que dio el motor y el freno en el último paso.
 */
export class EjeMotorBanco {
  omegaRadS = 0;
  /** Ángulo del cigüeñal, de 0 a 720° (un ciclo de cuatro tiempos son dos vueltas). */
  anguloGrados = 0;
  /** Par del motor en el último paso (curva × acelerador × combustible), en N·m. */
  parMotorNm = 0;
  /** Par que el freno aplicó en el último paso, en N·m (puede ser menos que la carga pedida si el motor ya está parado). */
  parFrenoNm = 0;
  /** Par que se fue en acelerar el volante en el último paso, en N·m (negativo si se frenaba). */
  parAceleraNm = 0;
  /** Carga pedida en el último paso, en N·m. */
  cargaPedidaNm = 0;
  readonly inerciaKgM2: number;

  constructor(
    readonly uid: Uid,
    readonly resultado: ResultadoMotorCilindros,
  ) {
    this.inerciaKgM2 = inerciaMotorKgM2(resultado);
  }

  get rpm(): number {
    return this.omegaRadS / A_RAD_S;
  }

  avanzar(dtS: number, e: EntradaEjeMotor): void {
    const a = Math.min(1, Math.abs(Number.isFinite(e.acelerador) ? e.acelerador : 0));
    const f = Math.min(1, Math.max(0, Number.isFinite(e.combustible) ? e.combustible : 0));
    const rpm = this.rpm;
    this.parMotorNm = this.resultado.cilindros.length > 0 ? a * f * parACurvaNm(this.resultado, rpm) : 0;
    const carga = Math.max(0, Number.isFinite(e.cargaNm) ? (e.cargaNm as number) : 0);
    this.cargaPedidaNm = carga;
    const roce = roceMotorNm(this.resultado, rpm, a * f);
    const neto = this.parMotorNm - roce - carga;
    let omega = this.omegaRadS + (neto / this.inerciaKgM2) * dtS;
    // Roce y freno solo frenan: no echan el motor hacia atrás. Parado con más carga que par, queda parado.
    if (omega <= 0) omega = 0;
    // Lo que el freno aplicó de verdad: toda la carga mientras gira; parado, lo justo para sostenerlo.
    this.parFrenoNm = omega > 0 ? carga : Math.min(carga, Math.max(0, this.parMotorNm - roce));
    this.parAceleraNm = (this.inerciaKgM2 * (omega - this.omegaRadS)) / dtS;
    this.omegaRadS = omega;
    this.anguloGrados = (((this.anguloGrados + (omega * dtS * 180) / Math.PI) % 720) + 720) % 720;
  }

  reiniciar(): void {
    this.omegaRadS = 0;
    this.anguloGrados = 0;
    this.parMotorNm = 0;
    this.parFrenoNm = 0;
    this.parAceleraNm = 0;
    this.cargaPedidaNm = 0;
  }
}

/**
 * El dinamómetro sobre un eje: mira cada paso si el giro quedó estable cerca de una rpm del barrido y, si se sostiene `TIEMPO_ESTABLE_S`, guarda el punto
 * con el par promedio al freno, corregido por lo que el giro aún cambia (lo que mide un dinamómetro de verdad: el par que hace falta para sostener el motor a esas rpm).
 * Solo mide con carga (sin freno no hay par que leer) y con combustible.
 */
export class Dinamometro {
  private readonly objetivos: number[];
  private medidos = new Map<number, PuntoCurvaMotor>();
  private enCurso: { rpm: number; t: number; sumaPar: number; sumaRpm: number; n: number } | null = null;

  constructor(readonly eje: EjeMotorBanco) {
    this.objetivos = rpmsDelBarrido(eje.resultado);
  }

  /** Las rpm que puede medir (las del barrido). */
  get rpmsObjetivo(): readonly number[] {
    return this.objetivos;
  }

  registrar(dtS: number, combustible: number): void {
    const e = this.eje;
    const rpm = e.rpm;
    const objetivo = this.objetivos.find((o) => Math.abs(rpm - o) <= o * TOLERANCIA_RPM);
    if (objetivo === undefined || e.cargaPedidaNm <= 0 || !(combustible > 0)) {
      this.enCurso = null;
      return;
    }
    if (!this.enCurso || this.enCurso.rpm !== objetivo) this.enCurso = { rpm: objetivo, t: 0, sumaPar: 0, sumaRpm: 0, n: 0 };
    const c = this.enCurso;
    c.t += dtS;
    // El freno más lo que el motor gasta en acelerar: uno chico tarda en asentarse, y con el freno solo el punto saldría hasta 27 % corrido.
    c.sumaPar += e.parFrenoNm + e.parAceleraNm;
    c.sumaRpm += rpm;
    c.n++;
    if (c.t >= TIEMPO_ESTABLE_S) {
      const parNm = c.sumaPar / c.n;
      const rpmMedia = c.sumaRpm / c.n;
      // El punto se guarda en su rpm de la lista (la de la curva calculada), con el par promedio al freno: así se comparan punto a punto.
      this.medidos.set(objetivo, { rpm: objetivo, parNm, potenciaKW: potenciaDeParKW(parNm, rpmMedia) });
      this.enCurso = null;
    }
  }

  /** Los puntos medidos en esta prueba, por rpm. */
  curvaMedida(): PuntoCurvaMotor[] {
    return [...this.medidos.values()].sort((a, b) => a.rpm - b.rpm);
  }

  olvidar(): void {
    this.medidos.clear();
    this.enCurso = null;
  }
}

/** Ganancias del barrido: carga en N·m por rpm de diferencia, y por rpm·s acumuladas. Escaladas al par máximo del motor. */
const KP_POR_PAR = 0.1;
const KI_POR_PAR = 0.5;

/**
 * El barrido automático: con el motor a fondo, ajusta la carga del freno (un control proporcional e integral sobre las rpm) para sostener cada rpm del barrido,
 * de la más baja a la más alta, y pasa a la siguiente cuando el dinamómetro ya la midió. No mira la curva calculada: solo el giro.
 * Vive en quien manda las órdenes (el panel del banco); la física solo ve la carga.
 */
export class BarridoDinamometro {
  private indice = 0;
  private integral = 0;
  private carga = 0;
  readonly objetivos: number[];
  private readonly kp: number;
  private readonly ki: number;

  constructor(resultado: ResultadoMotorCilindros) {
    this.objetivos = rpmsDelBarrido(resultado);
    this.kp = KP_POR_PAR * resultado.parMaxNm;
    this.ki = KI_POR_PAR * resultado.parMaxNm;
  }

  /** La rpm que busca ahora, o null si ya terminó. */
  get objetivo(): number | null {
    return this.objetivos[this.indice] ?? null;
  }

  get terminado(): boolean {
    return this.indice >= this.objetivos.length;
  }

  /** Cuántos puntos lleva (los de la lista que ya pasó). */
  get hechos(): number {
    return Math.min(this.indice, this.objetivos.length);
  }

  /**
   * La carga de este paso, en N·m, dado el giro de ahora y los puntos ya medidos. El acelerador del barrido es 1 (lo pone quien manda las órdenes).
   * Al terminar suelta el freno (0).
   */
  paso(dtS: number, rpm: number, medidas: readonly PuntoCurvaMotor[]): number {
    while (this.objetivo !== null && medidas.some((m) => m.rpm === this.objetivo)) {
      this.indice++;
      this.integral = 0;
    }
    const obj = this.objetivo;
    if (obj === null) return (this.carga = 0);
    const error = (rpm - obj) / 100;
    // Sin carga mientras el motor sube hacia la primera rpm desde abajo: el integral no se acumula al revés.
    const integral = this.integral + error * dtS;
    const carga = this.kp * error + this.ki * integral;
    if (carga >= 0 || error > 0) this.integral = integral;
    this.carga = Math.max(0, carga);
    return this.carga;
  }
}

/** La diferencia de cada punto medido contra la curva calculada (`parACurvaNm` a esa rpm), en % del calculado, y la mayor. */
export interface ComparacionCurva {
  puntos: { rpm: number; medidoNm: number; calculadoNm: number; diferenciaPct: number }[];
  /** La mayor diferencia en %, o null sin puntos. */
  maxPct: number | null;
  /** La rpm de la mayor diferencia, o null. */
  rpmMax: number | null;
}

export function compararCurvas(r: ResultadoMotorCilindros, medida: readonly PuntoCurvaMotor[]): ComparacionCurva {
  const puntos = medida.map((m) => {
    const calculadoNm = parACurvaNm(r, m.rpm);
    const diferenciaPct = calculadoNm > 0 ? (Math.abs(m.parNm - calculadoNm) / calculadoNm) * 100 : 100;
    return { rpm: m.rpm, medidoNm: m.parNm, calculadoNm, diferenciaPct };
  });
  if (puntos.length === 0) return { puntos, maxPct: null, rpmMax: null };
  const peor = puntos.reduce((a, b) => (b.diferenciaPct > a.diferenciaPct ? b : a));
  return { puntos, maxPct: peor.diferenciaPct, rpmMax: peor.rpm };
}
