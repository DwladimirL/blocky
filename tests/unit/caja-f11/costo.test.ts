// F11 · BL-T11-CAJA: costo por cuadro de la vista previa de la caja con 1 536 triángulos (el tope de `PA-21`) y 5 × 5 × 5 puntos, y de aplicar.
// La cifra se imprime (Node del CI o del contenedor; el iPad la confirma en BL-F11-VIVO). El umbral de la prueba es holgado a propósito: falla solo si algo
// se vuelve cuadrático (un cuadro a 120 Hz son 8,3 ms).
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla';
import { triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import { aplicarCaja, crearCajaControl, desplazarPuntoCaja, indicePunto, vistaPreviaCaja, type VistaPreviaCaja } from '../../../src/editor/malla/caja';
import { def, grafo, mallaCajaSubdividida, pieza } from './comun';

describe('costo de la caja', () => {
  it('vista previa por cuadro con 1 536 triángulos y 5 × 5 × 5 puntos', () => {
    const malla = mallaCajaSubdividida([8, 8, 20]);
    expect(triangulosDeMalla(malla)).toBe(TOPE_TRIANGULOS_MALLA / 2); // BL-T11-NUCLEO2: el tope subió a 3 072; la medida sigue con 1 536
    expect(validarMalla(malla).ok).toBe(true);
    const g = grafo([pieza({ malla })]);
    const r = crearCajaControl(g, ['a'], def, { puntosPorEje: 5 });
    if (!r.ok) throw new Error(r.motivo);
    let e = r.estado;
    const punto = indicePunto(e, 2, 4, 2);
    let previa: VistaPreviaCaja | undefined;
    for (let i = 0; i < 30; i++) previa = vistaPreviaCaja(desplazarPuntoCaja(e, punto, [0, 0.001, 0]), previa); // calentar
    const cuadros = 300;
    const t0 = performance.now();
    for (let i = 0; i < cuadros; i++) {
      e = desplazarPuntoCaja(e, punto, [0, 0.001, 0]);
      previa = vistaPreviaCaja(e, previa);
    }
    const msPorCuadro = (performance.now() - t0) / cuadros;
    const t1 = performance.now();
    const ap = aplicarCaja(e, g, { convexos: (m) => m });
    const msAplicar = performance.now() - t1;
    console.log(`[BL-T11-CAJA] vista previa ${malla.vertices.length} vértices · 1 536 triángulos · 5×5×5: ${msPorCuadro.toFixed(3)} ms/cuadro; aplicar (redondeo + validarMalla, sin convexos): ${msAplicar.toFixed(0)} ms`);
    expect(ap.ok).toBe(true);
    expect(msPorCuadro).toBeLessThan(4);
  });
});
