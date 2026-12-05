// BL-T6-T3-CIERRE · el vehículo cuenta con el motor armado a mano (D-47, D-63): el tren motriz y la hoja suman un motor por cada `motoresArmados`.
// Prueba: un carro con «Mi primer motor» encima (sin otro motor) avanza, y su hoja da el par máximo del armado.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor/calculo';
import { CARRO_EJEMPLO, MOTOR_PARAMETRICO_COMO_PRIMER_MOTOR, primerMotor } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { planTren } from '../../../src/fisica/tren-motriz';
import { cifrasMotor } from '../../../src/stats/motor';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { Banco, def, iniciarRapier } from '../tren/ayudas';

const ALTO_M = 0.5;
const subir = (v: Vec3): Vec3 => [v[0], v[1] + ALTO_M, v[2]];

/** El carro de ejemplo sin su motor eléctrico ni su batería, con «Mi primer motor» (uids con «a») fijo sobre el chasis. */
function carroConMotorArmado(): GrafoVehiculo {
  const motor = primerMotor();
  const pref = (uid: string) => `a${uid}`;
  const piezas = motor.piezas.map((p) => ({ ...p, uid: pref(p.uid), posicion: subir(p.posicion) }));
  const uniones: Union[] = motor.uniones.map((u) => ({
    ...u,
    uid: pref(u.uid),
    a: { ...u.a, pieza: pref(u.a.pieza) },
    b: { ...u.b, pieza: pref(u.b.pieza) },
    ...('ancla' in u && u.ancla ? { ancla: subir(u.ancla) } : {}),
  })) as Union[];
  const carro = CARRO_EJEMPLO;
  return {
    nombre: 'Carro con motor armado',
    piezas: [...carro.piezas.filter((p) => p.uid !== 'm1' && p.uid !== 'e1'), ...piezas],
    uniones: [
      ...carro.uniones.filter((u) => u.a.pieza !== 'm1' && u.b.pieza !== 'm1' && u.a.pieza !== 'e1' && u.b.pieza !== 'e1'),
      ...uniones,
      { uid: 'ufijo', tipo: 'fija', a: { pieza: 'b3', punto: 'y+' }, b: { pieza: 'ab1', punto: 'y-' } },
    ],
    cables: motor.cables.map((c) => ({ uid: pref(c.uid), desde: pref(c.desde), hasta: pref(c.hasta) })),
    controles: [...carro.controles.filter((c) => c.pieza !== 'm1'), ...motor.controles.map((c) => ({ ...c, pieza: pref(c.pieza) }))],
  };
}

describe('el vehículo cuenta con el motor armado (D-47)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se reconoce sobre el carro y la hoja da su par máximo (el del paramétrico equivalente)', () => {
    const g = carroConMotorArmado();
    const armados = motoresArmados(g, def);
    expect(armados).toHaveLength(1);
    const esperado = calcularMotorCilindros(MOTOR_PARAMETRICO_COMO_PRIMER_MOTOR).parMaxNm;
    const hoja = cifrasMotor(g, def);
    console.log(`[cierre-f6-t3] hoja del carro con motor armado: par máx. ${hoja.parMotor.valor?.toFixed(2)} ${hoja.parMotor.unidad} (paramétrico ${esperado.toFixed(2)})`);
    expect(hoja.parMotor.valor).not.toBeNull();
    expect(Math.abs(hoja.parMotor.valor! - esperado) / esperado).toBeLessThan(0.01);
    expect(hoja.parMotor.unidad).toBe('N·m');
    expect(hoja.parMotor.queLaMueve.length).toBeGreaterThan(0);
  });

  it('el tren motriz lo cuenta: un motor armado en el montón común, con uid de su primer cilindro', () => {
    const plan = planTren(carroConMotorArmado(), def);
    expect(plan.motores).toHaveLength(1);
    expect(plan.motores[0]).toMatchObject({ uid: 'ak1', modo: 'implicito', armado: true });
    expect(plan.motores[0]!.resultado.parMaxNm).toBeGreaterThan(0);
  });

  it('sin motor armado, nada cambia: el carro de ejemplo no gana motores de cilindros', () => {
    expect(planTren(CARRO_EJEMPLO, def).motores).toHaveLength(0);
    expect(cifrasMotor(CARRO_EJEMPLO, def).parMotor.valor).toBeNull();
  });

  it('un carro con motor armado avanza con el acelerador y probar no toca el grafo (D-11)', () => {
    const g = carroConMotorArmado();
    const antes = JSON.stringify(g);
    const b = new Banco(g);
    b.correr(30, {});
    const z0 = b.ultimo.telemetria.velocidadKmh;
    b.correr(180, { acelerar: 1 });
    const v = b.ultimo.telemetria.velocidadKmh;
    console.log(`[cierre-f6-t3] carro con motor armado: ${v.toFixed(1)} km/h tras 3 s a pleno (antes ${z0.toFixed(1)})`);
    expect(v).toBeGreaterThan(3);
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('sin acelerador se queda quieto', () => {
    const b = new Banco(carroConMotorArmado());
    b.correr(180, {});
    expect(b.ultimo.telemetria.velocidadKmh).toBeLessThan(1);
  });
});
