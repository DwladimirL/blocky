// Contrato del nodo `motor-propio` (F24, D-202 a D-210, BL-T24-CONTRATOS): el motor que se armó en el taller de motores, copiado dentro de una pieza del vehículo; cómo está en cada
// cuadro de la prueba, para el sonido y el dibujo; y el texto de «Copiar motor» y «Pegar motor». Solo tipos, constantes y funciones puras. La limpieza de lo que llega de afuera está en
// `src/motor-propio/limpiar.ts`. Del taller de motores solo se toman tipos: nada de su código entra a la carga inicial (D-210).
import type { Tono } from '../taller-motores/receta';
import type { EstadoMotor, Suceso } from '../taller-motores/marcha';
import type { ConfigMotor } from '../taller-motores/modelo';
import type { ConfigTransmision, IdEslabon } from '../taller-motores/transmision';
import type { Uid, Vec3 } from './comunes';

/** El id de su pieza en el catálogo, y el de su brida: el mismo de los demás motores (`BRIDA_MOTOR`), atrás y a la altura del cigüeñal. */
export const ID_PIEZA_MOTOR_PROPIO = 'motor-propio';

/** Lo más que lleva un vehículo (D-202). */
export const MAX_MOTORES_PROPIOS = 8;
/** El nombre, en caracteres, como en el taller de motores. */
export const LARGO_MAX_NOMBRE_MOTOR = 40;
/** La causa de una rotura, en caracteres: por debajo de lo que un enlace admite en un texto. */
export const LARGO_MAX_CAUSA = 200;
/** Lo más largo que se acepta al pegar un motor, en caracteres. Uno con su tono ocupa cerca de 1 700. */
export const LARGO_MAX_TEXTO_MOTOR = 8_000;
/** Lo que puede medir por lado y pesar. Los 37 de fábrica van de 0,16 a 1,5 m y de 23 a 3950 kg. */
export const LADO_MOTOR_M = { min: 0.1, max: 3 } as const;
export const MASA_MOTOR_KG = { min: 1, max: 10_000 } as const;

// — La copia —

/** Lo que es del carro y no del motor: en el vehículo mandan sus piezas y su interruptor «Irrompible» (D-207). */
export type CampoDelCarro = 'masaCarroKg' | 'radioRuedaM' | 'agarre' | 'traccion' | 'salidaLanzada' | 'irrompible';
/** Un motor del taller de motores sin su transmisión ni su carro: 57 campos. */
export type ConfigMotorPropio = Omit<ConfigMotor, keyof ConfigTransmision | CampoDelCarro>;

/** Lo que mide y pesa. Lo calcula el taller de motores; aquí va guardado para armar mientras baja su código, y cuando baja manda lo recalculado. */
export interface MedidasMotorPropio {
  /** Ancho (X), alto (Y) y largo (Z), en m, sin la cola del escape. */
  cajaM: Vec3;
  /** Del fondo de la caja al eje del cigüeñal, en m: por ahí sale el giro. */
  ciguenalM: number;
  masaKg: number;
}

/**
 * El motor de una pieza, copiado entero (D-202): cambiarlo o borrarlo en su taller no cambia el vehículo. Si un campo de `config` cambia de significado en el taller de motores, se sube
 * `VERSION_MOTOR_PROPIO` y la copia lo dice en `version`; sin ese campo, es la 1.
 */
export interface MotorPropio extends MedidasMotorPropio {
  version?: number;
  config: ConfigMotorPropio;
  /** Solo si se le armó un sonido; ausente, el que le toca por sus piezas. */
  tono?: Tono;
  /** De qué motor guardado salió. Ausente: de ninguno de este navegador (de fábrica, pegado o llegado en un enlace). */
  origen?: OrigenMotor;
}

/**
 * De qué motor guardado en este navegador se copió, para decir «El guardado cambió» (`cambioDelGuardado`, `src/motor-propio/limpiar.ts`). Solo vale aquí: un enlace y «Copiar motor» salen y
 * entran sin él, y quien abre un archivo ajeno lo quita con `sinOrigenDeMotores`; si no, un motor ajeno se creería copia de uno propio que se llama igual.
 */
export interface OrigenMotor {
  /** El nombre del guardado al copiarlo: los guardados se distinguen por su nombre. */
  nombre: string;
  /** Cómo estaba al copiarlo: `huellaDeMotor`. */
  huella: string;
  /** «Dejarlo así»: la huella del cambio que se dejó pasar. Si el guardado cambia otra vez, se vuelve a avisar. */
  dejado?: string;
}
export const VERSION_MOTOR_PROPIO = 1;

/** El motor se rompió en una prueba (D-207): no empuja ni suena hasta «Reparar». Su copia queda intacta. */
export interface MotorPropioRoto {
  /** Qué pasó y qué hacer, con el texto del taller de motores. Puede venir de otra persona: se trata como texto, nunca como HTML. */
  causa: string;
}

/** Un motor que se rompió en la prueba, para llevarlo al taller (`DanoDePrueba.motoresRotos`). */
export interface RoturaMotorPropio extends MotorPropioRoto {
  pieza: Uid;
}

/** Algo de un motor propio que se quitó al leer un vehículo, y por qué. */
export interface DescarteF24 {
  /** `motor`: la copia entera, y la pieza queda sin motor. `tono`: solo su sonido. `roto`: solo la marca de rotura. */
  que: 'motor' | 'tono' | 'roto';
  pieza?: Uid;
  /** En palabras del jugador. No repite texto del vehículo. */
  motivo: string;
}

/** El aviso al abrir un vehículo que perdió algo de F24: «» si no perdió nada que se note. Pura. */
export function motivoDescartesF24(r: { ok: boolean; descartesF24?: readonly DescarteF24[] }): string {
  const de = (que: DescarteF24['que']) => (r.ok && r.descartesF24 ? r.descartesF24.filter((d) => d.que === que) : []);
  const [motores, tonos] = [de('motor'), de('tono')];
  const frases: string[] = [];
  if (motores.length === 1) frases.push('Un motor de este carro no se pudo leer y se quitó. Pon otro desde «Mis motores».');
  if (motores.length > 1) frases.push(`${motores.length} motores de este carro no se pudieron leer y se quitaron. Pon otros desde «Mis motores».`);
  if (tonos.length) frases.push(tonos.length === 1 ? 'El sonido de un motor no se pudo leer: suena con el suyo de fábrica.' : `El sonido de ${tonos.length} motores no se pudo leer: suenan con el suyo de fábrica.`);
  return frases.join(' ');
}

// — «Copiar motor» y «Pegar motor» (D-203) —

export const FORMATO_TEXTO_MOTOR = 'blocky-motor';
/** El texto del portapapeles: el formato y la misma copia que va en la pieza, sin su `origen`. */
export interface TextoMotor {
  formato: typeof FORMATO_TEXTO_MOTOR;
  motor: MotorPropio;
}

/** Lo que pone «Copiar motor» en el portapapeles. Lo lee `leerTextoDeMotor` (`src/motor-propio/limpiar.ts`). Pura. */
export function textoDeMotor(motor: MotorPropio): string {
  const { origen: _aqui, ...copia } = motor;
  return JSON.stringify({ formato: FORMATO_TEXTO_MOTOR, motor: copia } satisfies TextoMotor);
}

// — El motor en la prueba, cuadro a cuadro —

export type SucesoMotorPropio = Suceso;

/** Cuánto se le pide a la parte más castigada, contra lo que aguanta. */
export interface EsfuerzoMotor {
  /** 1 es su límite: por encima se castiga, y si dura, se rompe. Puede pasar de 1. */
  readonly uso: number;
  /** Lo que se mide y su límite, en la misma unidad, para «7200 de 7000 rpm»; null si el taller de motores no los da. */
  readonly cifras: { readonly que: string; readonly valor: number; readonly limite: number; readonly unidad: string } | null;
}

/**
 * Cómo está un motor en este cuadro (D-204, D-206). Lo escribe FUERZA; SONIDO y DIBUJO lo leen y no cambian nada. Los nombres y las unidades son los del motor vivo del taller de motores, así
 * que se le pasa tal cual a lo que allá mueve el sonido, el temblor y las llamas. Con la prueba en pausa no cambia y `sucesos` va vacío.
 */
export interface EstadoMotorPropio {
  readonly pieza: Uid;
  readonly estado: EstadoMotor;
  /** Por qué está roto o no enciende (sin combustible, no enciende con esa mezcla…); «» si anda. */
  readonly causa: string;
  readonly rpm: number;
  /** Grados girados por el cigüeñal desde que empezó la prueba: no vuelven a 0. El dibujo y el sonido siguen estos, no las vueltas por el tiempo. */
  readonly grados: number;
  /** El acelerador que se le pide y la mariposa, que lo sigue con un retraso corto, de 0 a 1. */
  readonly gas: number;
  readonly aire: number;
  /** Lo que da ahora en el cigüeñal, en N·m (negativo si retiene); lo mismo con la parte eléctrica, y el máximo de este motor. */
  readonly par: number;
  readonly parJunto: number;
  readonly parMaxNm: number;
  /** `par` contra `parMaxNm`, de 0 a 1. */
  readonly carga: number;
  /** ¿Hay chispa? No la hay apagado, en el corte ni al subir de marcha. */
  readonly chispa: boolean;
  readonly cortando: boolean;
  /** Lo que sopla, en bar: todo junto y solo el turbo. */
  readonly bar: number;
  readonly turbo: number;
  /** Cuánto agarra el embrague del compresor y cuánto trabaja el anti-lag, de 0 a 1. */
  readonly compresor: number;
  readonly antilag: number;
  /** Óxido nitroso: lo que entra ahora y lo que queda en la botella, de 0 a 1. */
  readonly chorro: number;
  readonly botella: number;
  /** Los segundos de óxido nitroso que quedan con el botón apretado a fondo; null si el motor no lleva. */
  readonly nitrosoS: number | null;
  /** La parte eléctrica, en N·m (negativo cuando recarga), y su batería, de 0 a 1. */
  readonly electrico: number;
  readonly bateria: number;
  /** 1 mientras la mitad de los cilindros descansa. */
  readonly descanso: 0 | 1;
  readonly callada: boolean;
  /** Vueltas desde las que las válvulas ya no siguen a la leva. */
  readonly flotan: number;
  /** El castigo acumulado, de 0 a 1: a 1 se rompe. */
  readonly dano: number;
  /** Cuánto se le exige ahora; roto, lo que lo rompió. null apagado. */
  readonly esfuerzo: EsfuerzoMotor | null;
  /** Lo que gasta ahora, en L/h. */
  readonly gastoLh: number;
  // Lo que le llega de la transmisión del vehículo. Sin transmisión: punto muerto y ceros (D-205).
  /** 0 es punto muerto; −1, la reversa. */
  readonly marcha: number;
  readonly haciaMarcha: number;
  /** Lo que falta del cambio en curso, en s, y si es hacia una marcha más larga. */
  readonly cambiando: number;
  readonly subiendo: boolean;
  /** Lo distintas que iban las vueltas al entrar la marcha y lo fuerte que chocaron los dientes, de 0 a 1. */
  readonly tiron: number;
  readonly golpeHolgura: number;
  readonly rpmCardan: number;
  readonly velMs: number;
  readonly trenRoto: IdEslabon | null;
  /** La salida lanzada es del carro del taller de motores: aquí siempre 0. */
  readonly sostiene: number;
  /** Lo que pasó desde el cuadro anterior, en orden. Cada uno sale una sola vez. */
  readonly sucesos: readonly SucesoMotorPropio[];
}
