// F13 · BL-T13-CONTRATOS: `EstadoClima`, la tabla de factores y `FactorClima` (D-115, D-120).
import { describe, expect, it } from 'vitest';
import type { TablaFactoresClima } from '../../../src/contratos/clima';
import {
  CLIMA_SECO,
  climaBienFormado,
  factorClima,
  filaFactorClimaBienFormada,
  multiplicadorDe,
  SESION_CLIMA_INICIAL,
  TABLA_FACTORES_CLIMA_SIN_CIFRAS,
  OLEAJE_CALMA,
} from '../../../src/contratos/clima';
import { LLUVIA_07_EJEMPLO, NIEVE_EJEMPLO } from '../../../src/contratos/ejemplos/f13';

const TABLA_PRUEBA: TablaFactoresClima = {
  lluvia: { agarreRueda: 0.6, friccionSuelo: 0.7, fuente: 'cifra de prueba' },
  nieve: { agarreRueda: 0.3, friccionSuelo: null, fuente: 'cifra de prueba', motivo: 'sin cifra de fricción en nieve' },
};

describe('clima (D-115)', () => {
  it('climaBienFormado: buenos y malos', () => {
    for (const c of [CLIMA_SECO, LLUVIA_07_EJEMPLO, NIEVE_EJEMPLO, { tipo: 'lluvia', intensidad: 0 }]) expect(climaBienFormado(c)).toEqual({ ok: true });
    expect(climaBienFormado({ tipo: 'granizo', intensidad: 0.5 })).toMatchObject({ ok: false });
    expect(climaBienFormado({ tipo: 'lluvia', intensidad: 1.2 })).toMatchObject({ ok: false });
    expect(climaBienFormado({ tipo: 'lluvia', intensidad: -0.1 })).toMatchObject({ ok: false });
    expect(climaBienFormado({ tipo: 'nieve' })).toMatchObject({ ok: false });
    expect(climaBienFormado(null)).toMatchObject({ ok: false });
  });
  it('la sesión empieza seca y en calma, y el clima no se guarda en escenarios (D-120)', () => {
    expect(SESION_CLIMA_INICIAL).toEqual({ clima: CLIMA_SECO, oleaje: OLEAJE_CALMA });
  });
  it('seco multiplica por 1 con fuente', () => {
    const f = factorClima(CLIMA_SECO);
    expect(f.agarre.valor).toBe(1);
    expect(f.friccion.valor).toBe(1);
    expect(f.agarre.unidad).toBe('×');
    expect(f.agarre.queLaMueve).toBeTruthy();
  });
  it('sin cifras todavía: «—» con motivo y la física multiplica por 1 (TODO(spec) de BL-T13-CLIMA)', () => {
    const f = factorClima(LLUVIA_07_EJEMPLO);
    expect(f.agarre.valor).toBeNull();
    expect(f.agarre.motivo).toMatch(/BL-T13-CLIMA/);
    expect(multiplicadorDe(f.agarre)).toBe(1);
    expect(f.fuente).toBeNull();
    expect(filaFactorClimaBienFormada(TABLA_FACTORES_CLIMA_SIN_CIFRAS.lluvia)).toEqual({ ok: true });
    expect(filaFactorClimaBienFormada(TABLA_FACTORES_CLIMA_SIN_CIFRAS.nieve)).toEqual({ ok: true });
  });
  it('con cifras, interpola de 1 al de intensidad 1 según la intensidad', () => {
    const f = factorClima(LLUVIA_07_EJEMPLO, TABLA_PRUEBA);
    expect(f.agarre.valor).toBeCloseTo(1 + (0.6 - 1) * 0.7, 10);
    expect(f.friccion.valor).toBeCloseTo(0.79, 10);
    expect(f.fuente).toBe('cifra de prueba');
    expect(factorClima({ tipo: 'lluvia', intensidad: 1 }, TABLA_PRUEBA).agarre.valor).toBeCloseTo(0.6, 10);
    expect(factorClima({ tipo: 'lluvia', intensidad: 0 }, TABLA_PRUEBA).agarre.valor).toBe(1);
    const n = factorClima(NIEVE_EJEMPLO, TABLA_PRUEBA);
    expect(n.agarre.valor).toBeCloseTo(0.3, 10);
    expect(n.friccion.valor).toBeNull();
    expect(n.friccion.motivo).toBe('sin cifra de fricción en nieve');
  });
  it('filas malas: fuera de 0 a 1, cifra sin fuente, falta sin motivo', () => {
    expect(filaFactorClimaBienFormada({ agarreRueda: 1.4, friccionSuelo: 0.5, fuente: 'x' })).toMatchObject({ ok: false });
    expect(filaFactorClimaBienFormada({ agarreRueda: 0, friccionSuelo: 0.5, fuente: 'x' })).toMatchObject({ ok: false });
    expect(filaFactorClimaBienFormada({ agarreRueda: 0.6, friccionSuelo: 0.5, fuente: null })).toMatchObject({ ok: false, motivo: 'cifra sin fuente' });
    expect(filaFactorClimaBienFormada({ agarreRueda: 0.6, friccionSuelo: null, fuente: 'x' })).toMatchObject({ ok: false });
    expect(filaFactorClimaBienFormada(TABLA_PRUEBA.lluvia)).toEqual({ ok: true });
    expect(filaFactorClimaBienFormada(TABLA_PRUEBA.nieve)).toEqual({ ok: true });
  });
});
