// Criterio 5 de F6 (BL-T6-BANCO): el dinamómetro del banco mide la curva del motor anclado con un freno variable; la medida y la calculada difieren menos de 5 %.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { motorEnBanco } from '../../../src/editor/motor';
import { BarridoDinamometro, compararCurvas, Dinamometro, EjeMotorBanco, rpmsDelBarrido } from '../../../src/fisica/dinamometro';
import { BancoMotor, DT, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

function barrerSolo(config = MOTOR_4_CON_MECANICA_EJEMPLO) {
  const r = calcularMotorCilindros(config);
  const eje = new EjeMotorBanco('m', r);
  const d = new Dinamometro(eje);
  const b = new BarridoDinamometro(r);
  let t = 0;
  while (!b.terminado && t < 120) {
    const c = b.paso(DT, eje.rpm, d.curvaMedida());
    eje.avanzar(DT, { acelerador: 1, combustible: 1, cargaNm: c });
    d.registrar(DT, 1);
    t += DT;
  }
  return { r, medida: d.curvaMedida(), t };
}

describe('dinamómetro (eje del motor solo)', () => {
  it('el barrido mide cada rpm de curvaEnPasos y difiere menos de 5 % de parACurvaNm en cada punto', () => {
    const { r, medida, t } = barrerSolo();
    expect(medida.map((p) => p.rpm)).toEqual(rpmsDelBarrido(r));
    expect(medida.length).toBe(13);
    const c = compararCurvas(r, medida);
    for (const p of c.puntos) expect(p.diferenciaPct).toBeLessThan(5);
    expect(c.maxPct!).toBeLessThan(5);
    expect(t).toBeLessThan(30);
    // Cifras del criterio 5 para la entrega.
    console.log(`criterio 5: ${c.puntos.map((p) => `${p.rpm} rpm ${p.medidoNm.toFixed(1)} vs ${p.calculadoNm.toFixed(1)} N·m (${p.diferenciaPct.toFixed(2)} %)`).join('; ')} · máx. ${c.maxPct!.toFixed(2)} % a ${c.rpmMax} rpm · ${t.toFixed(1)} s`);
  });

  it('también con el motor que detona fuerte (curva más baja), menos de 5 %', () => {
    const { r, medida } = barrerSolo(MOTOR_4_DETONA_EJEMPLO);
    expect(medida.length).toBe(rpmsDelBarrido(r).length);
    expect(compararCurvas(r, medida).maxPct!).toBeLessThan(5);
  });

  it('carga mayor que el par: el motor se para y no gira hacia atrás (DN4)', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    const eje = new EjeMotorBanco('m', r);
    for (let i = 0; i < 120; i++) eje.avanzar(DT, { acelerador: 1, combustible: 1 });
    expect(eje.rpm).toBeGreaterThan(1000);
    for (let i = 0; i < 600; i++) eje.avanzar(DT, { acelerador: 1, combustible: 1, cargaNm: 2 * r.parMaxNm });
    expect(eje.rpm).toBe(0);
    expect(eje.parFrenoNm).toBeLessThanOrEqual(eje.parMotorNm);
  });

  it('sin combustible no da par ni mide puntos', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    const eje = new EjeMotorBanco('m', r);
    const d = new Dinamometro(eje);
    const b = new BarridoDinamometro(r);
    for (let i = 0; i < 600; i++) {
      eje.avanzar(DT, { acelerador: 1, combustible: 0, cargaNm: b.paso(DT, eje.rpm, d.curvaMedida()) });
      d.registrar(DT, 0);
    }
    expect(eje.rpm).toBe(0);
    expect(d.curvaMedida()).toEqual([]);
  });
});

describe('dinamómetro en la simulación del banco', () => {
  it('motor anclado: el acelerador lo hace girar, llena ejesBanco y rpmMotor; quieto con 0', () => {
    const b = new BancoMotor(motorEnBanco());
    let r = b.correr(60, 0);
    expect(r.telemetria.rpmMotor ?? 0).toBe(0);
    r = b.correr(120, 0.6);
    expect(r.telemetria.rpmMotor!).toBeGreaterThan(1000);
    const eje = r.telemetria.ejesBanco!.find((e) => e.uid === 'motor')!;
    expect(eje.parNm).toBeGreaterThan(0);
    expect(b.sim.motoresBanco()[0]!.anguloGrados).toBeGreaterThan(0);
  });

  it('barrido en la física: Telemetria.dinamometro trae la curva medida, a menos de 5 % de la calculada', () => {
    const b = new BancoMotor(motorEnBanco());
    b.mando.fijarFreno('barrido');
    for (let i = 0; i < 60 * 40 && b.mando.estadoFreno.freno === 'barrido'; i++) b.correr(1, 0);
    const d = b.ultimo.telemetria.dinamometro!;
    expect(d.uid).toBe('motor');
    expect(d.curvaMedida.length).toBe(13);
    expect(compararCurvas(b.mando.resultado, d.curvaMedida).maxPct!).toBeLessThan(5);
  });

  it('freno a mano: con carga, el motor baja de rpm hasta que su par la iguala; la telemetría dice la carga', () => {
    const b = new BancoMotor(motorEnBanco());
    b.correr(120, 1);
    const libre = b.ultimo.telemetria.rpmMotor!;
    b.mando.fijarCargaMano(150);
    b.correr(240, 1);
    const d = b.ultimo.telemetria.dinamometro!;
    expect(d.cargaNm).toBe(150);
    expect(d.rpm).toBeLessThan(libre);
  });

  it('sin combustible: curva medida vacía y el motor en sinCombustible (DN5)', () => {
    const b = new BancoMotor(motorEnBanco(), { litros: { tanque: 0 } });
    b.mando.fijarFreno('barrido');
    b.correr(300, 0);
    const t = b.ultimo.telemetria;
    expect(t.dinamometro!.curvaMedida).toEqual([]);
    expect(t.sinCombustible).toContain('motor');
  });

  it('fuera del banco el motor no se simula por dentro', async () => {
    const { SimulacionVehiculo } = await import('../../../src/fisica/simulacion');
    const { SUELO_CON_RAMPA } = await import('../../../src/mundo/escenarios');
    const { def } = await import('./ayudas');
    const s = new SimulacionVehiculo(motorEnBanco(), def, SUELO_CON_RAMPA);
    expect(s.motoresBanco()).toEqual([]);
  });
});
