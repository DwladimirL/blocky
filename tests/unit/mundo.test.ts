import { describe, expect, it } from 'vitest';
import { ESCENARIO_EJEMPLO } from '../../src/contratos/ejemplos';
import { condicionesEn, SUELO_CON_RAMPA } from '../../src/mundo/escenarios';

describe('EscenarioMundo (mundo-pruebas)', () => {
  it('suelo plano con rampa y un punto de aparición', () => {
    for (const e of [SUELO_CON_RAMPA, ESCENARIO_EJEMPLO]) {
      expect(e.geometria.some((g) => g.tipo === 'suelo')).toBe(true);
      expect(e.geometria.some((g) => g.tipo === 'rampa')).toBe(true);
      expect(e.apariciones.length).toBeGreaterThan(0);
      expect(e.franjasAltitud[0]!.desdeM).toBe(0);
    }
  });

  it('gravedad, aire y cielo cambian con la altitud de forma suave, sin saltos', () => {
    expect(condicionesEn(SUELO_CON_RAMPA, 0).gravedadMs2).toBeCloseTo(9.81);
    let previa = condicionesEn(SUELO_CON_RAMPA, 0);
    for (let h = 50; h <= 80000; h += 50) {
      const c = condicionesEn(SUELO_CON_RAMPA, h);
      expect(Math.abs(c.gravedadMs2 - previa.gravedadMs2)).toBeLessThan(0.05);
      expect(c.gravedadMs2).toBeLessThanOrEqual(previa.gravedadMs2 + 1e-9);
      previa = c;
    }
    expect(condicionesEn(SUELO_CON_RAMPA, 80000).colorCielo).toBe('#05070f');
  });
});
