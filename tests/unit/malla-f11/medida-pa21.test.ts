// F11 · BL-T11-MALLA: las mallas de la medida de `PA-21` (tests/medidas/pa21/) son válidas y tienen los triángulos que dice la entrega.
import { describe, expect, it } from 'vitest';
import { triangulosDeMalla, validarMalla } from '../../../src/contratos/malla';
import { mallasDeMedida } from '../../medidas/pa21/mallas';

describe('mallas de la medida PA-21', () => {
  const mallas = mallasDeMedida();
  it('todas pasan validarMalla', () => {
    for (const [nombre, m] of Object.entries(mallas)) expect(validarMalla(m).ok, nombre).toBe(true);
  });
  it('triángulos: Bloque 12, subdividida 2 = 192, 3 = 768, 4 = 3 072', () => {
    expect(triangulosDeMalla(mallas['Bloque']!)).toBe(12);
    expect(triangulosDeMalla(mallas['Subdividida 2 veces']!)).toBe(192);
    expect(triangulosDeMalla(mallas['Subdividida 3 veces']!)).toBe(768);
    expect(triangulosDeMalla(mallas['Subdividida 4 veces']!)).toBe(3072);
    expect(triangulosDeMalla(mallas['Esculpida 6 puntos subdividida 3 veces']!)).toBe(1152);
  });
});
