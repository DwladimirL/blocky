// Criterio 3 de F6: el par que el tren motriz entrega a un rpm dado es el de la curva a ese rpm; sin mecánica, igual que antes de F6.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE, parACurvaNm } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { calcularTren, planTren } from '../../../src/fisica/tren-motriz';
import { catalogoCon, grafoDe } from '../tren/ayudas';

const def = catalogoCon();
const g = grafoDe({ piezas: [{ uid: 'm', tipo: 'motor-cilindros' }, { uid: 'r', tipo: 'rueda' }], uniones: [['m', 'r', 'x+', 'eje']] });
const omegaDeRpm = (rpm: number) => (rpm * 2 * Math.PI) / 60;
const parA = (config: ConfiguracionMotorCilindros, rpm: number, acelerador = 1, combustible = 1) => {
  const plan = planTren(g, def, { m: config });
  return calcularTren(plan, { acelerador: { m: acelerador }, combustible: { m: combustible }, omegaRueda: new Map([['r', omegaDeRpm(rpm)]]) }).motores[0]!.parMotorNm;
};

describe('tren motriz con la curva del motor', () => {
  for (const [nombre, config] of [['mecánica de referencia', MOTOR_4_CON_MECANICA_EJEMPLO], ['detona fuerte', MOTOR_4_DETONA_EJEMPLO]] as const) {
    it(`${nombre}: en cada punto de la curva el par entregado es el de la curva`, () => {
      const r = calcularMotorCilindros(config);
      for (const p of r.curva!.slice(0, -1)) expect(parA(config, p.rpm)).toBeCloseTo(p.parNm, 6);
    });
  }

  it('entre dos puntos, la recta entre ellos; con medio acelerador o medio combustible, la mitad', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    const [a, b] = [r.curva![10]!, r.curva![11]!];
    const medio = (a.rpm + b.rpm) / 2;
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, medio)).toBeCloseTo((a.parNm + b.parNm) / 2, 6);
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, a.rpm, 0.5)).toBeCloseTo(a.parNm / 2, 6);
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, a.rpm, 1, 0.5)).toBeCloseTo(a.parNm / 2, 6);
  });

  it('parado (por debajo del ralentí) da el par del ralentí; desde las rpm máximas, 0', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, 0)).toBeCloseTo(r.curva![0]!.parNm, 6);
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, r.rpmMax)).toBe(0);
    expect(parA(MOTOR_4_CON_MECANICA_EJEMPLO, r.rpmMax * 1.1)).toBe(0);
  });

  it('sin mecánica, igual que antes de F6: el par máximo sin pasar de P ÷ ω, y 0 desde las rpm máximas', () => {
    const r = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
    for (const rpm of [0, 800, 3000, 6000, 6500, 7400]) {
      const antes = Math.min(r.parMaxNm, (r.potenciaKW * 1000) / Math.max(omegaDeRpm(rpm), 1));
      expect(parA(CONFIGURACION_MOTOR_BASE, rpm)).toBeCloseTo(antes, 9);
      expect(parACurvaNm(r, rpm)).toBeCloseTo(antes, 9);
    }
    expect(parA(CONFIGURACION_MOTOR_BASE, r.rpmMax)).toBe(0);
  });
});
