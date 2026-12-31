// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): qué le falta y qué le sobra a un dibujo: cuántas medidas siguen libres, qué partes todavía se pueden
// jalar y qué cota repite lo que ya dicen otras (*degrees of freedom*, *redundant constraints*). El giro no cuenta: una forma derecha se da por derecha. Puro.
import { CORTE_RANGO, rangoYLibres, type Fila } from '../../../relaciones/nucleo/minimos';
import { faltas, filasDe, formasDeCota, ladosDe, orienta } from './ecuaciones';
import type { Problema } from './grupos';
import type { Sistema } from './sistema';

const incognitas = (s: Sistema, conGiro: boolean) => s.clases.flatMap((c, k) => (conGiro || c !== 'giro' ? [k] : []));

function filasPorCota(p: Problema, x: number[], libres: readonly number[]): Fila[][] {
  const lados = ladosDe(p.s, p.cotas, x);
  return p.cotas.map((c, i) => filasDe(p.s, x, libres, formasDeCota(c), (y) => faltas(p.s, c, lados[i]!, y)));
}

const por = (a: readonly number[], b: readonly number[]) => a.reduce((s, y, i) => s + y * b[i]!, 0);

/**
 * Las cotas que entre todas ya dicen lo que dice la cota `k`, o null si agrega algo (Gram–Schmidt, guardando de qué filas sale cada una). Con `antes`, solo mira
 * las que van antes que ella. Vacía si lo que pide se cumple siempre.
 */
export function repiteA(p: Problema, estado: readonly number[], k: number, antes = false): string[] | null {
  const libres = incognitas(p.s, orienta(p.cotas[k]!));
  const filas = filasPorCota(p, [...estado], libres);
  const otras = filas.flatMap((f, i) => (i === k || (antes && i > k) ? [] : f.map((q) => ({ j: q.j, cota: i }))));
  const base: { v: number[]; de: number[] }[] = [];
  /** Lo que queda de una fila al quitarle lo que ya está, y de cuáles sale lo quitado. */
  const quitar = (j: readonly number[]) => {
    let v = [...j];
    const de = new Array<number>(otras.length).fill(0);
    for (let vuelta = 0; vuelta < 2; vuelta++)
      for (const b of base) {
        const c = por(v, b.v);
        if (c === 0) continue;
        v = v.map((y, i) => y - c * b.v[i]!);
        b.de.forEach((y, i) => (de[i]! += c * y));
      }
    return { v, de, largo: Math.sqrt(por(v, v)) };
  };
  otras.forEach((f, i) => {
    const entero = Math.sqrt(por(f.j, f.j));
    const { v, de, largo } = quitar(f.j);
    if (largo <= Math.max(1e-9, entero * CORTE_RANGO)) return;
    base.push({ v: v.map((y) => y / largo), de: de.map((y, m) => ((m === i ? 1 : 0) - y) / largo) });
  });
  const pesos = new Map<number, number>();
  for (const f of filas[k]!) {
    const entero = Math.sqrt(por(f.j, f.j));
    const { de, largo } = quitar(f.j);
    if (largo > Math.max(1e-6, entero * CORTE_RANGO)) return null;
    de.forEach((y, i) => pesos.set(otras[i]!.cota, Math.max(pesos.get(otras[i]!.cota) ?? 0, Math.abs(y))));
  }
  return [...pesos]
    .filter(([, y]) => y > 1e-3)
    .sort((a, b) => b[1] - a[1])
    .map(([i]) => p.cotas[i]!.id);
}

/** Las direcciones en que un grupo se mueve sin romper nada. */
export function movimientos(p: Problema): { libres: number[]; dirs: number[][] } {
  const x = [...p.s.inicio];
  const libres = incognitas(p.s, false);
  return { libres, dirs: rangoYLibres(filasPorCota(p, x, libres).flat(), libres.length).libres };
}

/** Correr todos los puntos de un contorno es lo mismo que correr el contorno: no son dos medidas más. */
const repetidasDe = (s: Sistema) => 2 * s.formas.filter((f) => f.trazo && f.puntos.size === f.trazo.length).length;

/** Cuántas medidas quedan libres en un grupo. En lo dibujado a mano solo cuentan su sitio y los puntos que nombra una cota. */
export const libertadDe = (p: Problema): number => movimientos(p).dirs.length - repetidasDe(p.s);
