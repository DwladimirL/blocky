// F11 · BL-T11-PINCELES, PA-21: costo por cuadro de un paso de pincel real con 1 536 triángulos y radio de 100 mm (Node; el iPad se mide en BL-F11-VIVO).
// La cifra sale en la consola; la prueba solo exige que quepa holgada en un cuadro de 60 Hz (16,7 ms) para no romperse en un CI lento.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { ayudaPincel, nuevaCopiaTrazo, pasoPincel, terminarTrazo } from '../../../src/catalogo/malla/deformar/pinceles';
import { TIPOS_PINCEL, triangulosDeMalla } from '../../../src/contratos/malla';
import { mallaConConvexos } from '../../../src/vehiculo/colliders-malla';
import { ajuste, cajaFina } from './comun';

beforeAll(async () => {
  await RAPIER.init();
});

const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('costo por cuadro del pincel (PA-21)', () => {
  const m = cajaFina();
  it('1 536 triángulos, radio 100 mm: cada pincel cabe en un cuadro', () => {
    expect(triangulosDeMalla(m)).toBe(1536);
    const t0 = performance.now();
    const ayuda = ayudaPincel(m);
    const tAyuda = performance.now() - t0;
    const cifras: Record<string, number> = {};
    for (const tipo of TIPOS_PINCEL) {
      const aj = ajuste({ tipo, radioMm: 100, fuerza: 0.4 });
      let c = nuevaCopiaTrazo('a');
      const tiempos: number[] = [];
      for (let i = 0; i < 120; i++) {
        // El pincel recorre la cara de arriba (un trazo de 240 mm).
        const s = { puntoMm: [-120 + i * 2, 200, 30] as [number, number, number], normal: [0, 1, 0] as [number, number, number] };
        const t = performance.now();
        c = pasoPincel(c, m, ayuda, aj, s);
        tiempos.push(performance.now() - t);
      }
      cifras[tipo] = mediana(tiempos.slice(20));
      expect(cifras[tipo]).toBeLessThan(8);
    }
    const tSoltar = performance.now();
    let c = nuevaCopiaTrazo('a');
    for (let i = 0; i < 30; i++) c = pasoPincel(c, m, ayuda, ajuste(), { puntoMm: [0, 200, 0], normal: [0, 1, 0] });
    const r = terminarTrazo(m, c);
    const msSoltar = performance.now() - tSoltar;
    expect(r.ok).toBe(true);
    const tConv = performance.now();
    if (r.ok) mallaConConvexos(r.malla);
    const msConvexos = performance.now() - tConv;
    console.log(
      `[PA-21 pincel] ayuda ${tAyuda.toFixed(2)} ms · por cuadro (mediana) ${Object.entries(cifras)
        .map(([k, v]) => `${k} ${v.toFixed(3)} ms`)
        .join(' · ')} · soltar (redondeo + validar) ${msSoltar.toFixed(1)} ms · convexos ${msConvexos.toFixed(0)} ms`,
    );
  });
});
