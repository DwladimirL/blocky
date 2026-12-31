// F22 (relaciones): el núcleo numérico, con un dibujo con cotas en 2D que no sabe nada de piezas.
import { describe, expect, it } from 'vitest';
import { autovectores, pasoAmortiguado, pasoMinimo, rangoYLibres, resolverMinimos, type Fila } from '../../../src/relaciones/nucleo/minimos';

const sumar = (x: readonly number[], c: readonly number[]) => x.map((v, i) => v + c[i]!);
/** La distancia entre dos puntos de `[x0, y0, x1, y1, …]`. */
const cota = (x: readonly number[], i: number, k: number, largo: number): Fila => {
  const [dx, dy] = [x[2 * i]! - x[2 * k]!, x[2 * i + 1]! - x[2 * k + 1]!];
  const d = Math.hypot(dx, dy);
  const j = new Array<number>(x.length).fill(0);
  [j[2 * i], j[2 * i + 1], j[2 * k], j[2 * k + 1]] = [dx / d, dy / d, -dx / d, -dy / d];
  return { r: d - largo, j };
};
const clavar = (x: readonly number[], i: number, v: number): Fila => ({ r: x[i]! - v, j: x.map((_, k) => (k === i ? 1 : 0)) });

describe('mínimos', () => {
  it('un triángulo 3-4-5 con un lado acostado sale exacto y sin nada libre', () => {
    const ec = (x: number[]) => [clavar(x, 0, 0), clavar(x, 1, 0), clavar(x, 3, 0), cota(x, 0, 1, 4), cota(x, 1, 2, 3), cota(x, 0, 2, 5)];
    const r = resolverMinimos([0.1, 0, 3, 0.5, 3.5, 2], 6, ec, sumar, { tolerancia: 1e-10 });
    expect(r.ok).toBe(true);
    [0, 0, 4, 0, 4, 3].forEach((v, i) => expect(r.estado[i]).toBeCloseTo(v, 8));
    expect(rangoYLibres(ec(r.estado), 6).rango).toBe(6);
  });
  it('sin el lado acostado queda libre un giro; una cota repetida no cambia nada', () => {
    const x = [0, 0, 4, 0, 4, 3];
    const ec = [clavar(x, 0, 0), clavar(x, 1, 0), cota(x, 0, 1, 4), cota(x, 1, 2, 3), cota(x, 0, 2, 5)];
    expect(rangoYLibres(ec, 6).libres).toHaveLength(1);
    expect(rangoYLibres([...ec, cota(x, 0, 2, 5)], 6).libres).toHaveLength(1);
  });
  it('cotas imposibles: lo dice y no se va al infinito', () => {
    const r = resolverMinimos([0, 0, 1, 0, 0.5, 1], 6, (x) => [cota(x, 0, 1, 1), cota(x, 1, 2, 1), cota(x, 0, 2, 5)], sumar, { tolerancia: 1e-9 });
    expect(r.ok).toBe(false);
    for (const v of r.estado) expect(Math.abs(v)).toBeLessThan(10);
  });
  it('el paso mínimo reparte entre incógnitas iguales, y el amortiguado se le acerca', () => {
    const filas = [{ r: -2, j: [1, 1, 0] }, { r: -2, j: [1, 1, 0] }];
    pasoMinimo(filas, 3).forEach((v, i) => expect(v).toBeCloseTo([1, 1, 0][i]!, 12));
    pasoAmortiguado(filas, 3, 1e-9).forEach((v, i) => expect(v).toBeCloseTo([1, 1, 0][i]!, 6));
  });
  it('autovectores de una simétrica conocida', () => {
    const { valores, vectores } = autovectores([[2, 1], [1, 2]]);
    expect(valores[0]).toBeCloseTo(3, 12);
    expect(valores[1]).toBeCloseTo(1, 12);
    expect(Math.abs(vectores[0]![0]! * vectores[0]![1]!)).toBeCloseTo(0.5, 12);
  });
});
