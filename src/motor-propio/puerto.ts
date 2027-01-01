// Nodo `motor-propio` (F24, D-204, D-210): por dónde el juego usa el código del taller de motores sin traerlo. La hoja, la transmisión, la energía y la física preguntan aquí; las cuentas las
// pone `calculo.ts` cuando baja (`src/perezoso/motor-propio.ts`). Mientras no está, no hay cifras ni motor vivo, y cada quien dice «—» con su motivo.
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio, MotorPropio, MotorPropioRoto, SucesoMotorPropio } from '../contratos/motor-propio';
import type { MotorDeTransmision } from '../contratos/transmision';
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

/** Par a esas vueltas en una curva de puntos a pasos iguales; fuera de ella, el del extremo. */
export function enCurva(curva: CifrasMotorPropio['curva'], rpm: number, que: 'parNm' | 'frenoNm'): number {
  const n = curva.length;
  if (!n) return 0;
  const x = n > 1 ? Math.min(n - 1, Math.max(0, ((rpm - curva[0]!.rpm) / (curva[n - 1]!.rpm - curva[0]!.rpm)) * (n - 1))) : 0;
  const i = Math.floor(x);
  return curva[i]![que] + (curva[Math.min(n - 1, i + 1)]![que] - curva[i]![que]) * (x - i);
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
export type LecturaDeTransmision = Pick<EstadoMotorPropio, 'marcha' | 'haciaMarcha' | 'cambiando' | 'subiendo' | 'tiron' | 'golpeHolgura' | 'rpmCardan' | 'trenRoto'>;

/** El motor de una pieza corriendo en la prueba. Para la transmisión es un `MotorDeTransmision` con `llevar`. */
export interface MotorVivoPropio extends MotorDeTransmision {
  readonly pieza: Uid;
  llevar: NonNullable<MotorDeTransmision['llevar']>;
  readonly rpmAgarre: number;
  /** ¿Está encendido? Apagado, arrancando o roto no empuja, y su acople va suelto. */
  readonly anda: boolean;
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
  /** Como al empezar la prueba. Los grados siguen contando. */
  reiniciar(): void;
  /** Cómo está ahora. Se lleva los sucesos: cada uno sale una sola vez. */
  estado(t: LecturaDeTransmision | null, rpm: number, velMs: number): EstadoMotorPropio;
}

export interface CodigoMotorPropio {
  cifras(m: MotorPropio): CifrasMotorPropio;
  /** La copia limpia, con lo que mide y pesa recalculado; la misma si ya estaba al día. */
  alDia(m: MotorPropio): MotorPropio;
  crear(pieza: Uid, m: MotorPropio, roto: MotorPropioRoto | undefined, irrompible: boolean): MotorVivoPropio;
}

let codigo: CodigoMotorPropio | null = null;

/** Lo pone el trozo cuando baja; null solo en las pruebas. */
export const usarCodigoMotorPropio = (c: CodigoMotorPropio | null): void => void (codigo = c);
export const codigoMotorPropio = (): CodigoMotorPropio | null => codigo;

export const llevaMotorPropio = (g: Pick<GrafoVehiculo, 'piezas'>): boolean => g.piezas.some((p) => p.motorPropio !== undefined);
/** ¿Falta bajar el código para este vehículo? */
export const esperaMotorPropio = (g: Pick<GrafoVehiculo, 'piezas'>): boolean => codigo === null && llevaMotorPropio(g);

/** Las cifras del motor de una pieza, o null si no lleva o si su código no ha bajado. */
export const cifrasDePieza = (p: PiezaColocada | undefined): CifrasMotorPropio | null => (p?.motorPropio && codigo ? codigo.cifras(p.motorPropio) : null);

export const MOTIVO_CARGANDO = 'tu motor todavía se está cargando';
export const MOTIVO_SIN_MOTOR = 'la pieza no tiene un motor puesto';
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
