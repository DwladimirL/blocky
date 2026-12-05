// Criterio 9b de F6 (Wlady 1c, D-63): un motor armado de un cilindro y uno paramétrico con las mismas medidas dan el mismo par máximo (±5 %).
// Dos lecturas: la cifra (las dos salen de `calcularMotorCilindros`) y el par medio que la combustión hace en el cigüeñal, medido con un dinamómetro.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { FORMA_CURVA } from '../../../src/catalogo/motor/mecanica';
import { MOTOR_PARAMETRICO_COMO_PRIMER_MOTOR, primerMotor } from '../../../src/contratos/ejemplos';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { def, dinamometro1D } from './ayudas';

describe('criterio 9b: armado = paramétrico (±5 %)', () => {
  const grafo = primerMotor();
  const [armado] = motoresArmados(grafo, def);
  const parametrico = calcularMotorCilindros(MOTOR_PARAMETRICO_COMO_PRIMER_MOTOR);

  it('la cifra de par máximo del armado es la del paramétrico de 80 × 100 mm con biela de 200 mm', () => {
    const cifra = calcularMotorCilindros(armado!.configuracion);
    console.log(`[9b] par máximo · paramétrico ${parametrico.parMaxNm.toFixed(2)} N·m · armado (cifra) ${cifra.parMaxNm.toFixed(2)} N·m`);
    expect(Math.abs(cifra.parMaxNm / parametrico.parMaxNm - 1)).toBeLessThan(0.05);
    expect(cifra.potenciaKW).toBeCloseTo(parametrico.potenciaKW, 3);
    expect(cifra.consumoLh).toBeCloseTo(parametrico.consumoLh, 3);
  });

  it('el par medio de la combustión en el cigüeñal, en el tramo plano de la curva, es el par máximo del paramétrico', () => {
    const rpm = parametrico.rpmMax * ((FORMA_CURVA.planaDesde + FORMA_CURVA.planaHasta) / 2);
    const d = dinamometro1D(grafo, armado!, rpm);
    console.log(`[9b] dinamómetro a ${d.rpmMedia.toFixed(0)} rpm · par medio de la combustión ${d.parMedioNm.toFixed(2)} N·m · paramétrico ${parametrico.parMaxNm.toFixed(2)} N·m · diferencia ${((d.parMedioNm / parametrico.parMaxNm - 1) * 100).toFixed(2)} %`);
    expect(Math.abs(d.rpmMedia / rpm - 1)).toBeLessThan(0.02);
    expect(Math.abs(d.parMedioNm / parametrico.parMaxNm - 1)).toBeLessThan(0.05);
  });

  it('con medio acelerador, la mitad; a 1000 rpm, lo que dice la curva', () => {
    const medio = dinamometro1D(grafo, armado!, 3500, { acelerador: 0.5 });
    expect(Math.abs(medio.parMedioNm / (parametrico.parMaxNm * 0.5) - 1)).toBeLessThan(0.05);
    const bajo = dinamometro1D(grafo, armado!, 1000);
    const curva = calcularMotorCilindros(armado!.configuracion);
    // Entre los puntos de la curva que rodean 1000 rpm.
    const i = curva.curva!.findIndex((p) => p.rpm >= 1000);
    const [a, b] = [curva.curva![i - 1]!, curva.curva![i]!];
    const esperado = a.parNm + ((b.parNm - a.parNm) * (1000 - a.rpm)) / (b.rpm - a.rpm);
    expect(Math.abs(bajo.parMedioNm / esperado - 1)).toBeLessThan(0.05);
  });
});
