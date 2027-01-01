// Taller de motores (F21): los tubos de cada cilindro caben en el colector y el colector no deja huecos.
import { describe, expect, it } from 'vitest';
import type { BufferAttribute } from 'three';
import { bordeHaz, geoColector } from '../../../src/taller-motores/escape-forma';
import { haz, radioHaz } from '../../../src/taller-motores/trazo';

const R = 0.2;
describe('colector del escape', () => {
  it.each(Array.from({ length: 16 }, (_, i) => i + 1))('%i tubos: ninguno se encima y la boca los abraza a todos', (n) => {
    const l = haz(n, R);
    expect(l).toHaveLength(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) expect(Math.hypot(l[i]!.x - l[j]!.x, l[i]!.y - l[j]!.y)).toBeGreaterThan(2 * R);
    const borde = bordeHaz(l, R);
    for (const t of l) {
      const a = Math.atan2(t.x, t.y);
      const i = Math.round((((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * borde.length) % borde.length;
      expect(borde[i]!).toBeGreaterThan(Math.hypot(t.x, t.y) + R);
    }
    expect(Math.max(...borde)).toBeLessThan(radioHaz(l, R) * 1.2);
    // Sin tajos entre tubos: el borde no cambia de golpe.
    expect(Math.max(...borde.map((v, i) => Math.abs(v - borde[(i + 1) % borde.length]!)))).toBeLessThan(R * 1.2);
  });
  it('empieza tapado, termina redondo con el radio de la cola y no tiene números raros', () => {
    const g = geoColector(haz(4, R), R, 0.35, 1);
    const p = g.attributes.position as BufferAttribute;
    let fin = 0;
    let centro = false;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      expect(Number.isFinite(r + p.getZ(i))).toBe(true);
      if (Math.abs(p.getZ(i) + 1) < 1e-6) {
        expect(r).toBeCloseTo(0.35, 5);
        fin++;
      }
      if (r === 0 && Math.abs(p.getZ(i)) < 1e-6) centro = true;
    }
    expect(fin).toBeGreaterThan(30);
    expect(centro).toBe(true);
  });
});
