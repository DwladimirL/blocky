// Nodo `motor-propio` (F24, D-204, D-210): por dónde el juego usa el código del taller de motores sin traerlo. La hoja, la transmisión, la energía y la física preguntan aquí; las cuentas las
// pone `calculo.ts` cuando baja (`src/perezoso/motor-propio.ts`). Mientras no está, no hay cifras ni motor vivo, y cada quien dice «—» con su motivo.
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio, MotorPropio, MotorPropioRoto, SucesoMotorPropio } from '../contratos/motor-propio';
import type { ResultadoMotorCilindros } from '../contratos/catalogo';
import type { MotorDeTransmision, PapelGiro } from '../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';

/** Un punto de la curva a fondo: con la parte eléctrica, si la lleva, y lo que retiene sin gas. */
export interface PuntoMotorPropio {
  rpm: number;
  parNm: number;
  frenoNm: number;
}

/** Las cifras de un motor propio, todas de `calcular` del taller de motores. Con ayuda eléctrica, el par y la potencia son los de los dos juntos. */
export interface CifrasMotorPropio {
  cilindradaCm3: number;
  parMaxNm: number;
  rpmParMax: number;
  potenciaKW: number;
  rpmPotencia: number;
  /** La potencia que sale del combustible, sin la parte eléctrica. */
  potenciaCombustibleKW: number;
  rpmCorte: number;
  rpmRalenti: number;
  /** Desde qué vueltas conviene que agarre el acople a fondo. */
  rpmAgarre: number;
  masaKg: number;
  inerciaKgM2: number;
  /** A fondo, y en marcha lenta (estimado), en L/h. */
  gastoLh: number;
  ralentiLh: number;
  /** De la marcha lenta al corte, a pasos iguales. */
  curva: readonly PuntoMotorPropio[];
  /** Por qué no enciende, con qué hacer; «» si enciende. */
  noEnciende: string;
}

/** Lo que el motor vivo no sabe y se le dice antes de cada paso de la física. */
export interface PasoMotorPropio {
  /** ¿Le llega combustible? Si no, por qué, en palabras del jugador; «» si le llega. */
  sinCombustible: string;
  nitroso: boolean;
  /** El pedal del freno, de 0 a 1: con él, un híbrido recarga más. */
  freno: number;
}

/** Lo que la transmisión del vehículo le cuenta al sonido y al dibujo. */
export interface LecturaDeTransmision extends Pick<EstadoMotorPropio, 'marcha' | 'haciaMarcha' | 'cambiando' | 'subiendo' | 'rpmCardan'> {
  /** La pieza del camino que se rompió, y si fue por dar demasiadas vueltas. */
  rota?: PapelGiro;
  porVueltas: boolean;
}

/** El motor de una pieza corriendo en la prueba. Para la transmisión es un `MotorDeTransmision` con `llevar`. */
export interface MotorVivoPropio extends MotorDeTransmision {
  readonly pieza: Uid;
  llevar: NonNullable<MotorDeTransmision['llevar']>;
  readonly rpmAgarre: number;
  /** ¿Está encendido? Apagado, arrancando o roto no empuja, y su acople va suelto. */
  readonly anda: boolean;
  readonly roto: boolean;
  /** Lo girado desde que empezó la prueba, sin volver a 0. */
  readonly grados: number;
  /** Lo que gastó en el último paso, en L/h. */
  readonly gastoLh: number;
  /** Por qué no anda; «» si anda o si está arrancando. */
  readonly causa: string;
  /** La rotura de esta prueba; null si no se rompió o si ya llegó roto. */
  readonly rotura: MotorPropioRoto | null;
  empezarPaso(p: PasoMotorPropio): void;
  terminarPaso(): void;
  /** Un suceso de la caja o del tren, en su sitio entre los del motor. */
  anotar(s: SucesoMotorPropio): void;
  /** Entró una marcha con esta diferencia de vueltas. */
  alEngranar(rpm: number): void;
  /** La holgura del tren se recorrió de golpe, a estos rad/s. */
  alChocar(radS: number): void;
  /** Como al empezar la prueba. Los grados siguen contando. */
  reiniciar(): void;
  /** Cómo está ahora. Se lleva los sucesos: cada uno sale una sola vez. */
  estado(t: LecturaDeTransmision | null, rpm: number, velMs: number): EstadoMotorPropio;
}

export interface CodigoMotorPropio {
  cifras(m: MotorPropio): CifrasMotorPropio;
  /** La copia limpia, con lo que mide y pesa recalculado; la misma si ya estaba al día. */
  alDia(m: MotorPropio): MotorPropio;
  /** Sus cifras en la forma de los demás motores. Sin fuerza, por `motivo`, no lleva cilindros: así no gasta. */
  resultado(m: MotorPropio, motivo: string | null): ResultadoMotorCilindros;
  /** Por qué no anda el motor de esta pieza y qué hacer, para el diagnóstico; «» si anda. `m` es cómo va en la prueba; en el taller no hay. */
  noAnda(p: PiezaColocada, m: Pick<EstadoMotorPropio, 'estado' | 'causa'> | undefined, conTanque: boolean): string;
  /** El motor de la curva a fondo, para estimar la transmisión en la hoja. `energia` da de 0 a 1 cuánto recibe de lo que pide. */
  deCurva(m: MotorPropio, energia: () => number): MotorDeTransmision;
  crear(pieza: Uid, m: MotorPropio, roto: MotorPropioRoto | undefined, irrompible: boolean): MotorVivoPropio;
}

let codigo: CodigoMotorPropio | null = null;

/** Lo pone el trozo cuando baja; null solo en las pruebas. */
export const usarCodigoMotorPropio = (c: CodigoMotorPropio | null): void => void (codigo = c);
export const codigoMotorPropio = (): CodigoMotorPropio | null => codigo;

export const llevaMotorPropio = (g: Pick<GrafoVehiculo, 'piezas'>): boolean => g.piezas.some((p) => p.motorPropio !== undefined);
/** ¿Falta bajar el código para este vehículo? */
export const esperaMotorPropio = (g: Pick<GrafoVehiculo, 'piezas'>): boolean => codigo === null && llevaMotorPropio(g);

export const MOTIVO_CARGANDO = 'tu motor se está cargando';
export const MOTIVO_SIN_MOTOR = 'no hay motor';
export const MOTIVO_SIN_TANQUE = 'ningún tanque con combustible tiene cable a tu motor';
export const MOTIVO_ROTO = 'tu motor está roto: toca «Reparar»';

/** Por qué el motor de esta pieza no da fuerza, sin contar el combustible; null si la da. */
export function motivoSinFuerza(p: PiezaColocada): string | null {
  if (!p.motorPropio) return MOTIVO_SIN_MOTOR;
  if (p.motorPropioRoto) return MOTIVO_ROTO;
  if (!codigo) return MOTIVO_CARGANDO;
  return codigo.cifras(p.motorPropio).noEnciende || null;
}

const alDia = new WeakMap<object, GrafoVehiculo>();
/** El vehículo con cada motor propio limpio y con su medida y su peso de ahora; el mismo si no lleva, si ya estaban al día o si el código no ha bajado. No toca el que recibe. */
export function grafoAlDia(g: GrafoVehiculo): GrafoVehiculo {
  const c = codigo;
  if (!c || !llevaMotorPropio(g)) return g;
  let r = alDia.get(g);
  if (!r) {
    let cambia = false;
    const piezas = g.piezas.map((p) => {
      const m = p.motorPropio && c.alDia(p.motorPropio);
      if (m === p.motorPropio) return p;
      cambia = true;
      return { ...p, motorPropio: m! };
    });
    alDia.set(g, (r = cambia ? { ...g, piezas } : g));
  }
  return r;
}
