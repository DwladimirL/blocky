// «Manejar» (F21): los ojos que se acostumbran a la luz.
import { describe, expect, it } from 'vitest';
import { ABRE, Pupila } from '../../../src/taller-motores/manejar/pupila';

const anda = (p: Pupila, s: number, luz: (t: number) => number, dt = 1 / 60) => {
  for (let t = 0; t < s; t += dt) p.avanzar(dt, luz(t));
  return p.abre;
};

describe('la pupila', () => {
  it('al sol ve como siempre; a oscuras se abre en un par de segundos y no más de la cuenta', () => {
    const p = new Pupila();
    expect(anda(p, 1, () => 1)).toBeCloseTo(ABRE.sol);
    const pronto = anda(p, 0.2, () => 0);
    expect(pronto).toBeLessThan(1.08 * ABRE.sol);
    expect(anda(p, 5, () => 0)).toBeGreaterThan(1.5 * ABRE.sol);
    expect(p.abre).toBeLessThanOrEqual(ABRE.sol * ABRE.oscuro + 1e-9);
  });
  it('se cierra más rápido de lo que se abre: al salir del túnel deslumbra un instante', () => {
    const p = new Pupila();
    anda(p, 8, () => 0);
    const abierta = p.abre;
    const medio = (abierta + ABRE.sol) / 2;
    const tarda = (luz: number, hay: () => boolean) => {
      let t = 0;
      for (; hay() && t < 9; t += 1 / 60) p.avanzar(1 / 60, luz);
      return t;
    };
    const cierra = tarda(1, () => p.abre > medio);
    anda(p, 8, () => 1);
    const abre = tarda(0, () => p.abre < medio);
    expect(cierra).toBeGreaterThan(0.1);
    expect(cierra).toBeLessThan(abre);
  });
  it('las sombras de los árboles, una tras otra, no hacen parpadear la imagen', () => {
    const p = new Pupila();
    anda(p, 3, (t) => (Math.sin(t * 15) > 0 ? 1 : 0.28));
    let [a, b] = [9, 0];
    for (let t = 0; t < 2; t += 1 / 60) {
      const x = p.avanzar(1 / 60, Math.sin(t * 15) > 0 ? 1 : 0.28);
      [a, b] = [Math.min(a, x), Math.max(b, x)];
    }
    expect(b / a).toBeLessThan(1.02);
  });
  it('da lo mismo a 30 que a 120 cuadros por segundo', () => {
    const [x, y] = [new Pupila(), new Pupila()];
    for (const p of [x, y]) p.avanzar(1 / 60, 1);
    expect(anda(x, 1, () => 0, 1 / 30) / anda(y, 1, () => 0, 1 / 120)).toBeCloseTo(1, 1);
  });
});
