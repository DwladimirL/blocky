// Cifras nuevas del motor por dentro (RD-10: unidad y qué las sube o baja; «—» con motivo) y costo medido en Node (criterio 16).
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE, posesMotor } from '../../../src/catalogo/motor';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { CLAVES_MECANICA_MOTOR, cifrasMecanicaMotor } from '../../../src/stats/mecanica-motor';

describe('cifras del motor por dentro', () => {
  it('cada cifra lleva unidad y qué la sube o la baja', () => {
    const h = cifrasMecanicaMotor(MOTOR_4_CON_MECANICA_EJEMPLO);
    for (const k of CLAVES_MECANICA_MOTOR) {
      expect(h[k].unidad).not.toBe('');
      expect(h[k].queLaMueve).toMatch(/[Ss]ube/);
      expect(h[k].queLaMueve).toMatch(/[Bb]aja/);
      expect(h[k].valor).not.toBeNull();
    }
    expect(h.riesgoDetonacion.valor).toBe(0);
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    expect(h.gastoPorKWh.valor).toBeCloseTo(r.consumoLh / r.potenciaKW, 9);
  });

  it('el motor que detona fuerte pasa de 100 % de riesgo y trae su detonación para pintarlo', () => {
    const h = cifrasMecanicaMotor(MOTOR_4_DETONA_EJEMPLO);
    expect(h.riesgoDetonacion.valor!).toBeGreaterThanOrEqual(100);
    expect(h.detonacion?.nivel).toBe('fuerte');
  });

  it('sin mecánica o sin cilindros sale «—» con su motivo, nunca 0', () => {
    for (const config of [CONFIGURACION_MOTOR_BASE, { cilindros: [], mecanica: MOTOR_4_CON_MECANICA_EJEMPLO.mecanica }]) {
      const h = cifrasMecanicaMotor(config);
      for (const k of CLAVES_MECANICA_MOTOR) {
        expect(h[k].valor).toBeNull();
        expect(h[k].motivo).toBeTruthy();
      }
    }
  });
});

describe('costo en Node (criterio 16)', () => {
  const medir = (n: number, f: () => unknown) => {
    for (let i = 0; i < 200; i++) f();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) f();
    return (performance.now() - t0) / n;
  };
  it('calcularMotorCilindros con curva y posesMotor de 4 cilindros quedan muy por debajo de 1 ms', () => {
    const calc = medir(5000, () => calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO));
    let a = 0;
    const poses = medir(20000, () => posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, (a += 7)));
    console.log(`costo: calcularMotorCilindros con curva ${(calc * 1000).toFixed(1)} µs · posesMotor 4 cilindros ${(poses * 1000).toFixed(1)} µs`);
    expect(calc).toBeLessThan(1);
    expect(poses).toBeLessThan(1);
  });
});
