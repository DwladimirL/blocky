// Ayudas de las pruebas de BL-T11-OPS-B: mallas de prueba (Bloque, Bloque con hueco, hueco cilíndrico, caja en rejilla de 1 536 triángulos) y comprobaciones.
import { aMalla } from '../../../src/catalogo/malla';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { IdArista, MallaPieza, ResultadoOperacion, VerticeMm } from '../../../src/contratos/malla';
import { idArista, mallaBienFormada, triangulosDeMalla, validarMalla, VERSION_MALLA } from '../../../src/contratos/malla';
import { BLOQUE, ESCULPIDOS, pieza } from '../malla-f11/comun';

export { BLOQUE, pieza };
export const B = BLOQUE_MALLA_EJEMPLO;

/** El Bloque con el hueco cilíndrico pasante de BL-T11-MALLA (radio 80 mm, eje Z): el caso del hallazgo de `cruzada` al subdividir. */
export function mallaHuecoCilindro(): MallaPieza {
  const r = aMalla(pieza({ esculpido: ESCULPIDOS.huecoCilindro!() }), BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
}

/** Todas las aristas de una malla. */
export function aristas(m: MallaPieza): IdArista[] {
  return [...new Set(m.caras.flatMap((c) => c.v.map((v, i) => idArista(v, c.v[(i + 1) % c.v.length]!))))];
}

/** La posición de un vértice. */
export const pos = (m: MallaPieza, id: number): VerticeMm => m.vertices.find((v) => v.id === id)!.p;

/** La arista entre los vértices que cumplen `a` y `b`. */
export function aristaDonde(m: MallaPieza, f: (p: VerticeMm, q: VerticeMm) => boolean): IdArista {
  const id = aristas(m).find((a) => {
    const [x, y] = a.split('-').map(Number) as [number, number];
    return f(pos(m, x), pos(m, y)) || f(pos(m, y), pos(m, x));
  });
  if (!id) throw new Error('sin arista');
  return id;
}

/** La malla de un resultado que tiene que ser válido (valida entera, sin tope). */
export function valida(r: ResultadoOperacion): MallaPieza {
  if (!r.ok) throw new Error(`no se aplicó: ${r.motivo}`);
  if (!mallaBienFormada(r.malla)) throw new Error('mal formada');
  const v = validarMalla(r.malla);
  if (!v.ok) throw new Error(`malla inválida: ${v.problema} (${v.motivo})`);
  return r.malla;
}

export const volumen = (m: MallaPieza) => {
  const v = validarMalla(m);
  if (!v.ok) throw new Error(v.motivo);
  return v.volumenMm3;
};

/**
 * Una caja de `ancho` × `alto` × `fondo` mm con cada cara en cuadrados de `pasoMm`: con 600 × 600 × 500 y 50 mm, 768 cuadriláteros = 1 536 triángulos (el
 * tope de `PA-21`). Ids: vértices primero, caras después.
 */
export function cajaEnRejilla(ancho = 600, alto = 600, fondo = 500, pasoMm = 50): MallaPieza {
  const base = mallaCaja(ancho, alto, fondo);
  const p0 = new Map(base.vertices.map((v) => [v.id, v.p]));
  const ids = new Map<string, number>();
  const vertices: { id: number; p: VerticeMm }[] = [];
  const idDe = (p: VerticeMm) => {
    const k = p.join(',');
    let id = ids.get(k);
    if (id === undefined) {
      id = vertices.length;
      ids.set(k, id);
      vertices.push({ id, p });
    }
    return id;
  };
  const quads: number[][] = [];
  for (const c of base.caras) {
    const [A, Bv, , D] = c.v.map((i) => p0.get(i)!) as [VerticeMm, VerticeMm, VerticeMm, VerticeMm];
    const ab = [0, 1, 2].map((k) => Bv[k]! - A[k]!);
    const ad = [0, 1, 2].map((k) => D[k]! - A[k]!);
    const n = Math.round(Math.hypot(...ab) / pasoMm);
    const m = Math.round(Math.hypot(...ad) / pasoMm);
    const P = (i: number, j: number) => idDe([0, 1, 2].map((k) => A[k]! + (ab[k]! * i) / n + (ad[k]! * j) / m) as VerticeMm);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quads.push([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
  }
  const caras = quads.map((v, k) => ({ id: vertices.length + k, v }));
  const malla: MallaPieza = { version: VERSION_MALLA, vertices, caras, siguienteId: vertices.length + caras.length };
  if (triangulosDeMalla(malla) <= 0) throw new Error('vacía');
  return malla;
}

/** Milisegundos de `f`, la mediana de `n` corridas. */
export function medirMs(f: () => unknown, n = 3): number {
  const ts: number[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    f();
    ts.push(performance.now() - t0);
  }
  return ts.sort((a, b) => a - b)[Math.floor(n / 2)]!;
}
