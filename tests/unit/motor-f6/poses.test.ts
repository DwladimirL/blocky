// `posesMotor` (F6, criterio 6): pistón y biela de cada cilindro por ángulo del cigüeñal, con su desfase; la misma cuenta que `cifrasBielaManivela` para λ = r/L.
import { describe, expect, it } from 'vitest';
import { posesMotor } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { desfaseCilindroGrados } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { cifrasBielaManivela } from '../../../src/vehiculo/reconocer-mecanismos';

describe('posesMotor', () => {
  it('cumple la cinemática de cifrasBielaManivela (e = 0): arriba 0, abajo la carrera, y en cada ángulo x = r·cos θ + √(L² − r²·sen² θ)', () => {
    const r = 0.04;
    const L = 0.144;
    const c = cifrasBielaManivela(r, L, 0);
    const poses = Array.from({ length: 720 }, (_, i) => posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, i / 2)[0]!);
    const pistones = poses.map((p) => p.pistonM);
    // Pistón = (r + L) − x: su mínimo es r + L − xMax y su máximo r + L − xMin.
    expect(Math.min(...pistones)).toBeCloseTo(r + L - c.xMax, 9);
    expect(Math.max(...pistones)).toBeCloseTo(r + L - c.xMin, 9);
    expect(Math.max(...pistones) - Math.min(...pistones)).toBeCloseTo(c.carreraM, 9);
    for (const p of poses) {
      const t = (p.anguloCiguenalGrados * Math.PI) / 180;
      expect(r + L - p.pistonM).toBeCloseTo(r * Math.cos(t) + Math.sqrt(L * L - (r * Math.sin(t)) ** 2), 12);
      expect(p.bielaAnguloGrados).toBeCloseTo((Math.asin((r * Math.sin(t)) / L) * 180) / Math.PI, 9);
    }
  });

  it('la biela más inclinada es asin(λ), λ = r ÷ L, a 90°', () => {
    const p = posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 90)[0]!;
    expect(p.bielaAnguloGrados).toBeCloseTo((Math.asin(0.04 / 0.144) * 180) / Math.PI, 9);
  });

  it('cada cilindro va con su desfase de encendido: 4 en línea 0/180/0/180; 6 cilindros 0/120/240', () => {
    const p4 = posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 30);
    expect(p4.map((p) => p.anguloCiguenalGrados)).toEqual([30, 210, 30, 210]);
    expect(p4.map((p) => p.cilindro)).toEqual([0, 1, 2, 3]);
    const seis: ConfiguracionMotorCilindros = { cilindros: [0, 1, 2, 3, 4, 5].map((i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 70, carreraMm: 70 })) };
    const p6 = posesMotor(seis, 0);
    p6.forEach((p, i) => expect(p.anguloCiguenalGrados).toBeCloseTo((360 - desfaseCilindroGrados(i, 6)) % 360, 9));
  });

  it('usa la biela de la mecánica (recortada) y, sin mecánica, la de referencia', () => {
    const corta = posesMotor({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { ...MOTOR_4_CON_MECANICA_EJEMPLO.mecanica!, largoBielaMm: 128 } }, 90)[0]!;
    const muyCorta = posesMotor({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { ...MOTOR_4_CON_MECANICA_EJEMPLO.mecanica!, largoBielaMm: 64 } }, 90)[0]!;
    expect(muyCorta).toEqual(corta);
    const { mecanica: _m, ...sin } = MOTOR_4_CON_MECANICA_EJEMPLO;
    expect(posesMotor(sin, 77)).toEqual(posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 77));
  });

  it('solo los cilindros que entran, y ángulos fuera de 0–360 o no numéricos se llevan a la vuelta', () => {
    expect(posesMotor({ cilindros: [] }, 10)).toEqual([]);
    expect(posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 370)).toEqual(posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 10));
    expect(posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, -90)[0]!.anguloCiguenalGrados).toBeCloseTo(270, 9);
    expect(posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, Number.NaN)[0]!.pistonM).toBeCloseTo(0, 12);
  });
});
