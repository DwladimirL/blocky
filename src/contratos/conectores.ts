// Contrato del nodo `conectores-piezas` (D-137, D-138) y las constantes de `encaje-conectores` (D-139, D-140). F16, BL-T16-CONTRATOS. Solo tipos, constantes y
// funciones puras: los conectores de cada pieza los calcula `src/catalogo/conectores.ts` desde `puntosUnion`, `agujeros` y la forma, y el encaje lo hace
// `src/editor/conectores/`. Un conector no es un tipo de unión nuevo: cada pareja da una unión de las de siempre (`fija` o `bisagra`), con puntos de nombre.
import type { TipoUnion } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { ExtremoUnion } from './vehiculo';

// — El conector —

/** `boton`: botón (macho) o base (hembra, donde entra un botón). `pasador`: sujeta sin girar. `agujero`: por donde pasa un pasador o un eje. `eje`: deja girar. */
export type ClaseConector = 'boton' | 'pasador' | 'agujero' | 'eje';
export const CLASES_CONECTOR = ['boton', 'pasador', 'agujero', 'eje'] as const satisfies readonly ClaseConector[];
export type SexoConector = 'macho' | 'hembra';

/** Los sexos que admite cada clase: un botón puede ser botón o base; un pasador y un eje entran (macho); un agujero recibe (hembra). */
export const SEXOS_DE_CLASE: Record<ClaseConector, readonly SexoConector[]> = {
  boton: ['macho', 'hembra'],
  pasador: ['macho'],
  agujero: ['hembra'],
  eje: ['macho'],
};

/** Un conector de una pieza, en el marco local de la pieza y ya con su tamaño (escala aplicada). */
export interface Conector {
  /** Único en la pieza y estable mientras no cambie su forma; lo guarda `Union.conector`. Mismas reglas que un id de punto (`idConectorBienFormado`). */
  id: string;
  clase: ClaseConector;
  sexo: SexoConector;
  /** En m. Un botón, en la superficie de la cara; un agujero, un eje o un pasador, a la mitad de su largo. */
  posicion: Vec3;
  /** Unitario. Un botón, hacia afuera de la cara; los demás, a lo largo. */
  eje: Vec3;
  /** Su propio radio, en m (en un botón, que es un cuadrado bajo, medio lado): no se calcula de la caja de la pieza (la varilla es una caja de 0,06 m de lado y su eje, de radio 0,03 m). */
  radioM: number;
  /** En m: lo que sale un botón, lo que mide un eje o un pasador, lo hondo de un agujero. */
  largoM: number;
  /** El punto de unión de fábrica con que se guarda la unión: un id de `puntosUnion` o de agujero (`agujero-<n>+`). Nunca `libre` (D-138). */
  punto: string;
}

/** Cuánto más ancho que el agujero puede ser lo que entra, en m: solo el redondeo de las medidas, no una holgura de juego. */
export const TOLERANCIA_RADIO_M = 1e-4;

const ID_CONECTOR = /^[\p{L}\p{N}_.:#+-]{1,48}$/u;
/** ¿Es un id de conector o de punto que se puede guardar en un plano y en un enlace? Pura. */
export function idConectorBienFormado(x: unknown): x is string {
  return typeof x === 'string' && ID_CONECTOR.test(x);
}

const esVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const esUnitario = (v: unknown): v is Vec3 => esVec(v) && Math.abs(Math.hypot(...v) - 1) < 1e-3;
const esPositivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Los errores de una lista de conectores (vacío si vale). La usa `erroresDePieza` con los que declara una definición. Pura. */
export function erroresDeConectores(conectores: readonly Conector[]): string[] {
  const errores: string[] = [];
  const ids = new Set<string>();
  for (const c of conectores) {
    const n = `el conector «${c.id}»`;
    if (!idConectorBienFormado(c.id)) errores.push(`${n} tiene un id que no se puede guardar`);
    if (ids.has(c.id)) errores.push(`${n} está repetido`);
    ids.add(c.id);
    if (!(CLASES_CONECTOR as readonly string[]).includes(c.clase)) errores.push(`${n} es de una clase desconocida`);
    else if (!SEXOS_DE_CLASE[c.clase].includes(c.sexo)) errores.push(`${n} no puede ser ${c.sexo}`);
    if (!esVec(c.posicion)) errores.push(`${n} no tiene posición`);
    if (!esUnitario(c.eje)) errores.push(`${n} necesita un eje unitario`);
    if (!esPositivo(c.radioM) || !esPositivo(c.largoM)) errores.push(`${n} necesita radio y largo positivos`);
    if (!idConectorBienFormado(c.punto) || c.punto === 'libre') errores.push(`${n} necesita un punto de unión con nombre`);
  }
  return errores;
}

// — La tabla de parejas (D-138) —

/** Por qué dos conectores no encajan. */
export type CodigoNoEncaja = 'dos-agujeros' | 'muy-grueso' | 'boton-y-agujero' | 'dos-que-entran' | 'boton-y-varilla';

/** El motivo, en palabras del jugador. `muy-grueso` lo completa `parejaDeConectores` con «eje» o «pasador». */
export const MOTIVOS_NO_ENCAJA: Record<Exclude<CodigoNoEncaja, 'muy-grueso'>, string> = {
  'dos-agujeros': 'dos agujeros no se unen solos: pasa un pasador o un eje por los dos',
  'boton-y-agujero': 'un botón no entra en un agujero: pasa un pasador o un eje',
  'dos-que-entran': 'los dos entran en un agujero: ponlos en una pieza que tenga uno',
  'boton-y-varilla': 'un eje o un pasador va en un agujero, no en un botón',
};

export type ResultadoPareja =
  /** `giraEn` (solo en la bisagra): de cuál de los dos conectores, el agujero, salen el `ancla` y el `eje` de la unión. */
  | { encaja: true; union: 'fija' }
  | { encaja: true; union: 'bisagra'; giraEn: 'mano' | 'puesta' }
  | NoEncaja<CodigoNoEncaja>;

/** Un «no encaja» con lo que la placa necesita para explicarlo. */
export interface NoEncaja<C extends CodigoNoEncaja | CodigoSinLugar = CodigoNoEncaja | CodigoSinLugar> {
  encaja: false;
  codigo: C;
  motivo: string;
  /** Solo `muy-grueso`: los dos diámetros, el de lo que entra y el del agujero. */
  medidasMm?: [number, number];
  /** Solo `ocupado` y `choca`: la pieza que ya está ahí. */
  con?: Uid;
}

/** La pareja encajaría, pero no ahí: el conector ya lo usa otra pieza, o la pieza chocaría con otra. Lo dice el encaje, que ve el vehículo; la tabla no. */
export type CodigoSinLugar = 'ocupado' | 'choca';

type LadoPareja = Pick<Conector, 'clase' | 'radioM'>;

/**
 * Qué unión dan el conector de la pieza en la mano y el de la pieza ya puesta, o por qué no encajan:
 * botón o base con botón o base → `fija`; pasador en agujero → `fija`; eje en agujero → `bisagra`; las dos últimas, igual al revés. Lo que entra no puede ser más
 * grueso que el agujero. Lo demás no encaja. Pura.
 */
export function parejaDeConectores(mano: LadoPareja, puesta: LadoPareja): ResultadoPareja {
  const no = (codigo: Exclude<CodigoNoEncaja, 'muy-grueso'>): ResultadoPareja => ({ encaja: false, codigo, motivo: MOTIVOS_NO_ENCAJA[codigo] });
  const botones = [mano, puesta].filter((c) => c.clase === 'boton').length;
  const agujeros = [mano, puesta].filter((c) => c.clase === 'agujero').length;
  if (botones === 2) return { encaja: true, union: 'fija' };
  if (agujeros === 2) return no('dos-agujeros');
  if (botones === 1) return no(agujeros === 1 ? 'boton-y-agujero' : 'boton-y-varilla');
  if (agujeros === 0) return no('dos-que-entran');
  const giraEn = mano.clase === 'agujero' ? 'mano' : 'puesta';
  const [agujero, entra] = giraEn === 'mano' ? [mano, puesta] : [puesta, mano];
  if (entra.radioM > agujero.radioM + TOLERANCIA_RADIO_M) {
    return { encaja: false, codigo: 'muy-grueso', motivo: `el ${entra.clase} es más grueso que el agujero`, medidasMm: [Math.round(entra.radioM * 2000), Math.round(agujero.radioM * 2000)] };
  }
  return entra.clase === 'eje' ? { encaja: true, union: 'bisagra', giraEn } : { encaja: true, union: 'fija' };
}

// — La pareja que recuerda una unión —

/** El conector de un extremo de una unión. */
export interface ExtremoConector {
  id: string;
  clase: ClaseConector;
}

/** `Union.conector` (D-138): qué conectores se encajaron, en el orden de los extremos `a` y `b`. Si falta, la unión es la misma: solo se olvida cómo se armó. */
export interface ParejaUnida {
  a: ExtremoConector;
  b: ExtremoConector;
}

const extremoBien = (x: unknown): x is ExtremoConector => {
  if (!x || typeof x !== 'object') return false;
  const e = x as Partial<ExtremoConector>;
  return idConectorBienFormado(e.id) && (CLASES_CONECTOR as readonly unknown[]).includes(e.clase);
};

/**
 * ¿Vale el `conector` de una unión? Dos extremos con id y clase conocida que dan el `tipo` de la unión (sin mirar radios, que no se guardan), con los dos puntos de
 * nombre. Uno que no vale se quita y la unión sigue (`descartarF16MalArmado` de `vehiculo.ts`). Pura.
 */
export function parejaUnidaBienFormada(x: unknown, union: { tipo: TipoUnion; a: ExtremoUnion; b: ExtremoUnion }): x is ParejaUnida {
  if (!x || typeof x !== 'object') return false;
  const p = x as Partial<ParejaUnida>;
  if (!extremoBien(p.a) || !extremoBien(p.b) || union.a.punto === 'libre' || union.b.punto === 'libre') return false;
  const r = parejaDeConectores({ clase: p.a.clase, radioM: 0 }, { clase: p.b.clase, radioM: 0 });
  return r.encaja && r.union === union.tipo;
}

// — Cuadrícula e imán (D-139, D-140) —

/** Distancia entre botones: 4 × 4 por cara de un bloque de 0,5 m. */
export const PASO_CUADRICULA_M = 0.125;
/** El paso fino, para las piezas chicas (F17). Divide exacto al de botones, a los 0,2 m de la viga y a 0,5 m. */
export const PASO_CUADRICULA_FINO_M = 0.025;

/** El imán agarra a esta distancia o a `IMAN_AGARRA_PX` en pantalla, lo que sea mayor, sin pasar de `IMAN_AGARRA_MAX_M`. */
export const IMAN_AGARRA_M = 0.12;
export const IMAN_AGARRA_PX = 28;
export const IMAN_AGARRA_MAX_M = 0.25;
/** Y suelta más lejos de lo que agarra, para que la pieza no parpadee entre dos sitios. */
export const IMAN_SUELTA_M = 0.18;

/**
 * Los radios del imán con la cámara a `metrosPorPx` (m de escena por px CSS a la distancia de la pieza). Al crecer el de agarrar, el de soltar crece igual
 * (siempre 1,5 veces). Sin un dato válido, los de cerca. Pura.
 */
export function radiosIman(metrosPorPx: number): { agarraM: number; sueltaM: number } {
  const enPantalla = Number.isFinite(metrosPorPx) ? metrosPorPx * IMAN_AGARRA_PX : 0;
  const agarraM = Math.min(IMAN_AGARRA_MAX_M, Math.max(IMAN_AGARRA_M, enPantalla));
  return { agarraM, sueltaM: agarraM * (IMAN_SUELTA_M / IMAN_AGARRA_M) };
}

/** Qué puso la pieza donde está, en orden de mando (D-140): el conector, la cuadrícula de botones o, sin ninguno, la superficie (D-90). */
export type GuiaEncaje = 'conector' | 'cuadricula' | 'superficie';
export const GUIAS_ENCAJE = ['conector', 'cuadricula', 'superficie'] as const satisfies readonly GuiaEncaje[];

/** Lo que gira la pieza en la mano con R, Mayús + R o «Girar 90°», según la guía; en superficie suelta sigue el paso de 15° de siempre. */
export const GIRO_MANO_GRADOS: Record<GuiaEncaje, number> = { conector: 90, cuadricula: 90, superficie: 15 };

/** Un conector de una pieza colocada: lo que se ilumina a cada lado de la pareja. */
export interface ConectorDePieza {
  pieza: Uid;
  conector: string;
}

/** Un sitio posible para la pieza en la mano: su conector, el de la pieza puesta y qué darían. */
export interface CandidatoEncaje {
  /** Id del conector de la pieza en la mano. */
  mano: string;
  puesta: ConectorDePieza;
  /** El de la pieza puesta, como lo lee el jugador: «agujero 4 de la Viga». */
  nombre: string;
  distanciaM: number;
  resultado: ResultadoPareja | NoEncaja;
}

/** Lo que muestra la barra de la mano (`Encajar.md` de BL-P13). Lo publica el encaje; la pantalla solo lo lee. */
export interface EncajeEnMano {
  /** Qué guía a la pieza; `lejos`: aún no hay nada cerca. */
  estado: GuiaEncaje | 'lejos';
  /** Del más cercano al más lejano: «Siguiente 2 de 3» es el elegido y cuántos son. */
  candidatos: CandidatoEncaje[];
  /** Índice en `candidatos`, o null sin conector. */
  elegido: number | null;
  /** Cómo quedaría al soltar: fija o girando. null si no se uniría. */
  union: 'fija' | 'bisagra' | null;
  /** Por qué no se puede soltar ahí, o null. */
  noEncaja: NoEncaja | null;
}
