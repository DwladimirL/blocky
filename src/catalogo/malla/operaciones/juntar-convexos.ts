// Nodo `operaciones-malla`: juntar partes convexas hasta que quepan en el tope de choque (*convex decomposition by greedy merging*). Una pieza vaciada o girada es
// hueca, y el reparto general (VHACD) suele dar más partes que `TOPE_CONVEXOS_MALLA`: la física usaría el casco entero, como si fuera maciza. Quien la hace sabe
// de qué partes está hecha (una por pared, una por gajo); aquí se juntan de a dos, siempre las que menos hueco tapan. Puro.
import { Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import type { Vec3 } from '../../../contratos/comunes';
import type { VerticeMm } from '../../../contratos/malla';
import { redondearMm } from '../../../contratos/malla';

/** Con más partes que esto no se intenta: juntar de a dos tardaría demasiado. */
const MAX_PARTES = 512;
/** Lo más que las partes juntas pueden tapar del hueco (lo que hay entre el sólido y su casco). Más, y el choque ya no se parece a la forma. */
export const HUECO_TAPADO_MAX = 0.25;

/** Juntas tapan menos que esta parte de lo que miden: es el redondeo al mm, no un hueco. */
const SIN_TAPAR = 0.002;

interface Parte {
  ps: VerticeMm[];
  /** Los triángulos del casco. */
  caras: Vec3[][];
  volumen: number;
  min: Vec3;
  max: Vec3;
}

/** El casco de unos puntos: sus vértices y su volumen (mm³), o null si no encierra nada. */
export function cascoDe(puntos: readonly VerticeMm[]): Parte | null {
  const unicos = [...new Map(puntos.map((p) => [p.join(), p])).values()];
  if (unicos.length < 4) return null;
  const o = unicos[0]!;
  const h = new ConvexHull();
  try {
    h.setFromPoints(unicos.map((p) => new Vector3(p[0] - o[0], p[1] - o[1], p[2] - o[2])));
  } catch {
    // Three se cae con puntos que están todos en un plano (o en una recta): no encierran nada.
    return null;
  }
  const vs = new Map<string, VerticeMm>();
  const caras: Vec3[][] = [];
  let v6 = 0;
  for (const f of h.faces) {
    const lazo: Vector3[] = [];
    let e = f.edge;
    do {
      const q = e.head().point;
      lazo.push(q);
      const p = redondearMm([q.x + o[0], q.y + o[1], q.z + o[2]]);
      vs.set(p.join(), p);
      e = e.next;
    } while (e !== f.edge);
    caras.push(lazo.map((q) => [q.x + o[0], q.y + o[1], q.z + o[2]]));
    for (let i = 1; i + 1 < lazo.length; i++) v6 += lazo[0]!.dot(new Vector3().crossVectors(lazo[i]!, lazo[i + 1]!));
  }
  const ps = [...vs.values()];
  if (!(v6 / 6 > 1) || ps.length < 4) return null;
  const lado = (g: (...x: number[]) => number) => [0, 1, 2].map((k) => g(...ps.map((p) => p[k]!))) as Vec3;
  return { ps, caras, volumen: v6 / 6, min: lado(Math.min), max: lado(Math.max) };
}

/**
 * Las `partes` (cada una, los puntos de un trozo convexo en mm) juntas en `tope` convexos o menos. null si no se puede sin tapar demasiado hueco: entonces sirve el
 * reparto general. Las partes pueden encimarse, pero no salirse del sólido. `volumenMm3`: el del sólido entero, para saber cuánto hueco hay.
 * `tapaMaxMm3`: lo que se deja tapar, si no es la parte de siempre del hueco. `gratis`: aunque ya quepan, se juntan las que no tapan nada. Pura.
 */
export function juntarConvexos(partes: readonly (readonly VerticeMm[])[], tope: number, volumenMm3: number, o: { tapaMaxMm3?: number; gratis?: boolean } = {}): VerticeMm[][] | null {
  if (partes.length > MAX_PARTES || tope < 1) return null;
  const todo = cascoDe(partes.flat());
  if (!todo) return null;
  const vivas = new Map<number, Parte>();
  for (const p of partes) {
    const c = cascoDe(p);
    if (c) vivas.set(vivas.size, c);
  }
  if (vivas.size === 0) return null;
  let siguiente = vivas.size;
  let tapado = 0;
  const pares = new Map<string, { a: number; b: number; junta: Parte; tapa: number }>();
  const mirar = (a: number, b: number) => {
    const [p, q] = [vivas.get(a)!, vivas.get(b)!];
    if ([0, 1, 2].some((k) => p.min[k]! > q.max[k]! + 1 || q.min[k]! > p.max[k]! + 1)) return;
    const junta = cascoDe([...p.ps, ...q.ps]);
    if (junta) pares.set(`${a}-${b}`, { a, b, junta, tapa: junta.volumen - p.volumen - q.volumen });
  };
  const ids = [...vivas.keys()];
  // Lo que ya cabe no se junta: no hace falta mirar qué pares taparían menos.
  if (vivas.size > tope || o.gratis) ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => mirar(a, b)));
  while (vivas.size > tope || (o.gratis && vivas.size > 1)) {
    let mejor: { a: number; b: number; junta: Parte; tapa: number } | null = null;
    for (const x of pares.values()) if (!mejor || x.tapa < mejor.tapa) mejor = x;
    if (vivas.size <= tope && (!mejor || mejor.tapa > SIN_TAPAR * mejor.junta.volumen)) break;
    if (!mejor) return null;
    const { a, b, junta } = mejor;
    tapado += Math.max(0, mejor.tapa);
    vivas.delete(a);
    vivas.delete(b);
    for (const [k, x] of pares) if (x.a === a || x.b === a || x.a === b || x.b === b) pares.delete(k);
    const n = siguiente++;
    const otras = [...vivas.keys()];
    vivas.set(n, junta);
    for (const o of otras) mirar(o, n);
  }
  if (tapado > (o.tapaMaxMm3 ?? HUECO_TAPADO_MAX * (todo.volumen - volumenMm3))) return null;
  return [...vivas.values()].map((p) => p.ps);
}
