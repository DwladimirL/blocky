// Contrato del nodo `dano-choques` (F13, D-111, D-116, D-121): golpes, abolladuras y uniones que se cortan.
// D-111 reemplaza a D-17 solo para golpes: una unión se corta si un golpe pasa su capacidad; el par y la carga en marcha siguen sin romper.
// D-116: desde `UMBRAL_ABOLLADURA_FRACCION` de la capacidad la pieza se abolla (solo en el dibujo); al pasarla, la unión se corta en la copia de la prueba (D-11).
// D-121: al volver al taller, la prueba devuelve el daño como dato puro (`DanoDePrueba`); lo escribe en el grafo `ModeloVehiculo` (BL-T13-REPARAR), no este contrato.
// Solo tipos, constantes y funciones puras. La capacidad la calcula BL-T13-DANO (`src/catalogo/capacidad-union.ts`); los golpes, `src/fisica/dano.ts`.
import type { IdMaterial } from './catalogo';
import type { ResultadoValidacion } from './clima';
import type { Uid, Vec3 } from './comunes';
import type { RoturaMotorPropio } from './motor-propio';
import type { Cifra } from './stats';

/** Desde qué fracción de la capacidad de su unión un golpe abolla la pieza (D-116; sin medir, lo mide BL-T13-DANO). */
export const UMBRAL_ABOLLADURA_FRACCION = 0.5;

/**
 * Lo que aguanta una unión en un golpe, en N (D-116), y de qué sale: la sección común de las dos piezas (m²) y el material más débil de las dos.
 * `capacidadN` null = no se puede decir (una pieza sin material, sección cero…): entonces `motivo`, y esa unión no se corta por golpes.
 */
export interface CapacidadUnion {
  union: Uid;
  capacidadN: number | null;
  seccionComunM2: number | null;
  materialMasDebil: IdMaterial | null;
  motivo?: string;
}

const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esTexto = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const esVec3 = (x: unknown): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every(esNumero);

/** ¿Está bien una capacidad? Con cifra: positiva, sección positiva y material; sin cifra (null): con motivo. Pura. */
export function capacidadUnionBienFormada(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es una capacidad' };
  const c = x as Partial<CapacidadUnion>;
  if (!esTexto(c.union)) return { ok: false, motivo: 'sin unión' };
  if (c.capacidadN === null) return esTexto(c.motivo) ? { ok: true } : { ok: false, motivo: 'capacidad sin cifra y sin motivo' };
  if (!esNumero(c.capacidadN) || c.capacidadN <= 0) return { ok: false, motivo: 'capacidad no positiva' };
  if (!esNumero(c.seccionComunM2) || c.seccionComunM2 <= 0) return { ok: false, motivo: 'sección común no positiva' };
  if (!esTexto(c.materialMasDebil)) return { ok: false, motivo: 'sin material más débil' };
  return { ok: true };
}

/** La capacidad como cifra para la pantalla (N, con qué la mueve), «—» con motivo si no hay. Pura. */
export function cifraCapacidad(c: CapacidadUnion): Cifra {
  return {
    nombre: 'Aguanta un golpe de',
    valor: c.capacidadN,
    unidad: 'N',
    estimada: true,
    queLaMueve: 'La sube una unión con más superficie en común y un material más fuerte; la baja la pieza más débil de las dos.',
    ...(c.capacidadN === null ? { motivo: c.motivo ?? 'sin cifra' } : {}),
    decimales: 0,
  };
}

/**
 * Un golpe sobre una pieza en un paso de la prueba (D-116): la fuerza del contacto (N) contra los umbrales de su unión.
 * `union` null = la pieza no cuelga de ninguna unión que se pueda cortar (sola o sin capacidad): solo se abolla.
 * `umbralAbolladuraN` = `UMBRAL_ABOLLADURA_FRACCION` × capacidad; `umbralCorteN` = capacidad.
 */
export interface EventoGolpe {
  pieza: Uid;
  union: Uid | null;
  fuerzaN: number;
  umbralAbolladuraN: number;
  umbralCorteN: number;
  /** Dónde pegó, en m en el marco del mundo. */
  punto: Vec3;
  /** Segundos desde que empezó la prueba. */
  tiempoS: number;
}

/** ¿Está bien un golpe? Fuerza no negativa, umbrales positivos con abolladura ≤ corte, punto y tiempo numéricos. Pura. */
export function eventoGolpeBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un golpe' };
  const g = x as Partial<EventoGolpe>;
  if (!esTexto(g.pieza)) return { ok: false, motivo: 'sin pieza' };
  if (g.union !== null && !esTexto(g.union)) return { ok: false, motivo: 'unión no es un uid ni null' };
  if (!esNumero(g.fuerzaN) || g.fuerzaN < 0) return { ok: false, motivo: 'fuerza negativa o no numérica' };
  if (!esNumero(g.umbralAbolladuraN) || g.umbralAbolladuraN <= 0 || !esNumero(g.umbralCorteN) || g.umbralCorteN <= 0) return { ok: false, motivo: 'umbral no positivo' };
  if (g.umbralAbolladuraN > g.umbralCorteN) return { ok: false, motivo: 'umbral de abolladura mayor que el de corte' };
  if (!esVec3(g.punto)) return { ok: false, motivo: 'punto no numérico' };
  if (!esNumero(g.tiempoS) || g.tiempoS < 0) return { ok: false, motivo: 'tiempo negativo' };
  return { ok: true };
}

/** Qué hace un golpe: nada por debajo del umbral de abolladura; abolla desde él; suelta si pasa el de corte y hay unión que cortar. Pura. */
export function consecuenciaGolpe(g: Pick<EventoGolpe, 'union' | 'fuerzaN' | 'umbralAbolladuraN' | 'umbralCorteN'>): 'nada' | 'abolla' | 'suelta' {
  if (g.union !== null && g.fuerzaN > g.umbralCorteN) return 'suelta';
  return g.fuerzaN >= g.umbralAbolladuraN ? 'abolla' : 'nada';
}

/** El estado de daño de una pieza en la prueba: abolladura de 0 (intacta) a 1 (lo más hundida que se dibuja) y si ya se soltó. */
export interface EstadoDanoPieza {
  pieza: Uid;
  abolladura: number;
  suelta: boolean;
  /** Dónde está el hundimiento más fuerte, en m en el marco local de la pieza. Ausente si no está abollada. */
  punto?: Vec3;
}

/** ¿Está bien el estado de una pieza? Abolladura de 0 a 1, `suelta` booleano y, si hay punto, numérico. Pura. */
export function estadoDanoPiezaBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un estado de daño' };
  const e = x as Partial<EstadoDanoPieza>;
  if (!esTexto(e.pieza)) return { ok: false, motivo: 'sin pieza' };
  if (!esNumero(e.abolladura) || e.abolladura < 0 || e.abolladura > 1) return { ok: false, motivo: 'abolladura fuera de 0 a 1' };
  if (typeof e.suelta !== 'boolean') return { ok: false, motivo: 'suelta no es true ni false' };
  if (e.punto !== undefined && !esVec3(e.punto)) return { ok: false, motivo: 'punto no numérico' };
  return { ok: true };
}

/** Una abolladura que vuelve al taller: la pieza, cuánto (más de 0, hasta 1) y dónde (m, marco local de la pieza). Es la forma de `PiezaColocada.dano`. */
export interface AbolladuraPieza {
  pieza: Uid;
  abolladura: number;
  punto: Vec3;
}

/**
 * Lo que la prueba devuelve al taller al terminar (D-121), dato puro: las piezas abolladas y las uniones que se cortaron.
 * El taller lo aplica al grafo con `ModeloVehiculo` como una operación que se deshace (BL-T13-REPARAR); la prueba nunca escribe el grafo (D-11).
 */
export interface DanoDePrueba {
  abolladuras: AbolladuraPieza[];
  unionesRotas: Uid[];
  /** F24 (D-207, campo añadido, opcional): los motores propios que se rompieron, cada uno con su causa. Ausente: ninguno. */
  motoresRotos?: RoturaMotorPropio[];
}

export const DANO_VACIO: DanoDePrueba = { abolladuras: [], unionesRotas: [] };

/** ¿Está bien el daño de una prueba? Abolladuras de más de 0 a 1 con punto, una por pieza; uniones rotas sin repetir. Pura. */
export function danoDePruebaBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object') return { ok: false, motivo: 'no es un daño' };
  const d = x as Partial<DanoDePrueba>;
  if (!Array.isArray(d.abolladuras) || !Array.isArray(d.unionesRotas)) return { ok: false, motivo: 'faltan abolladuras o uniones rotas' };
  const piezas = new Set<string>();
  for (const a of d.abolladuras as unknown[]) {
    const ab = a as Partial<AbolladuraPieza> | null;
    if (!ab || !esTexto(ab.pieza)) return { ok: false, motivo: 'abolladura sin pieza' };
    if (!esNumero(ab.abolladura) || ab.abolladura <= 0 || ab.abolladura > 1) return { ok: false, motivo: `abolladura de «${ab.pieza}» fuera de 0 a 1` };
    if (!esVec3(ab.punto)) return { ok: false, motivo: `abolladura de «${ab.pieza}» sin punto` };
    if (piezas.has(ab.pieza)) return { ok: false, motivo: `pieza «${ab.pieza}» repetida` };
    piezas.add(ab.pieza);
  }
  if (!d.unionesRotas.every(esTexto)) return { ok: false, motivo: 'unión rota que no es un uid' };
  if (new Set(d.unionesRotas).size !== d.unionesRotas.length) return { ok: false, motivo: 'unión rota repetida' };
  if (d.motoresRotos !== undefined) {
    if (!Array.isArray(d.motoresRotos) || !d.motoresRotos.every((m) => m && esTexto(m.pieza) && esTexto(m.causa))) return { ok: false, motivo: 'motor roto sin su pieza o sin su causa' };
    if (new Set(d.motoresRotos.map((m) => m.pieza)).size !== d.motoresRotos.length) return { ok: false, motivo: 'motor roto repetido' };
  }
  return { ok: true };
}

/** ¿Hay algo de daño? Pura. */
export function hayDano(d: DanoDePrueba): boolean {
  return d.abolladuras.length > 0 || d.unionesRotas.length > 0 || !!d.motoresRotos?.length;
}

/**
 * Una línea del resumen del daño, para la prueba, el diagnóstico y el taller (criterio 13: «Se soltó» con golpe contra capacidad, en N).
 * `cifra` lleva la fuerza del golpe en N (o la abolladura en %); `motivo` dice por qué, en una frase («Golpe de 5 200 N contra 4 000 N que aguanta la unión»).
 */
export interface LineaResumenDano {
  tipo: 'abollada' | 'suelta';
  pieza: Uid;
  /** Solo en `suelta`: la unión que se cortó. */
  union?: Uid;
  cifra: Cifra;
  motivo: string;
}

export interface ResumenDano {
  lineas: LineaResumenDano[];
}

/** ¿Está bien el resumen? Cada línea con tipo, pieza, cifra con unidad y motivo; `suelta` con su unión. Pura. */
export function resumenDanoBienFormado(x: unknown): ResultadoValidacion {
  if (!x || typeof x !== 'object' || !Array.isArray((x as ResumenDano).lineas)) return { ok: false, motivo: 'no es un resumen' };
  for (const l of (x as ResumenDano).lineas) {
    if (!l || (l.tipo !== 'abollada' && l.tipo !== 'suelta')) return { ok: false, motivo: 'línea de tipo desconocido' };
    if (!esTexto(l.pieza)) return { ok: false, motivo: 'línea sin pieza' };
    if (l.tipo === 'suelta' && !esTexto(l.union)) return { ok: false, motivo: 'pieza suelta sin la unión que se cortó' };
    if (!l.cifra || !esTexto(l.cifra.unidad) || !esTexto(l.cifra.queLaMueve)) return { ok: false, motivo: 'cifra sin unidad o sin qué la mueve' };
    if (l.cifra.valor === null && !esTexto(l.cifra.motivo)) return { ok: false, motivo: 'cifra «—» sin motivo' };
    if (!esTexto(l.motivo)) return { ok: false, motivo: 'línea sin motivo' };
  }
  return { ok: true };
}
