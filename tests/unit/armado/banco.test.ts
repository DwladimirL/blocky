// F6 tanda 3 (D-63, D-47): en el banco, «Mi primer motor» gira solo con combustible; sin combustible o sin acelerador se queda quieto; fuera del banco es rígido.
// Necesita el enganche de la combustión en `src/fisica/simulacion.ts` (parche de la entrega BL-T6-ARMADO, territorio de BL-T6-BANCO): hasta que entre, se salta.
import { beforeAll, describe, expect, it } from 'vitest';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { RPM_TOPE_BANCO_ARMADO } from '../../../src/fisica/combustion';
import { BANCO } from '../../../src/mundo/escenarios';
import { iniciarRapier, Mesa, suelo } from '../actuadores/ayudas';

const enganchada = 'aplicarCombustion' in SimulacionVehiculo.prototype;
const lectura = (m: Mesa) => m.ultimo.telemetria.ejesBanco?.find((e) => e.uid === 'k1');

describe.skipIf(!enganchada)('motor armado en el banco (con el enganche en simulacion.ts)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('con acelerador y combustible arranca y gira solo; el pistón recorre la carrera (±5 %); probar no toca el grafo (D-11)', () => {
    const g = primerMotor();
    const antes = JSON.stringify(g);
    const m = new Mesa(g, BANCO);
    m.correr(30);
    m.correr(60, {}, 1);
    let min = Infinity;
    let max = -Infinity;
    let rpmMin = Infinity;
    m.correr(120, {}, 1, () => {
      const y = m.cuerpoDe('p1').posicion[1]! - m.cuerpoDe('b1').posicion[1]!;
      min = Math.min(min, y);
      max = Math.max(max, y);
      rpmMin = Math.min(rpmMin, lectura(m)!.rpm);
    });
    console.log(`[armado] banco: giro mínimo ${rpmMin.toFixed(0)} rpm (tope ${RPM_TOPE_BANCO_ARMADO}) · carrera medida ${(max - min).toFixed(4)} m (0,1 m)`);
    expect(rpmMin).toBeGreaterThan(150);
    expect(Math.abs(max - min - 0.1)).toBeLessThan(0.005);
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });

  it('sin combustible o sin acelerador no arranca', () => {
    for (const [g, acelerar] of [[primerMotor({ sinTanque: true }), 1], [primerMotor(), 0]] as const) {
      const m = new Mesa(g, BANCO);
      m.correr(120, {}, acelerar);
      expect(lectura(m)!.rpm).toBeLessThan(5);
      m.liberar();
    }
  });

  it('fuera del banco el mecanismo es rígido y la combustión no empuja (D-47)', () => {
    const m = new Mesa(primerMotor(), suelo());
    expect(m.sim.cuerpoDe('p1')).toBe(m.sim.cuerpoDe('b1'));
    m.correr(60, {}, 1);
    expect(m.ultimo.telemetria.ejesBanco).toBeUndefined();
    m.liberar();
  });
});
