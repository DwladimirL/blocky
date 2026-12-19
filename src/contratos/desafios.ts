// Contrato del nodo `desafios` (MAPA.md; BL-MJ-8): retos medibles que se intentan con la creación propia.
// Decisión de visión (PROPUESTAS-20, respuesta 1 = b): cada reto dice «Logrado» o «Falta» con la cifra que lo mide. Sin estrellas ni puntajes.
// Solo tipos y validadores puros. Los retos y sus medidores viven en `src/desafios/`; la pantalla, en `src/ui/desafios.ts`.
import type { Cifra } from './stats';

/** Cómo se compara lo alcanzado con la meta. `al-menos`: alcanzada ≥ meta. `menos-de`: alcanzada < meta. `a-lo-sumo`: alcanzada ≤ meta. */
export type Comparacion = 'al-menos' | 'menos-de' | 'a-lo-sumo';

/** La condición medible de un reto: qué se mide, contra qué meta y en qué unidad. */
export interface CondicionDesafio {
  /** Lo que se mide, en minúscula: «altura subida», «distancia de frenado». */
  magnitud: string;
  comparacion: Comparacion;
  meta: number;
  unidad: string;
  decimales: number;
  /** Una línea: qué sube o baja la cifra medida (regla de `Cifra`). */
  queLaMueve: string;
}

export interface Desafio {
  id: string;
  nombre: string;
  /** Qué pide, en una frase para quien juega. */
  pide: string;
  /** Id del escenario de `src/mundo/escenarios.ts` donde se intenta (`escenarioPorId`). */
  terreno: string;
  condicion: CondicionDesafio;
  /** Una condición previa sobre la creación (la masa mínima de «Llevar 500 kg»). Si no se cumple, el intento es «Falta» con esa cifra. */
  requisito?: CondicionDesafio;
  /** Una línea de ayuda: qué probar si falta. */
  pista: string;
}

export type EstadoResultado = 'logrado' | 'falta';
/** El estado de un reto en la lista. */
export type EstadoDesafio = EstadoResultado | 'sin-intentar';

/**
 * El resultado de un intento. `alcanzada` y `meta` llevan la misma unidad: la cifra que decide (la del requisito si no se cumplió).
 * `alcanzada.valor` es null si la prueba no llegó a medirla (se corta antes): sale «—» con su motivo, nunca 0.
 */
export interface ResultadoIntento {
  desafio: string;
  estado: EstadoResultado;
  alcanzada: Cifra;
  meta: Cifra;
  /** Una frase: por qué es «Logrado» o qué faltó. */
  motivo: string;
  /** Segundos de prueba que duró el intento. */
  duracionS: number;
}

/** Lo que se guarda de cada reto entre visitas (`localStorage`). */
export interface ProgresoDesafio {
  desafio: string;
  estado: EstadoDesafio;
  /** La mejor cifra de la magnitud del reto (la más cerca de la meta), o null si nunca se midió. */
  mejor: number | null;
  /** Unidad de `mejor`. */
  unidad: string;
  intentos: number;
}

export interface ProgresoDesafios {
  version: 1;
  retos: ProgresoDesafio[];
}

/** ¿Cumple `valor` la condición? */
export function cumple(c: Pick<CondicionDesafio, 'comparacion' | 'meta'>, valor: number | null): boolean {
  if (valor === null || !Number.isFinite(valor)) return false;
  if (c.comparacion === 'al-menos') return valor >= c.meta;
  if (c.comparacion === 'menos-de') return valor < c.meta;
  return valor <= c.meta;
}

/** ¿Es `a` mejor que `b` según la comparación? (subir si es «al menos»; bajar si es «menos de» o «a lo sumo»). */
export function esMejor(comparacion: Comparacion, a: number, b: number | null): boolean {
  if (b === null) return true;
  return comparacion === 'al-menos' ? a > b : a < b;
}

const textoNoVacio = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const COMPARACIONES: readonly Comparacion[] = ['al-menos', 'menos-de', 'a-lo-sumo'];

function erroresDeCondicion(c: CondicionDesafio | undefined, donde: string): string[] {
  if (!c || typeof c !== 'object') return [`${donde}: falta`];
  const e: string[] = [];
  if (!textoNoVacio(c.magnitud)) e.push(`${donde}: sin magnitud`);
  if (!COMPARACIONES.includes(c.comparacion)) e.push(`${donde}: comparación «${String(c.comparacion)}» desconocida`);
  if (!(Number.isFinite(c.meta) && c.meta > 0)) e.push(`${donde}: la meta debe ser un número mayor que 0`);
  if (!textoNoVacio(c.unidad)) e.push(`${donde}: sin unidad (toda cifra lleva unidad)`);
  if (!(Number.isInteger(c.decimales) && c.decimales >= 0 && c.decimales <= 3)) e.push(`${donde}: decimales de 0 a 3`);
  if (!textoNoVacio(c.queLaMueve)) e.push(`${donde}: sin «qué la mueve»`);
  return e;
}

/** Errores de un reto (vacío si está bien). */
export function erroresDeDesafio(d: Desafio): string[] {
  const e: string[] = [];
  if (!textoNoVacio(d.id) || !/^[a-z0-9-]+$/.test(d.id)) e.push('id: minúsculas, números y guiones');
  if (!textoNoVacio(d.nombre)) e.push(`${d.id}: sin nombre`);
  if (!textoNoVacio(d.pide)) e.push(`${d.id}: sin «qué pide»`);
  if (!textoNoVacio(d.terreno)) e.push(`${d.id}: sin terreno`);
  if (!textoNoVacio(d.pista)) e.push(`${d.id}: sin pista`);
  e.push(...erroresDeCondicion(d.condicion, `${d.id}.condicion`));
  if (d.requisito !== undefined) e.push(...erroresDeCondicion(d.requisito, `${d.id}.requisito`));
  return e;
}

/** Errores de una lista de retos: cada uno bien armado y sin ids repetidos. */
export function erroresDeDesafios(lista: readonly Desafio[]): string[] {
  const e = lista.flatMap(erroresDeDesafio);
  const vistos = new Set<string>();
  for (const d of lista) {
    if (vistos.has(d.id)) e.push(`id repetido: ${d.id}`);
    vistos.add(d.id);
  }
  return e;
}

function erroresDeCifra(c: Cifra | undefined, donde: string): string[] {
  if (!c || typeof c !== 'object') return [`${donde}: falta`];
  const e: string[] = [];
  if (!textoNoVacio(c.nombre)) e.push(`${donde}: sin nombre`);
  if (!textoNoVacio(c.unidad)) e.push(`${donde}: sin unidad`);
  if (!textoNoVacio(c.queLaMueve)) e.push(`${donde}: sin «qué la mueve»`);
  if (c.valor === null && !textoNoVacio(c.motivo)) e.push(`${donde}: sin valor y sin motivo (sale «—» con su motivo, nunca 0)`);
  if (c.valor !== null && !Number.isFinite(c.valor)) e.push(`${donde}: valor no finito`);
  return e;
}

/**
 * Errores de un resultado (vacío si está bien). Lo coherente: misma unidad en lo alcanzado y en la meta, meta con número, motivo escrito,
 * y «Logrado» solo con una cifra alcanzada que no sea «—».
 */
export function erroresDeResultado(r: ResultadoIntento): string[] {
  const e: string[] = [];
  if (!textoNoVacio(r.desafio)) e.push('sin desafío');
  if (r.estado !== 'logrado' && r.estado !== 'falta') e.push(`estado «${String(r.estado)}» desconocido`);
  e.push(...erroresDeCifra(r.alcanzada, 'alcanzada'), ...erroresDeCifra(r.meta, 'meta'));
  if (r.meta && r.meta.valor === null) e.push('meta: la meta siempre tiene número');
  if (r.alcanzada && r.meta && r.alcanzada.unidad !== r.meta.unidad) e.push(`unidades distintas: ${r.alcanzada.unidad} y ${r.meta.unidad}`);
  if (r.estado === 'logrado' && r.alcanzada?.valor === null) e.push('«Logrado» sin cifra alcanzada');
  if (!textoNoVacio(r.motivo)) e.push('sin motivo');
  if (!(Number.isFinite(r.duracionS) && r.duracionS >= 0)) e.push('duración no válida');
  return e;
}

/** Errores del progreso guardado (vacío si se puede usar). */
export function erroresDeProgreso(x: unknown): string[] {
  if (!x || typeof x !== 'object') return ['no es un objeto'];
  const p = x as Partial<ProgresoDesafios>;
  if (p.version !== 1) return [`versión ${String(p.version)} desconocida`];
  if (!Array.isArray(p.retos)) return ['sin lista de retos'];
  const e: string[] = [];
  p.retos.forEach((r, i) => {
    if (!r || typeof r !== 'object') return void e.push(`reto ${i}: no es un objeto`);
    if (!textoNoVacio(r.desafio)) e.push(`reto ${i}: sin desafío`);
    if (!['logrado', 'falta', 'sin-intentar'].includes(r.estado)) e.push(`reto ${i}: estado desconocido`);
    if (r.mejor !== null && !Number.isFinite(r.mejor)) e.push(`reto ${i}: mejor cifra no válida`);
    if (typeof r.unidad !== 'string') e.push(`reto ${i}: sin unidad`);
    if (!(Number.isInteger(r.intentos) && r.intentos >= 0)) e.push(`reto ${i}: intentos no válidos`);
  });
  return e;
}
