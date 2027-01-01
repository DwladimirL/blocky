// F24: lo que suma cada motor propio a un paso de la física, con su transmisión: 0,2 ms o menos (p90).
import { beforeAll, describe, expect, it } from 'vitest';
import { conCodigo, fabrica, Recta } from './ayuda';

/** ×3 en el CI, como en `transmision/ritmo.test.ts`: ahí la máquina no es la nuestra. */
const MARGEN = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI ? 3 : 1;
const p90 = (ms: number[]) => ms.sort((a, b) => a - b)[Math.floor(0.9 * (ms.length - 1))]!;

beforeAll(conCodigo);

describe('ritmo del motor propio', () => {
  it.each(['v8-cruzado', 'v24', 'dragster', 'cuatro-electrico', 'dos-tiempos'])('%s: 0,2 ms o menos por paso', (id) => {
    const r = new Recta(fabrica(id));
    const ms: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const antes = performance.now();
      r.paso(i % 300 < 240 ? 1 : 0);
      if (i >= 120) ms.push(performance.now() - antes);
    }
    const x = p90(ms);
    console.log(`[motor-propio] ${id}: p90 ${x.toFixed(4)} ms por paso`);
    expect(x).toBeLessThanOrEqual(0.2 * MARGEN);
  });
});
