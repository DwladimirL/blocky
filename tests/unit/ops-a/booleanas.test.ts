// F11 · BL-T11-OPS-A, criterio 13: unir, restar e intersecar dos mallas (operarBooleana), con masa y volumen antes y después, ids estables (D-101) y los
// motivos del contrato cuando el resultado no sirve.
import { describe, expect, it } from 'vitest';
import { conservarIds, mallaAPoligonos, operarBooleana, prismaPoligonos, sinAstillas } from '../../../src/catalogo/malla/operaciones/booleanas';
import { solidoCilindro, volumenPoligonos } from '../../../src/catalogo/parametricas/csg';
import { booleanaConSolido } from '../../../src/catalogo/malla/operaciones/booleanas';
import { BLOQUE_MALLA_EJEMPLO, mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { MOTIVO_PARTE_EN_DOS, masaMallaKg, resultadoOperacionBienFormado } from '../../../src/contratos/malla';
import { mallaRelieve, volumenValido } from './comun';

const mover = (m: MallaPieza, d: [number, number, number]): MallaPieza => ({
  ...m,
  vertices: m.vertices.map((v) => ({ id: v.id, p: [v.p[0] + d[0], v.p[1] + d[1], v.p[2] + d[2]] })),
});
const BLOQUE = BLOQUE_MALLA_EJEMPLO;
const MADERA = 600; // kg/m³, solo para la cifra de masa de la prueba
const ok = (r: ReturnType<typeof operarBooleana>) => {
  if (!r.ok) throw new Error(r.motivo);
  return r;
};

describe('booleanas sobre la malla (criterio 13)', () => {
  it('restar un poste que atraviesa: 125 → 120 dm³, masa baja, malla válida', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'restar', otra: mallaCaja(100, 600, 100) }));
    expect(volumenValido(BLOQUE)).toBe(125_000_000);
    expect(volumenValido(r.malla)).toBe(120_000_000);
    expect(masaMallaKg(r.malla, MADERA)).toBeLessThan(masaMallaKg(BLOQUE, MADERA));
    expect(masaMallaKg(r.malla, MADERA)).toBeCloseTo(72, 6);
    expect(resultadoOperacionBienFormado(r)).toBe(true);
  });

  it('restar un hueco ciego (caja que entra 50 mm por el frente): 124,5 dm³', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'restar', otra: mover(mallaCaja(100, 100, 100), [0, 0, 250]) }));
    expect(volumenValido(r.malla)).toBe(124_500_000);
  });

  it('unir una caja que asoma 30 mm arriba: 125 + 0,3 = 125,3 dm³; sube la masa', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'unir', otra: mover(mallaCaja(100, 100, 100), [0, 230, 0]) }));
    expect(volumenValido(r.malla)).toBe(125_300_000);
    expect(masaMallaKg(r.malla, MADERA)).toBeGreaterThan(masaMallaKg(BLOQUE, MADERA));
  });

  it('intersecar con el poste: queda solo lo común (100 × 500 × 100 = 5 dm³)', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'intersecar', otra: mallaCaja(100, 600, 100) }));
    expect(volumenValido(r.malla)).toBe(5_000_000);
  });

  it('«la resta parte la pieza en dos»: no se aplica, con su código', () => {
    const r = operarBooleana(BLOQUE, { tipo: 'restar', otra: mallaCaja(600, 600, 100) });
    expect(r).toMatchObject({ ok: false, motivo: MOTIVO_PARTE_EN_DOS, codigo: 'parte-en-dos' });
  });

  it('unir sin tocarse (se-cruza), intersección vacía (no-cabe), resta que se come todo: motivo legible', () => {
    const lejos = mover(mallaCaja(100, 100, 100), [0, 1000, 0]);
    expect(operarBooleana(BLOQUE, { tipo: 'unir', otra: lejos })).toMatchObject({ ok: false, codigo: 'se-cruza' });
    expect(operarBooleana(BLOQUE, { tipo: 'intersecar', otra: lejos })).toMatchObject({ ok: false, codigo: 'no-cabe' });
    const r = operarBooleana(BLOQUE, { tipo: 'restar', otra: mallaCaja(800, 800, 800) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo.length).toBeGreaterThan(5);
  });

  it('la malla de entrada no cambia', () => {
    const copia = structuredClone(BLOQUE);
    operarBooleana(BLOQUE, { tipo: 'restar', otra: mallaCaja(100, 600, 100) });
    expect(BLOQUE).toEqual(copia);
  });
});

describe('ids estables (D-101)', () => {
  it('las esquinas del Bloque conservan sus ids 0–7 y su lugar; lo nuevo toma ids desde siguienteId', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'restar', otra: mover(mallaCaja(100, 100, 100), [0, 0, 250]) }));
    for (const v of BLOQUE.vertices) expect(r.malla.vertices.find((x) => x.id === v.id)?.p).toEqual(v.p);
    const nuevos = r.nuevas!.vertices!;
    expect(nuevos.length).toBeGreaterThan(0);
    expect(Math.min(...nuevos)).toBeGreaterThanOrEqual(BLOQUE.siguienteId);
    for (const id of [...r.malla.vertices.map((v) => v.id), ...r.malla.caras.map((c) => c.id)]) expect(id).toBeLessThan(r.malla.siguienteId);
  });

  it('una cara que no cambió conserva su id (la de atrás del Bloque tras un hueco por el frente)', () => {
    const r = ok(operarBooleana(BLOQUE, { tipo: 'restar', otra: mover(mallaCaja(100, 100, 100), [0, 0, 250]) }));
    const atras = BLOQUE.caras.find((c) => c.id === 13)!;
    expect(
      r.malla.caras
        .find((c) => c.id === 13)
        ?.v.slice()
        .sort(),
    ).toEqual(atras.v.slice().sort());
  });

  it('conservarIds no reusa ids quitados', () => {
    const a = mallaCaja(500, 500, 500);
    const b = conservarIds({ ...a, siguienteId: 100 }, mover(mallaCaja(500, 500, 500), [1, 0, 0]));
    expect(b.vertices.every((v) => v.id >= 100)).toBe(true);
  });
});

describe('piezas del CSG', () => {
  it('prisma de un contorno no convexo (L) tiene el volumen del área × alto, en cualquier sentido', () => {
    const l: [number, number, number][] = [
      [0, 0, 0],
      [200, 0, 0],
      [200, 100, 0],
      [100, 100, 0],
      [100, 200, 0],
      [0, 200, 0],
    ];
    const v = (ps: typeof l, h: number) => volumenPoligonos(prismaPoligonos(ps, [0, 0, h])) * 1e9;
    expect(v(l, 50)).toBeCloseTo(30_000 * 50, 0);
    expect(v([...l].reverse(), 50)).toBeCloseTo(30_000 * 50, 0);
    expect(v(l, -50)).toBeCloseTo(30_000 * 50, 0);
  });

  it('mallaAPoligonos conserva el volumen', () => {
    expect(volumenPoligonos(mallaAPoligonos(BLOQUE)) * 1e9).toBeCloseTo(125_000_000, 0);
  });

  it('sinAstillas quita la astilla que al redondear queda en línea y parte a su vecino por ese punto (unión en T)', () => {
    const t = [
      [
        [0, 0, 0],
        [0.1, 0, 0],
        [0.05, 0.0003, 0],
      ],
      [
        [0, 0, 0],
        [0.1, 0, 0],
        [0.05, 0.05, 0],
      ],
    ] as [number, number, number][][];
    const r = sinAstillas(t);
    expect(r).toHaveLength(2);
    // Ningún triángulo queda con sus tres puntos en línea; el vecino pasa por (50, 0) mm.
    for (const tri of r) expect(tri.some((p) => p[1] > 0)).toBe(true);
    expect(r.every((tri) => tri.some((p) => Math.abs(p[0] - 0.05) < 1e-9 && p[1] === 0))).toBe(true);
  });

  it('la booleana sobre una tapa plana de 1 516 triángulos sirve; sobre relieve inclinado, si no sirve, lo dice y no cambia nada', () => {
    const plana = mallaRelieve(26, 27, 0);
    const r = ok(operarBooleana(plana, { tipo: 'restar', otra: mallaCaja(100, 1000, 100) }));
    expect(volumenValido(r.malla)).toBe(volumenValido(plana) - 4_000_000);
    const relieve = mallaRelieve();
    const copia = structuredClone(relieve);
    const r2 = operarBooleana(relieve, { tipo: 'restar', otra: mallaCaja(100, 1000, 100) });
    if (!r2.ok) expect(r2.motivo.length).toBeGreaterThan(5);
    else volumenValido(r2.malla);
    expect(relieve).toEqual(copia);
  });

  it('restar un cilindro de 24 lados (caras inclinadas): centrado y corrido, el volumen al mm', () => {
    for (const [c, r] of [
      [[0, 0, 0], 0.1],
      [[0.05, 0, 0.03], 0.137],
    ] as [[number, number, number], number][]) {
      const cil = solidoCilindro(c, r, 0.6, 'y');
      const res = booleanaConSolido(BLOQUE, 'restar', cil);
      if (!res.ok) throw new Error(res.motivo);
      const esperado = 125_000_000 - (volumenPoligonos(cil) * 1e9 * 500) / 600;
      expect(Math.abs(volumenValido(res.malla) - esperado) / esperado).toBeLessThan(0.002);
    }
  });

  it('tasa de cilindros que se pueden combinar con el Bloque (60 al azar fijo: restar, unir, intersecar en X, Y, Z): al menos 50', () => {
    let bien = 0;
    for (let i = 0; i < 60; i++) {
      const tipo = (['restar', 'unir', 'intersecar'] as const)[i % 3]!;
      const cil = solidoCilindro(
        [(((i * 37) % 100) - 50) / 1000, (((i * 11) % 60) - 30) / 1000, (((i * 53) % 100) - 50) / 1000],
        0.05 + (i % 7) * 0.02,
        0.8,
        (['x', 'y', 'z'] as const)[(i >> 1) % 3]!,
      );
      const r = booleanaConSolido(BLOQUE, tipo, cil);
      if (r.ok) {
        volumenValido(r.malla);
        bien++;
      } else expect(r.motivo.length).toBeGreaterThan(5);
    }
    expect(bien).toBeGreaterThanOrEqual(50);
  });
});
