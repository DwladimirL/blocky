// BL-T17-HOJA (D-154): fuera del banco, un motor armado a mano pide su tanque igual que `motor-cilindros`: con combustible empuja y gasta; sin tanque, sin cable o vacío, no.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { accionesVacias } from '../../../src/contratos/entrada';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { diagnosticarPrueba } from '../../../src/diagnostico/diagnostico';
import { litrosIniciales, motoresQueQueman, repartirCombustible } from '../../../src/energia/combustible';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { BANCO } from '../../../src/mundo/escenarios';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { motoresConCombustible } from '../../../src/stats/tren';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { dosCilindros } from '../armado/ayudas';
import { carroArmado, carroSinMotor, conMotor, conMotorDeCatalogo, conTanqueDe, correr, def, PASO_S } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const combustibleHUD = (r: ReturnType<typeof correr>) => r.sesion.cifrasHUD(60).find((c) => c.nombre === 'Combustible');

describe('los tres casos, 10 s a fondo con SesionPrueba', () => {
  it('con tanque y cable: anda, y gasta lo que dice la hoja a pleno', () => {
    const g = carroArmado('con');
    const antes = JSON.stringify(g);
    const r = correr(g, 10);
    console.log(`[BL-T17-HOJA] con tanque: ${r.kmh.toFixed(1)} km/h, ${r.gastoL.toFixed(4)} L en 10 s`);
    expect(r.kmh).toBeGreaterThan(10);
    expect(r.gastoL).toBeCloseTo((calcularHojaCarro(g, def).consumoMotor.valor! * 10) / 3600, 6);
    expect(r.sesion.telemetria.sinCombustible ?? []).toEqual([]);
    expect(combustibleHUD(r)).toMatchObject({ unidad: 'L', valor: 60 - r.gastoL });
    expect(JSON.stringify(g)).toBe(antes);
  });

  it.each(['sin-tanque', 'sin-cable'] as const)('%s: no empuja, no gasta y dice por qué', (caso) => {
    const g = carroArmado(caso);
    const r = correr(g, 10);
    console.log(`[BL-T17-HOJA] ${caso}: ${r.kmh.toFixed(2)} km/h, ${r.gastoL} L en 10 s`);
    expect(r.kmh).toBeLessThan(1);
    expect(r.gastoL).toBe(0);
    expect(r.sesion.telemetria.sinCombustible).toEqual(['ak1']);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: r.sesion.telemetria, hoja: calcularHojaCarro(g, def), acelerador: 1, tiempoMs: 10000 });
    expect(d.causantes.some((c) => c.uid === 'ak1' && /sin combustible/.test(c.motivo))).toBe(true);
    if (caso === 'sin-tanque') expect(combustibleHUD(r)).toMatchObject({ valor: null, motivo: 'el vehículo no tiene tanque de combustible' });
  });

  it('el tanque se vacía a medio camino: deja de empujar y se frena; reiniciar lo llena', () => {
    const g = carroArmado('con');
    // A pleno gasta la capacidad en unos 4 s.
    const capacidadL = (calcularHojaCarro(g, def).consumoMotor.valor! * 4) / 3600;
    const kmh: number[] = [];
    const r = correr(g, 12, { buscar: conTanqueDe(capacidadL), cadaPaso: (s) => kmh.push(s.telemetria.velocidadKmh) });
    const en = (s: number) => kmh[Math.round(s / PASO_S) - 1]!;
    expect(en(4)).toBeGreaterThan(en(2));
    expect(en(12)).toBeLessThan(en(4));
    expect(r.gastoL).toBeCloseTo(capacidadL, 9);
    expect(r.sesion.telemetria.sinCombustible).toEqual(['ak1']);
    expect(combustibleHUD(r)!.valor).toBe(0);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    r.sesion.fijarAcciones(a);
    r.sesion.avanzar(PASO_S);
    expect(r.sesion.balanceCombustible.litrosTotal).toBeGreaterThan(capacidadL * 0.99);
  });
});

describe('repartirCombustible con motores armados', () => {
  it('motoresQueQueman da los de catálogo y los armados, con el uid de su primer cilindro', () => {
    const g = conMotorDeCatalogo(conMotor(carroSinMotor(), dosCilindros()), 'at1');
    expect(motoresQueQueman(g, def).map((m) => [m.uid, m.entradas, m.armado])).toEqual([
      ['mc', ['mc'], false],
      ['ak1', ['ak1', 'ak2'], true],
    ]);
  });

  it('armado y de catálogo en el mismo tanque: gastan la suma, y si no alcanza reciben la misma fracción', () => {
    const g = conMotorDeCatalogo(carroArmado('con'), 'at1');
    const cargas = { ak1: 1, mc: 1 };
    const pleno = motoresQueQueman(g, def).reduce((s, m) => s + m.resultado.consumoLh, 0);
    const lleno = repartirCombustible(g, def, litrosIniciales(g, def), 60, { cargas });
    expect(lleno.fracciones).toEqual({ mc: 1, ak1: 1 });
    expect(60 - lleno.litros.at1!).toBeCloseTo(pleno / 60, 9);
    const poco = repartirCombustible(g, def, { at1: pleno / 120 }, 60, { cargas });
    expect(poco.fracciones.mc).toBeCloseTo(0.5, 9);
    expect(poco.fracciones.ak1).toBeCloseTo(0.5, 9);
    expect(poco.litros.at1).toBeCloseTo(0, 9);
  });

  it('cilindros con cables a tanques distintos: el motor toma de los dos, y otro motor no toma de un tanque que no tiene cableado', () => {
    const g = conMotorDeCatalogo(conMotor(carroSinMotor(), dosCilindros()), null);
    g.piezas.push({ ...g.piezas.find((p) => p.uid === 'at1')!, uid: 't2' });
    // ak1 con el tanque at1, ak2 y el de catálogo con t2.
    const cableado = { ...g, cables: [{ uid: 'x1', desde: 'at1', hasta: 'ak1' }, { uid: 'x2', desde: 't2', hasta: 'ak2' }, { uid: 'x3', desde: 't2', hasta: 'mc' }] };
    const r = repartirCombustible(cableado, def, { at1: 10, t2: 0 }, 1, { cargas: { ak1: 1, mc: 1 } });
    expect(r.fracciones).toEqual({ mc: 0, ak1: 1 });
    expect(r.balance.sinCombustible).toEqual(['mc']);
    expect([...motoresConCombustible(cableado, def, { at1: 10, t2: 0 })]).toEqual(['ak1']);
    const los2 = repartirCombustible(cableado, def, { at1: 10, t2: 10 }, 1, { cargas: { ak1: 1, mc: 0 } });
    expect(los2.litros.at1!).toBeLessThan(10);
    expect(los2.litros.t2!).toBeLessThan(10);
  });
});

describe('en el banco, «Mi primer motor»', () => {
  it('gira con combustible hasta las rpm de su hoja, sin el tope de 300 (D-150), y el HUD no gana cifras', () => {
    let mayor = 0;
    const r = correr(primerMotor(), 8, { escenario: BANCO, cadaPaso: (s) => (mayor = Math.max(mayor, s.telemetria.rpmMotor ?? 0)) });
    console.log(`[BL-T17-HOJA] banco: ${r.sesion.telemetria.rpmMotor?.toFixed(0)} rpm (máx. ${mayor.toFixed(0)})`);
    const { rpmMax } = calcularMotorCilindros(motoresArmados(primerMotor(), def)[0]!.configuracion);
    expect(mayor).toBeGreaterThan(rpmMax * 0.95);
    expect(mayor).toBeLessThan(rpmMax * 1.05);
    expect(combustibleHUD(r)).toBeUndefined();
  });

  it('sin tanque no arranca', () => {
    const r = correr(primerMotor({ sinTanque: true }), 4, { escenario: BANCO });
    expect(r.sesion.telemetria.rpmMotor ?? 0).toBeLessThan(30);
  });
});
