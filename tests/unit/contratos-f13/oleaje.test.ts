// F13 · BL-T13-CONTRATOS: `Oleaje`, su validador y `alturaOla` pura (D-123): calma = 0 en todo punto, pendiente acotada.
import { describe, expect, it } from 'vitest';
import type { Oleaje } from '../../../src/contratos/clima';
import {
  alturaOla,
  componentesOla,
  OLEAJE_CALMA,
  oleajeBienFormado,
  pendienteMaxOla,
  pendienteOla,
  superficieAgua,
  velocidadVerticalOla,
} from '../../../src/contratos/clima';
import { AGUA_LAGO_EJEMPLO, AGUA_MAR_EJEMPLO, OLEAJE_1M_20M_EJEMPLO } from '../../../src/contratos/ejemplos/f13';

const puntos: [number, number, number][] = [];
for (let i = 0; i < 200; i++) puntos.push([Math.sin(i * 12.9898) * 150, Math.cos(i * 78.233) * 150, (i * 0.37) % 30]);

describe('oleaje (D-123)', () => {
  it('oleajeBienFormado: buenos', () => {
    for (const o of [OLEAJE_CALMA, OLEAJE_1M_20M_EJEMPLO, { alturaM: 3, longitudM: 21, direccionGrados: -90 }, { alturaM: 0, longitudM: 5, direccionGrados: 720 }]) {
      expect([o, oleajeBienFormado(o)]).toEqual([o, { ok: true }]);
    }
  });
  it('oleajeBienFormado: malos (altura, longitud, dirección, peralte)', () => {
    expect(oleajeBienFormado({ alturaM: 3.5, longitudM: 60, direccionGrados: 0 })).toMatchObject({ ok: false });
    expect(oleajeBienFormado({ alturaM: -1, longitudM: 20, direccionGrados: 0 })).toMatchObject({ ok: false });
    expect(oleajeBienFormado({ alturaM: 0.5, longitudM: 4, direccionGrados: 0 })).toMatchObject({ ok: false });
    expect(oleajeBienFormado({ alturaM: 0.5, longitudM: 61, direccionGrados: 0 })).toMatchObject({ ok: false });
    expect(oleajeBienFormado({ alturaM: 0.5, longitudM: 20, direccionGrados: Number.NaN })).toMatchObject({ ok: false });
    expect(oleajeBienFormado({ alturaM: 3, longitudM: 20, direccionGrados: 0 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/empinada/) });
    expect(oleajeBienFormado('mar')).toMatchObject({ ok: false });
  });
  it('en calma la superficie es 0 en todo punto y en todo tiempo, quieta y plana', () => {
    for (const [x, z, t] of puntos) {
      expect(Object.is(alturaOla(x, z, t, OLEAJE_CALMA), 0)).toBe(true);
      expect(velocidadVerticalOla(x, z, t, OLEAJE_CALMA)).toBe(0);
      expect(pendienteOla(x, z, t, OLEAJE_CALMA)).toEqual([0, 0]);
    }
    expect(pendienteMaxOla(OLEAJE_CALMA)).toBe(0);
  });
  it('con oleaje la cresta no pasa de la mitad de la altura y la superficie se mueve', () => {
    let max = 0;
    let min = 0;
    for (const [x, z, t] of puntos) {
      const h = alturaOla(x, z, t, OLEAJE_1M_20M_EJEMPLO);
      max = Math.max(max, h);
      min = Math.min(min, h);
    }
    expect(max).toBeLessThanOrEqual(0.5 + 1e-12);
    expect(min).toBeGreaterThanOrEqual(-0.5 - 1e-12);
    expect(max - min).toBeGreaterThan(0.3);
  });
  it('pendiente acotada: con altura ≤ longitud / 7, la pendiente medida no pasa de la cota y la cota de ~0,64', () => {
    const empinados: Oleaje[] = [
      { alturaM: 5 / 7, longitudM: 5, direccionGrados: 0 },
      { alturaM: 3, longitudM: 21, direccionGrados: 33 },
      OLEAJE_1M_20M_EJEMPLO,
    ];
    for (const o of empinados) {
      expect(oleajeBienFormado(o)).toEqual({ ok: true });
      const cota = pendienteMaxOla(o);
      expect(cota).toBeLessThan(0.65);
      for (const [x, z, t] of puntos) {
        const [gx, gz] = pendienteOla(x, z, t, o);
        expect(Math.hypot(gx, gz)).toBeLessThanOrEqual(cota + 1e-12);
      }
    }
  });
  it('la pendiente y la velocidad vertical son las derivadas de alturaOla (diferencias finitas)', () => {
    const o = OLEAJE_1M_20M_EJEMPLO;
    const d = 1e-5;
    for (const [x, z, t] of puntos.slice(0, 30)) {
      const [gx, gz] = pendienteOla(x, z, t, o);
      expect(gx).toBeCloseTo((alturaOla(x + d, z, t, o) - alturaOla(x - d, z, t, o)) / (2 * d), 5);
      expect(gz).toBeCloseTo((alturaOla(x, z + d, t, o) - alturaOla(x, z - d, t, o)) / (2 * d), 5);
      expect(velocidadVerticalOla(x, z, t, o)).toBeCloseTo((alturaOla(x, z, t + d, o) - alturaOla(x, z, t - d, o)) / (2 * d), 5);
    }
  });
  it('es pura y determinista: tres componentes fijas, mismo punto da lo mismo', () => {
    expect(componentesOla(OLEAJE_1M_20M_EJEMPLO)).toHaveLength(3);
    expect(alturaOla(3, 4, 5, OLEAJE_1M_20M_EJEMPLO)).toBe(alturaOla(3, 4, 5, { ...OLEAJE_1M_20M_EJEMPLO }));
    const amp = componentesOla(OLEAJE_1M_20M_EJEMPLO).reduce((s, c) => s + c.amplitudM, 0);
    expect(amp).toBeCloseTo(0.5, 12);
  });
  it('superficieAgua: el Lago queda plano aunque haya oleaje; el Mar sube y baja', () => {
    expect(superficieAgua(AGUA_LAGO_EJEMPLO, 3, 40, 2, OLEAJE_1M_20M_EJEMPLO)).toBe(-0.2);
    expect(superficieAgua(AGUA_MAR_EJEMPLO, 3, 40, 2, OLEAJE_CALMA)).toBe(0);
    expect(superficieAgua(AGUA_MAR_EJEMPLO, 3, 40, 2, OLEAJE_1M_20M_EJEMPLO)).toBe(alturaOla(3, 40, 2, OLEAJE_1M_20M_EJEMPLO));
  });
});
