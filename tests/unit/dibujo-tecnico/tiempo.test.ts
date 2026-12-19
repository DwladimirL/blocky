// BL-MJ-15: costo de la proyección (aristas y las cuatro vistas, con líneas ocultas). Meta < 300 ms con `chasis-esculpido` y con 3 072 triángulos.
import { describe, expect, it } from 'vitest';
import { triangulosDeMalla } from '../../../src/contratos/malla';
import { CARRO_CHASIS_ESCULPIDO_F10 } from '../../../src/contratos/ejemplos/f10';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { dibujarHoja } from '../../../src/planos/dibujo/hoja';
import { def, mallaEsfera, vehiculo } from './comun';

const META_MS = 300;

function mediana(f: () => number, n = 5): number {
  const xs = Array.from({ length: n }, f).sort((a, b) => a - b);
  return xs[Math.floor(n / 2)]!;
}

describe('costo de la proyección (BL-MJ-15)', () => {
  it(`chasis-esculpido: mediana < ${META_MS} ms`, () => {
    const ms = mediana(() => dibujarHoja(CARRO_CHASIS_ESCULPIDO_F10, def, { ocultas: true }).proyeccionMs);
    console.log(`[BL-MJ-15] proyección chasis-esculpido (con ocultas): mediana ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(META_MS);
  });

  it(`un vehículo de 3 072 triángulos: mediana < ${META_MS} ms`, () => {
    const malla = mallaEsfera(16, 500);
    expect(triangulosDeMalla(malla)).toBe(3072);
    const g = vehiculo('Esfera de malla', [{ uid: 'm', tipo: 'bloque', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: false, malla } as PiezaColocada]);
    const h = dibujarHoja(g, def, { ocultas: true });
    // La silueta de una esfera de 1 m: 1000 mm de alto (a 1 mm: los vértices redondeados a mm).
    expect(Math.abs(h.medidas.cifras.alto.valor! - 1000)).toBeLessThanOrEqual(1);
    expect(h.vistas.frente.trazos.length).toBeGreaterThan(0);
    const ms = mediana(() => dibujarHoja(g, def, { ocultas: true }).proyeccionMs);
    console.log(`[BL-MJ-15] proyección 3 072 triángulos (con ocultas): mediana ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(META_MS);
  });
});
