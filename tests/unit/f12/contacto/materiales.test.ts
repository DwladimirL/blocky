// F12 · cifras de contacto de la tabla de materiales y de las superficies del mundo.
import { describe, expect, it } from 'vitest';
import { erroresDeContactoMaterial, IDS_MATERIAL } from '../../../../src/contratos/catalogo';
import { FRICCION_MAX_ELEMENTO } from '../../../../src/contratos/mundo';
import { erroresDeMateriales, MATERIALES, SUPERFICIES_MUNDO, superficieMundo } from '../../../../src/catalogo/materiales';

describe('fricción y rebote de cada material', () => {
  it('cada material de hoy trae fricción y rebote en 0–1', () => {
    for (const id of IDS_MATERIAL) {
      const m = MATERIALES.find((x) => x.id === id)!;
      expect(typeof m.friccion).toBe('number');
      expect(typeof m.rebote).toBe('number');
      expect(erroresDeContactoMaterial(m)).toEqual([]);
    }
    expect(erroresDeMateriales()).toEqual([]);
  });

  it('una cifra fuera de 0–1 es un error de la tabla', () => {
    const mala = MATERIALES.map((m) => (m.id === 'acero' ? { ...m, rebote: 1.4 } : m));
    expect(erroresDeMateriales(mala).some((e) => e.includes('acero'))).toBe(true);
  });

  it('el orden de las tablas se mantiene: el acero agarra más que la madera, la goma mucho más que el hielo', () => {
    const f = (id: string) => MATERIALES.find((m) => m.id === id)!.friccion!;
    expect(f('acero')).toBeGreaterThan(f('madera'));
    expect(superficieMundo('goma').friccion).toBeGreaterThan(20 * superficieMundo('hielo').friccion);
    expect(superficieMundo('goma').rebote).toBeGreaterThan(Math.max(...MATERIALES.map((m) => m.rebote!)));
  });

  it('las superficies del mundo caben en la escala de un elemento (fricción 0–2, rebote 0–1)', () => {
    for (const s of SUPERFICIES_MUNDO) {
      expect(s.friccion).toBeGreaterThanOrEqual(0);
      expect(s.friccion).toBeLessThanOrEqual(FRICCION_MAX_ELEMENTO);
      expect(s.rebote).toBeGreaterThanOrEqual(0);
      expect(s.rebote).toBeLessThanOrEqual(1);
    }
    expect(() => superficieMundo('arena' as 'goma')).toThrow();
  });
});
