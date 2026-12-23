// F6 tanda 3 (D-63, D-47): en el banco, «Mi primer motor» gira solo con combustible; sin combustible o sin acelerador se queda quieto; fuera del banco es rígido.
// Desde D-150 (F17) su cigüeñal, que no mueve nada más, va por fórmula: sin el tope de 300 rpm y sin cuerpos propios; la pose de cada pieza sale del ángulo.
import { beforeAll, describe, expect, it } from 'vitest';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { RPM_TOPE_BANCO_ARMADO } from '../../../src/fisica/combustion';
import { BANCO } from '../../../src/mundo/escenarios';
import { cinematicasDeMotores, posesDePartes } from '../../../src/manejo/motor-armado';
import { def, iniciarRapier, Mesa, suelo } from '../actuadores/ayudas';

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
    const c = cinematicasDeMotores(g, def)[0]!;
    m.correr(30);
    m.correr(60, {}, 1);
    let min = Infinity;
    let max = -Infinity;
    let rpmMin = Infinity;
    m.correr(120, {}, 1, () => {
      const y = posesDePartes(c, m.sim.anguloArmado('k1', 1))[2]!.posicion.y;
      min = Math.min(min, y);
      max = Math.max(max, y);
      rpmMin = Math.min(rpmMin, lectura(m)!.rpm);
    });
    console.log(`[armado] banco: giro mínimo ${rpmMin.toFixed(0)} rpm (tope ${RPM_TOPE_BANCO_ARMADO}) · carrera medida ${(max - min).toFixed(4)} m (0,1 m)`);
    expect(rpmMin).toBeGreaterThan(RPM_TOPE_BANCO_ARMADO);
    expect(m.sim.cuerpoDe('p1')).toBe(m.sim.cuerpoDe('b1'));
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

// BL-T6-CIERRE (BL-F6-VIVO hallazgo 3): girando en el banco, «Mi primer motor» da par y potencia (no 0,0 N·m / 0,00 kW) en lo que lee el banco y en el HUD.
describe.skipIf(!enganchada)('cifras del motor armado en el banco', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('el par y la potencia leídos no son 0 mientras gira, y la potencia es par × giro', () => {
    const m = new Mesa(primerMotor(), BANCO);
    m.correr(30);
    // Mientras sube: sin carga y ya en su giro máximo, el par de un eje de banco cae a 0, igual que en el motor de cilindros de catálogo.
    let parMin = Infinity;
    let l = lectura(m)!;
    for (let i = 0; i < 180 && !(l.rpm > 3000); i++) {
      m.paso({}, 1);
      l = lectura(m)!;
      if (l.rpm > 150) parMin = Math.min(parMin, l.parNm);
    }
    console.log(`[armado] banco: ${l.rpm.toFixed(0)} rpm · par leído ${l.parNm.toFixed(2)} N·m (mínimo ${parMin.toFixed(2)}) · ${l.potenciaKW.toFixed(3)} kW`);
    expect(l.rpm).toBeGreaterThan(3000);
    expect(parMin).toBeGreaterThan(0.2);
    expect(l.potenciaKW).toBeCloseTo((l.parNm * l.rpm * 2 * Math.PI) / 60 / 1000, 6);
    m.liberar();
  });
});
