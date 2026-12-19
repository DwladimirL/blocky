// BL-T11-CSG: tiempo de cada booleana con dos piezas de 2 000 triángulos (esferas de 40 × 26), y su volumen por inclusión-exclusión.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { booleana, poligono, revisarSolido, volumenPoligonos, type Poligono } from '../../../src/catalogo/parametricas/csg';

/** Esfera de triángulos (2·lon·(lat−1) triángulos), antihoraria vista desde afuera. */
function esfera(c: Vec3, r: number, lon = 40, lat = 26): Poligono[] {
  const punto = (i: number, j: number): Vec3 => {
    const th = (Math.PI * i) / lat;
    const ph = (2 * Math.PI * j) / lon;
    return [c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph)];
  };
  const r0: (Poligono | null)[] = [];
  for (let i = 0; i < lat; i++)
    for (let j = 0; j < lon; j++) {
      const a = punto(i, j);
      const b = punto(i, j + 1);
      const d = punto(i + 1, j);
      const e = punto(i + 1, j + 1);
      if (i > 0) r0.push(poligono([a, b, d]));
      if (i < lat - 1) r0.push(poligono([b, e, d]));
    }
  return r0.filter((p): p is Poligono => p !== null);
}

const TIEMPOS: Record<string, number> = {};

describe('dos piezas de 2 000 triángulos', () => {
  const a = esfera([0, 0, 0], 0.5);
  const b = esfera([0.4, 0.1, 0.05], 0.45);
  it('cada esfera tiene 2 000 triángulos, cerrada y sin cruces', () => {
    for (const s of [a, b])
      expect(revisarSolido(s)).toMatchObject({
        cerrado: true,
        cruzado: false,
        cuerpos: 1,
        triangulos: 2000,
      });
  });

  const vol: Record<string, number> = {};
  for (const tipo of ['unir', 'intersecar', 'restar'] as const)
    it(`${tipo}: se aplica, revisada, en menos de 5 s`, () => {
      const t0 = performance.now();
      const r = booleana(tipo, a, b);
      TIEMPOS[tipo] = performance.now() - t0;
      if (!r.ok) throw new Error(r.motivo);
      vol[tipo] = r.volumen;
      console.log(`[csg-f11] ${tipo}: ${TIEMPOS[tipo]!.toFixed(0)} ms, ${r.triangulos} triángulos, ${r.volumen.toFixed(5)} m³`);
      expect(TIEMPOS[tipo]).toBeLessThan(5000);
    });

  it('volúmenes coherentes (1 %): A ∪ B = A + B − A ∩ B y A − B = A − A ∩ B', () => {
    const va = volumenPoligonos(a);
    const vb = volumenPoligonos(b);
    expect(Math.abs(vol.unir! - (va + vb - vol.intersecar!)) / vol.unir!).toBeLessThan(0.01);
    expect(Math.abs(vol.restar! - (va - vol.intersecar!)) / vol.restar!).toBeLessThan(0.01);
  });
});
