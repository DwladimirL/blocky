// F13 · BL-T13-CLIMA: la tabla de factores del clima con fuente (D-115) y la frenada que sigue al factor (D-118).
import { describe, expect, it } from 'vitest';
import { CLIMA_SECO, filaFactorClimaBienFormada } from '../../../src/contratos/clima';
import { LLUVIA_07_EJEMPLO, NIEVE_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import { ADHERENCIA_REFERENCIA, FUENTE_WONG, TABLA_FACTORES_CLIMA, factorDelClima, multiplicadoresClima } from '../../../src/clima';
import { distanciaFrenadaM, frenadaIntegradaM, kmhAMs, tiempoFrenadaS } from '../../../src/clima';
import { AGARRE_SIN_STAT } from '../../../src/fisica/contacto';

describe('tabla de factores del clima (D-115)', () => {
  it('cada fila está bien formada y tiene fuente', () => {
    for (const [tipo, fila] of Object.entries(TABLA_FACTORES_CLIMA)) {
      expect(filaFactorClimaBienFormada(fila), tipo).toEqual({ ok: true });
      expect(fila.agarreRueda).not.toBeNull();
      expect(fila.friccionSuelo).not.toBeNull();
      expect(fila.fuente).toContain(FUENTE_WONG);
    }
  });

  it('las cifras son las razones de la tabla de referencia (pico para el agarre, deslizando para la fricción)', () => {
    const R = ADHERENCIA_REFERENCIA;
    expect(TABLA_FACTORES_CLIMA.lluvia.agarreRueda).toBeCloseTo(R.mojado.picoMu / R.seco.picoMu, 2);
    expect(TABLA_FACTORES_CLIMA.lluvia.friccionSuelo).toBeCloseTo(R.mojado.deslizandoMu / R.seco.deslizandoMu, 2);
    expect(TABLA_FACTORES_CLIMA.nieve.agarreRueda).toBeCloseTo(R.nieve.picoMu / R.seco.picoMu, 2);
    expect(TABLA_FACTORES_CLIMA.nieve.friccionSuelo).toBeCloseTo(R.nieve.deslizandoMu / R.seco.deslizandoMu, 2);
    expect(TABLA_FACTORES_CLIMA.lluvia).toMatchObject({ agarreRueda: 0.71, friccionSuelo: 0.7 });
    expect(TABLA_FACTORES_CLIMA.nieve).toMatchObject({ agarreRueda: 0.24, friccionSuelo: 0.2 });
  });

  it('la lluvia cae dentro de los rangos publicados (Wong 0,5–0,7 / 0,8–0,9; Jones y Childers 0,4 / 0,7)', () => {
    const a = TABLA_FACTORES_CLIMA.lluvia.agarreRueda!;
    expect(a).toBeGreaterThanOrEqual(0.5 / 0.9);
    expect(a).toBeLessThanOrEqual(0.7 / 0.8);
    // El contraste de HyperPhysics da 0,57: la cifra del juego está a menos de 0,15 de él.
    expect(Math.abs(a - 0.4 / 0.7)).toBeLessThan(0.15);
    // Nieve agarra menos que lluvia, y las dos menos que seco.
    expect(TABLA_FACTORES_CLIMA.nieve.agarreRueda!).toBeLessThan(a);
    expect(a).toBeLessThan(1);
  });

  it('factorDelClima: seco ×1, interpola por intensidad y lleva su fuente', () => {
    const seco = factorDelClima(CLIMA_SECO);
    expect(seco.agarre.valor).toBe(1);
    expect(seco.friccion.valor).toBe(1);
    const l07 = factorDelClima(LLUVIA_07_EJEMPLO);
    expect(l07.agarre.valor).toBeCloseTo(1 + (0.71 - 1) * 0.7, 10);
    expect(l07.agarre.unidad).toBe('×');
    expect(l07.agarre.motivo).toBeUndefined();
    expect(l07.fuente).toContain('asfalto mojado');
    const n = factorDelClima(NIEVE_EJEMPLO);
    expect(n.agarre.valor).toBeCloseTo(0.24, 10);
    expect(n.fuente).toContain('nieve compactada');
    expect(multiplicadoresClima({ tipo: 'lluvia', intensidad: 0 })).toEqual({ agarre: 1, friccion: 1 });
    expect(multiplicadoresClima({ tipo: 'nieve', intensidad: 0.5 })).toEqual({ agarre: 0.62, friccion: 0.6 });
  });
});

describe('frenada desde 50 km/h (D-118)', () => {
  const v = kmhAMs(50);

  it('la cuenta a paso fijo sigue la fórmula μ·g', () => {
    for (const mu of [0.15, 0.4, 0.6, 0.9]) {
      const d = frenadaIntegradaM(v, mu);
      expect(Math.abs(d / distanciaFrenadaM(v, mu) - 1)).toBeLessThan(0.01);
    }
    expect(distanciaFrenadaM(v, 0)).toBe(Infinity);
    expect(tiempoFrenadaS(v, 0.6)).toBeCloseTo(v / (0.6 * 9.81), 10);
  });

  it('en lluvia 1,0 la frenada sigue el factor ± 5 %', () => {
    const { agarre } = multiplicadoresClima({ tipo: 'lluvia', intensidad: 1 });
    expect(agarre).toBe(0.71);
    for (const muSeco of [AGARRE_SIN_STAT, 0.8, 1.0]) {
      const dSeco = frenadaIntegradaM(v, muSeco);
      const dLluvia = frenadaIntegradaM(v, muSeco * agarre);
      // d ∝ 1/μ: la razón de distancias es 1 / factor.
      const razon = dSeco / dLluvia;
      expect(Math.abs(razon / agarre - 1), `μ seco ${muSeco}`).toBeLessThan(0.05);
      // Y contra la fórmula cerrada con el μ mojado.
      expect(Math.abs(dLluvia / distanciaFrenadaM(v, muSeco * agarre) - 1)).toBeLessThan(0.05);
    }
    // La cifra que verá el jugador con el agarre de siempre (0,6): ≈ 16,4 m seco → ≈ 23,1 m con lluvia 1,0.
    expect(distanciaFrenadaM(v, AGARRE_SIN_STAT)).toBeCloseTo(16.38, 1);
    expect(distanciaFrenadaM(v, AGARRE_SIN_STAT * agarre)).toBeCloseTo(23.07, 1);
  });

  it('en nieve 1,0 también sigue el factor ± 5 %', () => {
    const { agarre } = multiplicadoresClima(NIEVE_EJEMPLO);
    const razon = frenadaIntegradaM(v, AGARRE_SIN_STAT) / frenadaIntegradaM(v, AGARRE_SIN_STAT * agarre);
    expect(Math.abs(razon / agarre - 1)).toBeLessThan(0.05);
  });
});
