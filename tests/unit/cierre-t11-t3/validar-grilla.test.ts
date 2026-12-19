// BL-T11-T3-CIERRE: `validarMalla` busca los cruces con una grilla espacial. Da lo mismo que la búsqueda de antes (aristas × caras con descarte por caja,
// copiada aquí como referencia) y 3 072 triángulos se validan en decenas de ms (antes ~1 s).
import { describe, expect, it } from 'vitest';
import type { MallaPieza, VerticeMm } from '../../../src/contratos/malla';
import { aristasDeMalla, triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import { conHundido, mallasDeMedida, subdividirTriangulos } from '../../medidas/pa21/mallas';

type V = [number, number, number];
const punto = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function newell(ps: V[]): V {
  const n: V = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
function dentro(q: V, ps: V[], n: V): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  let d = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i]!;
    const b = ps[j]!;
    if (a[w]! > q[w]! !== b[w]! > q[w]! && q[u]! < ((b[u]! - a[u]!) * (q[w]! - a[w]!)) / (b[w]! - a[w]!) + a[u]!) d = !d;
  }
  return d;
}

/** La búsqueda de cruces de antes del cierre (develop e81fe69): todas las aristas contra todas las caras. */
function hayCruceFuerzaBruta(m: MallaPieza): boolean {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as V]));
  const caras = m.caras.map((c) => {
    const ps = c.v.map((i) => pos.get(i)!);
    const nw = newell(ps);
    const l = Math.hypot(...nw);
    const n: V = [nw[0] / l, nw[1] / l, nw[2] / l];
    const centro = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / ps.length) as V;
    return { vs: new Set(c.v), ps, n, d: punto(n, centro) };
  });
  for (const ar of aristasDeMalla(m)) {
    const p0 = pos.get(ar.a)!;
    const p1 = pos.get(ar.b)!;
    for (const c of caras) {
      if (c.vs.has(ar.a) || c.vs.has(ar.b)) continue;
      const d0 = punto(c.n, p0) - c.d;
      const d1 = punto(c.n, p1) - c.d;
      if (!(d0 * d1 < 0)) continue;
      const t = d0 / (d0 - d1);
      if (dentro([p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]), p0[2] + t * (p1[2] - p0[2])], c.ps, c.n)) return true;
    }
  }
  return false;
}

/** Generador fijo (mulberry32): las mismas mallas en cada corrida. */
function azar(semilla: number) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BLOQUE = mallasDeMedida()['Bloque']!;

describe('validarMalla con grilla espacial', () => {
  it('encuentra un vértice empujado a través de la cara opuesta en una malla de 3 072 triángulos', () => {
    const m = subdividirTriangulos(BLOQUE, 4);
    expect(triangulosDeMalla(m)).toBe(3072);
    expect(validarMalla(m).ok).toBe(true);
    const arriba = m.vertices.find((v) => v.p[1] === 250 && Math.abs(v.p[0]) < 40 && Math.abs(v.p[2]) < 40)!;
    const pasada: MallaPieza = { ...m, vertices: m.vertices.map((v) => (v.id === arriba.id ? { ...v, p: [v.p[0], -400, v.p[2]] as VerticeMm } : v)) };
    expect(validarMalla(pasada)).toMatchObject({ ok: false, problema: 'cruzada' });
  });

  it('da lo mismo que la búsqueda de antes en 300 mallas con un vértice movido al azar', () => {
    const r = azar(20261218);
    const bases = [subdividirTriangulos(BLOQUE, 2), conHundido(subdividirTriangulos(BLOQUE, 2)), mallasDeMedida()['Hueco cilíndrico']!];
    let cruzadas = 0;
    let comparadas = 0;
    for (let i = 0; i < 300; i++) {
      const b = bases[i % bases.length]!;
      const v = b.vertices[Math.floor(r() * b.vertices.length)]!;
      const p: VerticeMm = [0, 1, 2].map((k) => Math.round(v.p[k]! + (r() - 0.5) * 900)) as VerticeMm;
      const m: MallaPieza = { ...b, vertices: b.vertices.map((x) => (x.id === v.id ? { ...x, p } : x)) };
      const res = validarMalla(m);
      if (!res.ok && res.problema !== 'cruzada') continue;
      comparadas++;
      const antes = hayCruceFuerzaBruta(m);
      expect(!res.ok && res.problema === 'cruzada', `malla ${i}`).toBe(antes);
      if (antes) cruzadas++;
    }
    // Que la comparación cubra los dos casos.
    expect(comparadas).toBeGreaterThan(50);
    expect(cruzadas).toBeGreaterThan(5);
    expect(comparadas - cruzadas).toBeGreaterThan(5);
  });

  it('3 072 triángulos: muy por debajo del segundo de antes (tope del CI generoso: 400 ms)', () => {
    const m = subdividirTriangulos(BLOQUE, 4);
    validarMalla(m);
    const ts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      expect(validarMalla(m).ok).toBe(true);
      ts.push(performance.now() - t0);
    }
    expect(Math.min(...ts)).toBeLessThan(400);
  });
});
