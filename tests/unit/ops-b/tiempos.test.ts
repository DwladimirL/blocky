// F11 · BL-T11-OPS-B: tiempo de cada operación con 1 536 triángulos (el tope de PA-21), en Node, mediana de 3. Las cifras salen en la consola
// (`npx vitest run tests/unit/ops-b/tiempos.test.ts --silent=false`); la prueba solo exige < 1 s aquí. Con la malla ya en el tope, lo que suma triángulos da
// «no cabe» en la app: aquí se mide con el tope subido.
import { describe, expect, it } from 'vitest';
import { biselar, bucleDeAristas, caraNueva, cortarBucle, cuchilla, subdividir } from '../../../src/catalogo/malla/operaciones/poligonal';
import { triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import { aristaDonde, cajaEnRejilla, medirMs, valida } from './comun';

describe('tiempos con 1 536 triángulos', () => {
  it('cada operación, medida', () => {
    const m = cajaEnRejilla();
    expect(triangulosDeMalla(m)).toBe(1536);
    expect(validarMalla(m).ok).toBe(true);
    const borde = aristaDonde(m, (p, q) => p[1] === 300 && q[1] === 300 && p[2] === -250 && q[2] === -250);
    const vuelta = bucleDeAristas(m, borde);
    expect(vuelta).toHaveLength(44); // 2 × (12 + 10) cuadrados de 50 mm
    const arriba = m.caras.filter((c) => c.v.every((v) => m.vertices[v]!.p[1] === 300)).map((c) => c.id);
    const caraArriba = arriba[0]!;
    const cA = m.caras.find((c) => c.id === caraArriba)!;
    const ops: Record<string, () => ReturnType<typeof biselar>> = {
      'biselar la vuelta de arriba, 20 mm, 1 tramo': () => biselar(m, { aristas: vuelta, anchoMm: 20, segmentos: 1 }),
      'redondear la vuelta de arriba, 20 mm, 4 tramos': () => biselar(m, { aristas: vuelta, anchoMm: 20, segmentos: 4 }),
      'cortar un bucle (1 corte)': () => cortarBucle(m, { arista: borde }),
      'subdividir 16 caras de arriba': () => subdividir(m, { caras: arriba.slice(0, 16) }, { topeTriangulos: 10_000 }),
      'afinar la cara de arriba a 25 mm': () => subdividir(m, { caras: arriba, aristaMaxMm: 25 }, { topeTriangulos: 10_000 }),
      'cuchilla de lado a lado por arriba': () => cuchilla(m, { puntos: [{ cara: arriba[0]!, pMm: [-290, 300, -240] }, { cara: arriba[arriba.length - 1]!, pMm: [290, 300, 240] }] }),
      'cara nueva (parte un cuadrado)': () => caraNueva(m, { vertices: cA.v.slice(0, 3) }),
    };
    // Cada una deja una malla válida (validada aparte: la valida `moldearPieza`, cuyo costo es el de `validarMalla`).
    for (const [k, f] of Object.entries(ops)) expect(() => valida(f()), k).not.toThrow();
    const tiempos: Record<string, number> = {
      'validarMalla (lo suma moldearPieza)': medirMs(() => validarMalla(m)),
      'bucle de aristas (44)': medirMs(() => bucleDeAristas(m, borde)),
      ...Object.fromEntries(Object.entries(ops).map(([k, f]) => [k, medirMs(f)])),
    };
    console.log('BL-T11-OPS-B tiempos (ms, 1 536 triángulos):', JSON.stringify(Object.fromEntries(Object.entries(tiempos).map(([k, v]) => [k, Math.round(v * 10) / 10]))));
    for (const [k, v] of Object.entries(tiempos)) expect(v, k).toBeLessThan(1000);
  });
});
