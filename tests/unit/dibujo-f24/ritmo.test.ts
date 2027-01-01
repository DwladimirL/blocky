// BL-T24-DIBUJO: seguir las vueltas cuesta poco en cada cuadro (meta: 0,3 ms p90 por motor). Mide con `performance.now`: corre al final y sola.
import { MeshToonMaterial } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { DibujoMotorPropio } from '../../../src/render/motor-propio/dibujo';
import { conEstilos, moldeDe } from './ayudas';

beforeAll(conEstilos);

it.each(['v8-cruzado', 'v24', 'x24', 'triangulo', 'giratoria', 'cuatro-rotores'])('%s: seguir las vueltas, 0,3 ms p90 o menos', (id) => {
  const molde = moldeDe(id);
  const d = new DibujoMotorPropio(molde, () => new MeshToonMaterial());
  const ms: number[] = [];
  for (let i = 0; i < 700; i++) {
    const t = performance.now();
    d.poner(i * 61.3, 6000, false);
    if (i >= 100) ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  console.log(`[BL-T24-DIBUJO] ${id}: p50 ${ms[300]!.toFixed(3)} ms · p90 ${ms[540]!.toFixed(3)} ms`);
  expect(ms[540]!).toBeLessThan(0.3);
  d.liberar();
  molde.liberar();
});
