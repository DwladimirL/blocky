// F11 · BL-T11-OPS-A, criterio 14: boceto en vista exacta con extruir y cortar (y Atravesar), sobre la malla.
import { describe, expect, it } from 'vitest';
import { boceto, EJES_VISTA_BOCETO, MOTIVOS_BOCETO, problemaDeContorno, puntoDeBoceto } from '../../../src/catalogo/malla/operaciones/boceto';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { MOTIVO_PARTE_EN_DOS, cajaDeMalla } from '../../../src/contratos/malla';
import { volumenValido } from './comun';

const BLOQUE = BLOQUE_MALLA_EJEMPLO;
const CUADRADO: [number, number][] = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
];
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error((r as unknown as { motivo: string }).motivo);
  return r as Extract<T, { ok: true }>;
};

describe('boceto en vista exacta', () => {
  it('los ejes de cada vista: u × v = n y n mira a la cámara de vistas-taller', () => {
    for (const e of Object.values(EJES_VISTA_BOCETO)) {
      const c = [e.u[1] * e.v[2] - e.u[2] * e.v[1], e.u[2] * e.v[0] - e.u[0] * e.v[2], e.u[0] * e.v[1] - e.u[1] * e.v[0]];
      expect(c.map((x) => x + 0)).toEqual(e.n.map((x) => x + 0));
    }
    expect(puntoDeBoceto('frente', [10, 20], 250)).toEqual([10, 20, 250]);
  });

  it('cortar 100 mm de frente: 125 − 1 = 124 dm³; extruir 100 mm de frente: 126 dm³ y la pieza crece por +Z', () => {
    expect(volumenValido(ok(boceto(BLOQUE, { vista: 'frente', contornoMm: CUADRADO, profundidadMm: 100, modo: 'cortar' })).malla)).toBe(124_000_000);
    const e = ok(boceto(BLOQUE, { vista: 'frente', contornoMm: CUADRADO, profundidadMm: 100, modo: 'extruir' }));
    expect(volumenValido(e.malla)).toBe(126_000_000);
    expect(cajaDeMalla(e.malla)!.max[2]).toBe(350);
  });

  it('en cada vista extruye hacia su cámara', () => {
    const lados: Record<string, [number, 'min' | 'max']> = {
      frente: [2, 'max'],
      atras: [2, 'min'],
      izquierda: [0, 'max'],
      derecha: [0, 'min'],
      arriba: [1, 'max'],
      abajo: [1, 'min'],
    };
    for (const [vista, [eje, lado]] of Object.entries(lados)) {
      const r = ok(boceto(BLOQUE, { vista: vista as keyof typeof EJES_VISTA_BOCETO, contornoMm: CUADRADO, profundidadMm: 40, modo: 'extruir' }));
      expect(Math.abs(cajaDeMalla(r.malla)![lado][eje]!), vista).toBe(290);
    }
  });

  it('contorno en L (no convexo) cortado 200 mm desde arriba: 125 − 0,03 × 0,2 = 119 dm³', () => {
    const l: [number, number][] = [
      [-100, -100],
      [100, -100],
      [100, 0],
      [0, 0],
      [0, 100],
      [-100, 100],
    ];
    expect(volumenValido(ok(boceto(BLOQUE, { vista: 'arriba', contornoMm: l, profundidadMm: 200, modo: 'cortar' })).malla)).toBe(119_000_000);
  });

  it('Atravesar corta de lado a lado (120 dm³); una franja que cruza toda la pieza la parte en dos', () => {
    expect(
      volumenValido(
        ok(boceto(BLOQUE, { vista: 'frente', contornoMm: CUADRADO, profundidadMm: 1, modo: 'cortar', atravesar: true } as Parameters<typeof boceto>[1])).malla,
      ),
    ).toBe(120_000_000);
    const franja: [number, number][] = [
      [-300, -20],
      [300, -20],
      [300, 20],
      [-300, 20],
    ];
    expect(boceto(BLOQUE, { vista: 'frente', contornoMm: franja, profundidadMm: 600, modo: 'cortar' })).toMatchObject({
      ok: false,
      motivo: MOTIVO_PARTE_EN_DOS,
    });
  });

  it('extruir un boceto que no toca la pieza no se aplica (no hay nada que unir)', () => {
    const lejos = CUADRADO.map(([u, v]) => [u + 1000, v] as [number, number]);
    expect(boceto(BLOQUE, { vista: 'frente', contornoMm: lejos, profundidadMm: 50, modo: 'extruir' })).toMatchObject({ ok: false, codigo: 'se-cruza' });
  });

  it('contornos y pedidos que no sirven dicen por qué', () => {
    expect(
      problemaDeContorno([
        [0, 0],
        [1, 1],
      ]),
    ).toBe(MOTIVOS_BOCETO.pocosPuntos);
    expect(
      problemaDeContorno([
        [0, 0],
        [100, 0],
        [200, 0],
      ]),
    ).toBe(MOTIVOS_BOCETO.sinArea);
    expect(
      problemaDeContorno([
        [0, 0],
        [300, 100],
        [300, 0],
        [0, 200],
      ]),
    ).toBe(MOTIVOS_BOCETO.seCruza);
    expect(boceto(BLOQUE, { vista: 'frente', contornoMm: CUADRADO, profundidadMm: 0, modo: 'cortar' })).toMatchObject({
      ok: false,
      motivo: MOTIVOS_BOCETO.profundidad,
    });
    expect(boceto(BLOQUE, { vista: 'diagonal' as 'frente', contornoMm: CUADRADO, profundidadMm: 10, modo: 'cortar' })).toMatchObject({
      ok: false,
      motivo: MOTIVOS_BOCETO.vista,
    });
  });
});
