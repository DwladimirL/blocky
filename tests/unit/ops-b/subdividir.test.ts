// F11 · BL-T11-OPS-B: subdividir todo, por caras y «Afinar» (arista máxima, D-100); el hallazgo de BL-T11-MALLA (hueco cilíndrico daba `cruzada`) y el tope.
import { describe, expect, it } from 'vitest';
import { MOTIVOS_POLIGONAL, redondearEnPlanos, subdividir } from '../../../src/catalogo/malla/operaciones/poligonal';
import { BLOQUE_CON_HUECO_EJEMPLO, CARA_ARRIBA_CAJA } from '../../../src/contratos/ejemplos/malla';
import { aristasDeMalla, triangulosDeMalla } from '../../../src/contratos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { B, mallaHuecoCilindro, valida, volumen } from './comun';

const largoMax = (m: MallaPieza) => {
  const p = new Map(m.vertices.map((v) => [v.id, v.p]));
  return Math.max(...aristasDeMalla(m).map((a) => Math.hypot(...p.get(a.a)!.map((x, k) => x - p.get(a.b)![k]!))));
};

describe('subdividir', () => {
  it('todo el Bloque una vez: 24 cuadriláteros, 26 vértices, mismo volumen; la cara de arriba conserva su id en su primer trozo', () => {
    const r = subdividir(B);
    const m = valida(r);
    expect(m.caras).toHaveLength(24);
    expect(m.vertices).toHaveLength(26);
    expect(volumen(m)).toBe(125_000_000);
    expect(m.caras.some((c) => c.id === CARA_ARRIBA_CAJA)).toBe(true);
    expect(r.ok && r.nuevas?.caras).toHaveLength(18);
  });
  it('solo la cara de arriba: 4 trozos y las 4 vecinas ganan el punto medio en su borde (la malla sigue cerrada)', () => {
    const m = valida(subdividir(B, { caras: [CARA_ARRIBA_CAJA] }));
    expect(m.caras).toHaveLength(9);
    expect(m.caras.filter((c) => c.v.length === 5)).toHaveLength(4);
  });
  it('2 y 3 veces: 96 y 384 caras', () => {
    expect(valida(subdividir(B, { veces: 2 })).caras).toHaveLength(96);
    expect(valida(subdividir(B, { veces: 3 })).caras).toHaveLength(384);
  });
  it('hallazgo de BL-T11-MALLA: el hueco cilíndrico (triángulos largos y finos) subdivide sin `cruzada` y con el mismo volumen', () => {
    const c = mallaHuecoCilindro();
    const m = valida(subdividir(c));
    expect(volumen(m)).toBe(volumen(c));
    // Con el redondeo de siempre (al mm más cercano) un punto medio puede salirse de sus caras; aquí se elige el entero dentro de sus planos.
    expect(m.vertices.every((v) => v.p.every(Number.isInteger))).toBe(true);
    const m2 = valida(subdividir(c, { veces: 2 }, { topeTriangulos: 10_000 }));
    expect(volumen(m2)).toBe(volumen(c));
  });
  it('Afinar (aristaMaxMm, D-100): ninguna arista pasa del largo pedido, en el Bloque y en el hueco cilíndrico hasta el tope', () => {
    const m = valida(subdividir(B, { aristaMaxMm: 200 }));
    expect(largoMax(m)).toBeLessThanOrEqual(200);
    const c = valida(subdividir(mallaHuecoCilindro(), { aristaMaxMm: 400 }));
    expect(largoMax(c)).toBeLessThanOrEqual(400);
    expect(triangulosDeMalla(c)).toBeLessThanOrEqual(1536);
    for (const caso of [BLOQUE_CON_HUECO_EJEMPLO]) valida(subdividir(caso, { aristaMaxMm: 100 }));
  });
  it('pasado el tope de triángulos (PA-21, 1 536) no se aplica: no-cabe con la cifra', () => {
    const r = subdividir(mallaHuecoCilindro(), { veces: 2 });
    expect(r).toMatchObject({ ok: false, codigo: 'no-cabe', problema: 'tope' });
    expect(!r.ok && r.motivo).toMatch(/^No cabe: \d+ triángulos, el tope es 3072$/);
  });
  it('por caras: una cara que no existe, lista vacía, veces o largo fuera de rango', () => {
    expect(subdividir(B, { caras: [999] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraNoExiste });
    expect(subdividir(B, { caras: [] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.sinCaras });
    expect(subdividir(B, { veces: 4 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.veces });
    expect(subdividir(B, { aristaMaxMm: 1 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.aristaMax });
  });
});

describe('redondear dentro de los planos', () => {
  it('elige el entero más cerca del plano de la cara, no el más cercano a secas', () => {
    // Plano x + y = 1 (normal (1,1,0)/√2): el punto (0,4; 0,4; 0) redondea a (0,0,0) a secas, que queda a 0,71 mm del plano; dentro del plano, (1,0,0).
    const n: [number, number, number] = [Math.SQRT1_2, Math.SQRT1_2, 0];
    const r = redondearEnPlanos([0.4, 0.4, 0], [{ n, d: Math.SQRT1_2 }]);
    expect(r[0] + r[1]).toBe(1);
    expect(redondearEnPlanos([0.4, -0.4, 2.6], [])).toEqual([0, 0, 3]);
  });
});

