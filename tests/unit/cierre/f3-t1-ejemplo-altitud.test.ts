// Cierre F3 tanda 1 (D-28): el dato de ejemplo dice lo mismo que la cifra real.
import { describe, expect, it } from 'vitest';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos/stats';
import { calcularHoja } from '../../../src/stats/calculo';
import { cohete, def } from '../cohete/ayudas';

describe('ejemplo de HojaStats', () => {
  it('la altitud del ejemplo se llama igual que la real (D-28)', () => {
    expect(HOJA_EJEMPLO.altitudMax.nombre).toBe('Altitud máxima si vuela recto');
    expect(HOJA_EJEMPLO.altitudMax.nombre).toBe(calcularHoja(cohete(), def).altitudMax.nombre);
  });
});
