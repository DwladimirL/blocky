// Contrato del nodo `pasos-pieza` (F23, D-199, BL-T20-CONTRATOS): lo que se le hizo a una pieza, en orden y guardado como receta, para cambiar un paso viejo y rehacer los de después. Amplía
// los `rasgos` de F16: `PiezaColocada.pasos` guarda la lista y `PiezaColocada.malla`, la forma que producen, así que quien no sabe de pasos muestra la pieza igual. Rehacerlos es de
// `src/catalogo/malla/pasos/`. Solo tipos, constantes y funciones puras.
//
// Las cotas de un dibujo no van en el paso: viven en `Rasgo.cotas` (`src/contratos/rasgos.ts` dice en cuál de los dos). El dibujo son los rasgos de todos los pasos `dibujo` del mismo plano,
// también los apagados.
import { TOPE_TRIANGULOS_MALLA } from '../catalogo/malla/nucleo/topes';
import type { Vec3 } from './comunes';
import { COORDENADA_MAX_MM, leerIdArista, mallaBienFormada, TIPOS_BOOLEANA, triangulosDeMalla, type IdArista, type MallaPieza, type TipoBooleana } from './malla';
import { cotasQueValen, esIdDeRasgo, huellaDeMalla, planoCaraBienFormado, problemaDeContornoCara, problemaDeRasgo, type PlanoCara, type PuntoCara, type Rasgo } from './rasgos';
import { referenciaBienFormada, type Referencia } from './relaciones';

export { cotasAlDia, type Cota, type ParteDibujo, type TipoCota } from './rasgos';

export const MAX_PASOS_POR_PIEZA = 64;
/** Las caras o las aristas que nombra un paso, como mucho. */
export const MAX_REFERENCIAS_POR_PASO = 256;
/** Cuántas copias da «Repetir» como mucho, con la original. */
export const MAX_COPIAS_POR_PASO = 64;

/**
 * Una cara o una arista de la pieza tal como la dejaron los pasos anteriores: su id en esa malla y, por si cambió, dónde estaba y hacia dónde miraba. Primero se busca por id; si no está o ya no
 * se parece, por cercanía. Si no aparece, el paso queda `perdido`.
 */
export type ReferenciaPaso = Omit<Referencia, 'pieza' | 'conector' | 'clase'> & {
  clase: 'cara' | 'arista';
  aristaMalla?: IdArista;
  /** El id del paso que hizo esa cara o esa arista; ausente, ya estaba en la forma de partida. Sin él apagar un paso correría los ids y el mismo número sería otra cara. Puede nombrar uno que ya no está. */
  de?: string;
  /** Solo en una `cara`: la cara plana entera, aunque la malla la tenga partida (dibujar en ella la parte). Ausente: solo esa cara de la malla. */
  entera?: true;
};

/** Una fila de copias. */
export interface TramoRepetido {
  /** Hacia dónde sigue, en el marco de la pieza (de cualquier largo). */
  direccion: Vec3;
  /** De una copia a la siguiente, en mm. */
  pasoMm: number;
  /** Cuántas en total, con la original: 2 o más. */
  cantidad: number;
}
/** Cómo se reparten las copias: en fila (con `segunda`, en rejilla) o en círculo alrededor de un eje. */
export type PatronRepetir =
  | ({ clase: 'fila'; segunda?: TramoRepetido } & TramoRepetido)
  /** `grados`: 360 (por defecto), la vuelta entera; menos, la última queda justo ahí; negativo, al revés. `sinGirarDesdeMm`: las copias no giran sobre sí mismas, siguen este punto. */
  | { clase: 'circulo'; centroMm: Vec3; eje: Vec3; cantidad: number; grados?: number; sinGirarDesdeMm?: Vec3 };

/** Lo que hace cada paso. Medidas en mm y en el marco de la pieza. */
export type OperacionPaso =
  /** Un dibujo hundido o levantado (F16). El id del paso es el de su rasgo. */
  | { tipo: 'dibujo'; rasgo: Rasgo; /** La cara donde va, por su id. La pista es `rasgo.plano`. */ caraMalla?: number; /** Como `ReferenciaPaso.de`. */ de?: string }
  /** `distanciaMm`, entero: positivo saca, negativo hunde. */
  | { tipo: 'extruir'; caras: ReferenciaPaso[]; distanciaMm: number; atravesar?: true; margenMm?: number }
  /** `segmentos`: 1 bisela, más redondea. */
  | { tipo: 'bisel'; aristas: ReferenciaPaso[]; anchoMm: number; segmentos: number }
  /** Quita lo que queda del lado de `normal`. */
  | { tipo: 'corte'; puntoMm: Vec3; normal: Vec3 }
  /** No cambia la forma: parte sus caras. `dondePct`, con un solo corte. */
  | { tipo: 'bucle'; arista: ReferenciaPaso; cortes: number; dondePct?: number }
  /** `como` ausente: la pieza es lo que sale de girar. Solo puede ser el primer paso, y la forma de partida no cuenta. */
  | { tipo: 'girar'; plano: PlanoCara; perfilMm: PuntoCara[]; eje: { puntoMm: PuntoCara; direccion: PuntoCara }; grados?: number; lados?: number; como?: TipoBooleana }
  /**
   * `que`: el id del paso que se repite, uno anterior que no sea otro `repetir`; se vuelve a hacer en cada copia, así que cambiarlo las cambia todas. Ausente: la pieza entera se suma a sí
   * misma. `saltadas`: las copias que no se hacen, contadas desde la original, que es la 0 y no se salta.
   */
  | { tipo: 'repetir'; que?: string; patron: PatronRepetir; saltadas?: number[] }
  /** `espesorMm`, entero. */
  | { tipo: 'vaciar'; abiertas: ReferenciaPaso[]; espesorMm: number };

export type TipoPaso = OperacionPaso['tipo'];
export const TIPOS_PASO = ['dibujo', 'extruir', 'bisel', 'corte', 'bucle', 'girar', 'repetir', 'vaciar'] as const satisfies readonly TipoPaso[];

export type PasoPieza = {
  /** Único en la pieza y estable al cambiarlo. */
  id: string;
  /** La persona lo apagó: la pieza se hace sin él. */
  apagado?: true;
} & OperacionPaso;

export interface PasosPieza {
  /** La forma de la que parten. Ausente: la de fábrica (con sus `parametros` o su `esculpido`). Lo esculpido a mano se junta aquí. */
  base?: MallaPieza;
  /** En el orden en que se hacen. Uno o más: sin pasos, el campo no va. */
  lista: PasoPieza[];
  /** `huellaDeMalla` de la `malla` que produjeron. Si la malla cambió por otro camino ya no coincide, y la lista no vale: la pieza se queda con su malla. */
  huella: string;
}

/**
 * Cómo quedó un paso al rehacer. No se guarda: de esto, el plano solo lleva `apagado`. `perdido`: lo que usa no está (su cara, o el paso que repite); la pieza se hace sin él y vuelve solo
 * cuando lo que usa vuelva.
 */
export type EstadoPaso = { id: string; estado: 'bien' | 'apagado' } | { id: string; estado: 'perdido'; /** El paso que hay que encender o revisar, si se sabe cuál. */ por?: string; motivo?: string };

/** Lo que da rehacer una pieza. Si un paso no se puede calcular, `ok: false`: no cambia nada, la pieza conserva su última forma buena y se dice cuál paso es y por qué. */
export type ResultadoPasos = { ok: true; malla: MallaPieza; estados: EstadoPaso[] } | { ok: false; paso: string; motivo: string };

// — Leer —

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const en = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const entero = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && en(x, min, max);
const esVec = (x: unknown, n: number): boolean => Array.isArray(x) && x.length === n && x.every((v) => en(v, -COORDENADA_MAX_MM, COORDENADA_MAX_MM));
const esDireccion = (x: unknown, n: number): boolean => esVec(x, n) && Math.hypot(...(x as number[])) > 1e-9;
const falta = (x: unknown): x is undefined => x === undefined;

const deBien = (r: unknown): r is Record<string, unknown> => esObjeto(r) && (falta(r.de) || esIdDeRasgo(r.de));

function problemaDeReferencias(x: unknown, clase: 'cara' | 'arista'): string | null {
  if (!Array.isArray(x) || !x.length) return clase === 'cara' ? 'no dice en qué cara va' : 'no dice en qué borde va';
  if (x.length > MAX_REFERENCIAS_POR_PASO) return `usa más de ${MAX_REFERENCIAS_POR_PASO} caras o bordes`;
  const bien = x.every((r) => deBien(r) && (falta(r.entera) || (r.entera === true && clase === 'cara')) && referenciaBienFormada(r) && r.clase === clase && (falta((r as ReferenciaPaso).aristaMalla) || (clase === 'arista' && typeof (r as ReferenciaPaso).aristaMalla === 'string' && leerIdArista((r as ReferenciaPaso).aristaMalla!) !== null)));
  return bien ? null : clase === 'cara' ? 'no dice bien en qué cara va' : 'no dice bien en qué borde va';
}

function problemaDePatron(p: unknown): string | null {
  const MAL = 'no dice bien cómo se reparten las copias';
  if (!esObjeto(p)) return MAL;
  const muchas = `pide más de ${MAX_COPIAS_POR_PASO} copias`;
  if (p.clase === 'circulo') {
    if (!esVec(p.centroMm, 3) || !esDireccion(p.eje, 3) || !entero(p.cantidad, 2, Infinity)) return MAL;
    if (!falta(p.grados) && !(en(p.grados, -360, 360) && Math.abs(p.grados) >= 1)) return MAL;
    if (!falta(p.sinGirarDesdeMm) && !esVec(p.sinGirarDesdeMm, 3)) return MAL;
    return p.cantidad > MAX_COPIAS_POR_PASO ? muchas : null;
  }
  const tramo = (t: unknown): boolean => esObjeto(t) && esDireccion(t.direccion, 3) && en(t.pasoMm, 0, COORDENADA_MAX_MM) && t.pasoMm > 0 && entero(t.cantidad, 2, Infinity);
  if (p.clase !== 'fila' || !tramo(p) || (!falta(p.segunda) && !tramo(p.segunda))) return MAL;
  return copiasDelPatron(p as unknown as PatronRepetir) > MAX_COPIAS_POR_PASO ? muchas : null;
}

/** Cuántas copias pide un patrón, con la original. Pura. */
export const copiasDelPatron = (p: PatronRepetir): number => p.cantidad * (p.clase === 'fila' ? (p.segunda?.cantidad ?? 1) : 1);

/** Por qué un paso no vale, o null. `antes`: los que van antes que él, ya buenos. Si cabe en la pieza lo dice quien la rehace. Pura. */
export function problemaDePaso(x: unknown, antes: readonly PasoPieza[]): string | null {
  if (!esObjeto(x) || !esIdDeRasgo(x.id)) return 'no tiene un id que se pueda guardar';
  if (antes.some((p) => p.id === x.id)) return 'repite el id de otro';
  if (!falta(x.apagado) && x.apagado !== true) return 'no se entiende si está apagado';
  switch (x.tipo) {
    case 'dibujo': {
      const mal = problemaDeRasgo(x.rasgo);
      if (mal) return mal;
      if ((x.rasgo as Rasgo).id !== x.id) return 'no lleva el id de su dibujo';
      return deBien(x) && (falta(x.caraMalla) || entero(x.caraMalla, 0, Infinity)) ? null : 'no dice bien en qué cara va';
    }
    case 'extruir':
      if (!entero(x.distanciaMm, -COORDENADA_MAX_MM, COORDENADA_MAX_MM) || x.distanciaMm === 0) return 'necesita una distancia en mm enteros';
      if (!falta(x.atravesar) && (x.atravesar !== true || x.distanciaMm > 0)) return 'solo se atraviesa al hundir';
      if (!falta(x.margenMm) && !en(x.margenMm, 0, COORDENADA_MAX_MM)) return 'necesita un margen de 0 mm o más';
      return problemaDeReferencias(x.caras, 'cara');
    case 'bisel':
      if (!en(x.anchoMm, 0, COORDENADA_MAX_MM) || x.anchoMm === 0) return 'necesita un ancho mayor que 0 mm';
      if (!entero(x.segmentos, 1, 12)) return 'necesita de 1 a 12 tramos';
      return problemaDeReferencias(x.aristas, 'arista');
    case 'corte':
      return esVec(x.puntoMm, 3) && esDireccion(x.normal, 3) ? null : 'no dice por dónde corta';
    case 'bucle':
      if (!entero(x.cortes, 1, 9)) return 'necesita de 1 a 9 cortes';
      if (!falta(x.dondePct) && !en(x.dondePct, 1, 99)) return 'necesita ir del 1 al 99 % del borde';
      return problemaDeReferencias([x.arista], 'arista');
    case 'girar': {
      const e = x.eje;
      if (!planoCaraBienFormado(x.plano) || !esObjeto(e) || !esVec(e.puntoMm, 2) || !esDireccion(e.direccion, 2)) return 'no dice bien alrededor de qué gira';
      const mal = problemaDeContornoCara(x.perfilMm);
      if (mal) return mal;
      if (!falta(x.grados) && !en(x.grados, 1, 360)) return 'necesita girar de 1° a 360°';
      if (!falta(x.lados) && !entero(x.lados, 3, 128)) return 'necesita de 3 a 128 lados';
      if (falta(x.como)) return antes.length ? 'no dice si suma o quita' : null;
      return (TIPOS_BOOLEANA as readonly unknown[]).includes(x.como) ? null : 'no dice si suma o quita';
    }
    case 'repetir': {
      const mal = problemaDePatron(x.patron);
      if (mal) return mal;
      if (!falta(x.que)) {
        const que = antes.find((p) => p.id === x.que);
        if (!que) return 'repite un paso que no va antes';
        if (que.tipo === 'repetir') return 'repite otra repetición';
      }
      const n = copiasDelPatron(x.patron as PatronRepetir);
      const s = x.saltadas;
      return falta(s) || (Array.isArray(s) && s.length < n && s.every((i) => entero(i, 1, n - 1)) && new Set(s).size === s.length) ? null : 'no dice bien qué copias se salta';
    }
    case 'vaciar':
      return entero(x.espesorMm, 2, COORDENADA_MAX_MM) ? problemaDeReferencias(x.abiertas, 'cara') : 'necesita una pared de 2 mm o más, en mm enteros';
    default:
      return 'es de un tipo que el juego no tiene';
  }
}

/**
 * Por qué el campo `pasos` de una pieza no vale, o null. `malla` es la de la pieza. Un solo paso malo descarta la lista entera, porque ya no produce esa malla; una cota mala no
 * (`pasosConCotasQueValen`). Para datos sin confianza: no lanza. Pura.
 */
export function problemaDePasos(x: unknown, malla: unknown): string | null {
  if (!esObjeto(x) || !Array.isArray(x.lista) || typeof x.huella !== 'string') return 'están mal armados';
  if (!x.lista.length) return 'no hay ninguno guardado';
  if (x.lista.length > MAX_PASOS_POR_PIEZA) return `hay más de ${MAX_PASOS_POR_PIEZA}`;
  if (!mallaBienFormada(malla)) return 'la pieza no trae la forma que dejaron';
  const antes: PasoPieza[] = [];
  for (const [i, p] of (x.lista as unknown[]).entries()) {
    const mal = problemaDePaso(p, antes);
    if (mal) return `el paso ${i + 1} ${mal}`;
    antes.push(p as PasoPieza);
  }
  if (!falta(x.base) && !(mallaBienFormada(x.base) && triangulosDeMalla(x.base) <= TOPE_TRIANGULOS_MALLA)) return 'la forma de partida está mal armada';
  return x.huella === huellaDeMalla(malla) ? null : 'la pieza cambió después';
}

/** Los rasgos de los pasos `dibujo`, en orden, apagados también. Pura. */
export const rasgosDePasos = (lista: readonly PasoPieza[]): Rasgo[] => lista.flatMap((p) => (p.tipo === 'dibujo' ? [p.rasgo] : []));

/**
 * Los pasos (ya buenos) sin las cotas que no valen, con el motivo de cada una. La misma lista si no se quita ninguna. También después de quitar o cambiar un dibujo: se van las que perdieron la
 * parte que nombraban. Pura.
 */
export function pasosConCotasQueValen(lista: readonly PasoPieza[]): { lista: readonly PasoPieza[]; motivos: string[] } {
  const antes = rasgosDePasos(lista);
  const { lista: ahora, motivos } = cotasQueValen(antes);
  if (ahora === antes) return { lista, motivos };
  let i = 0;
  return { lista: lista.map((p) => (p.tipo === 'dibujo' ? { ...p, rasgo: ahora[i++]! } : p)), motivos };
}

/**
 * Los pasos de una pieza: los suyos o, si es de antes de F23, sus `rasgos` leídos como pasos `dibujo`. null si no tiene o si su malla cambió después. No cambia la pieza: al guardar el primer
 * cambio, `ModeloVehiculo.fijarPasos` pone `pasos` y quita `rasgos`. Pura.
 */
export function pasosDePieza(p: { malla?: MallaPieza; rasgos?: { base?: MallaPieza; lista: Rasgo[]; huella: string }; pasos?: PasosPieza }): PasosPieza | null {
  const de = p.pasos ?? p.rasgos;
  if (!de || !p.malla || de.huella !== huellaDeMalla(p.malla)) return null;
  if (p.pasos) return p.pasos;
  const { base, lista, huella } = p.rasgos!;
  return { ...(base ? { base } : {}), lista: lista.map((rasgo) => ({ id: rasgo.id, tipo: 'dibujo', rasgo })), huella };
}
