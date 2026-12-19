// BL-T11-NUCLEO2: el tope de triángulos por pieza sube a 3 072 (PA-21, decisión del central del 18-dic) y `validarMalla` con su grilla aguanta esa cifra.
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla';
import { triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import { mallaRelieve } from '../ops-a/comun';

describe('tope de triángulos 3 072', () => {
  it('la constante es 3 072', () => {
    expect(TOPE_TRIANGULOS_MALLA).toBe(3072);
  });

  it('validarMalla con 3 046 triángulos (relieve inclinado 38 × 38) da válida y tarda poco en Node', () => {
    const m = mallaRelieve(38, 38);
    expect(triangulosDeMalla(m)).toBe(3046);
    validarMalla(m); // calentar
    const veces = 5;
    const t0 = performance.now();
    for (let i = 0; i < veces; i++) expect(validarMalla(m, { topeTriangulos: TOPE_TRIANGULOS_MALLA }).ok).toBe(true);
    const ms = (performance.now() - t0) / veces;
    console.log(`[BL-T11-NUCLEO2] validarMalla con 3 046 triángulos: ${ms.toFixed(1)} ms (Node)`);
    // Holgado para el CI; en Chromium del contenedor midió 34 ms con 3 072 (BL-T11-T3-CIERRE).
    expect(ms).toBeLessThan(400);
  });

  it('pasado el tope no se aplica: no-cabe con la cifra', () => {
    const m = mallaRelieve(39, 39);
    expect(triangulosDeMalla(m)).toBeGreaterThan(3072);
    const v = validarMalla(m, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.problema).toBe('tope');
      expect(v.motivo).toContain('el tope es 3072');
    }
  });

});
