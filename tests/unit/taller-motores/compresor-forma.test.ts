// Taller de motores (F21): los rotores del compresor engranan sin tocarse, y la correa abraza sus dos poleas.
import { describe, expect, it } from 'vitest';
import { abraza, geoAbraza, geoRotorLobulado, radioRotor } from '../../../src/taller-motores/compresor-forma';
import { parRotores } from '../../../src/taller-motores/trazo';

describe('rotores', () => {
  for (const tipo of ['lobulos', 'tornillo'] as const)
    it(`${tipo}: caben en su ancho y, giren lo que giren, entre los dos queda siempre la misma distancia`, () => {
      const p = parRotores(tipo, 2);
      expect(2 * (p.p1 + p.p2 + p.sube)).toBeCloseTo(2, 6);
      expect(p.p1 / p.p2).toBeCloseTo(p.n1 / p.n2, 6);
      for (let g = 0; g < 2 * Math.PI; g += 0.1) {
        // En la línea que une los centros: el primero a 0°, el segundo a 180°, girando al revés en la proporción de sus filos.
        const a = radioRotor(p.n1, p.p1, p.sube, -(-g));
        const b = radioRotor(p.n2, p.p2, p.sube, Math.PI - (Math.PI + Math.PI / p.n2 + (g * p.n1) / p.n2));
        expect(a + b).toBeCloseTo(p.p1 + p.p2, 6);
      }
    });
  it('la malla no pasa del radio de los lóbulos y es cerrada a lo largo', () => {
    const g = geoRotorLobulado(3, 1, 0.4, 5, 50);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.x).toBeLessThanOrEqual(1.4001);
    expect(b.max.z - b.min.z).toBeCloseTo(5, 5);
    for (const v of g.getAttribute('normal').array) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('correa', () => {
  it('toca las dos poleas y nunca las corta', () => {
    const a = { x: 0, y: 0, r: 1 };
    const b = { x: 1.5, y: 4, r: 0.6 };
    const l = abraza(a, b, 0);
    for (const c of [a, b]) {
      const d = l.map((p) => Math.hypot(p.x - c.x, p.y - c.y));
      expect(Math.min(...d)).toBeCloseTo(c.r, 6);
    }
    expect(geoAbraza(a, b, 0.1, 0.3, true).getAttribute('position').count).toBeGreaterThan(100);
  });
});
