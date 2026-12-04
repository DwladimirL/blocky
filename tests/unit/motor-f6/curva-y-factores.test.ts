// `mecanica-motor` (D-47, F6 criterio 3): de los cuatro parámetros salen la curva, el par, las rpm y el consumo; la mecánica de referencia da las cifras de antes.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros, MecanicaMotor } from '../../../src/contratos/catalogo';
import { mecanicaPorDefecto, potenciaDeParKW, PUNTOS_CURVA_MOTOR, rpmDePuntoCurva } from '../../../src/contratos/catalogo';
import { CIFRAS_MOTOR_4_ANTES_F6, CURVA_MOTOR_4_A_MANO, MOTOR_4_CON_MECANICA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';

const conMecanica = (cambio: Partial<MecanicaMotor>, base: ConfiguracionMotorCilindros = MOTOR_4_CON_MECANICA_EJEMPLO) =>
  calcularMotorCilindros({ ...base, mecanica: { ...(base.mecanica ?? mecanicaPorDefecto(base)), ...cambio } });
const cerca = (a: number, b: number, tol = 0.01) => expect(Math.abs(a - b) / Math.abs(b)).toBeLessThanOrEqual(tol);

/** Un V6 de carrera larga (90 × 100 mm, bancadas a ±45°): otra carrera, otra biela de referencia. */
const V6: ConfiguracionMotorCilindros = {
  material: 'acero',
  cilindros: [0, 1, 2, 3, 4, 5].map((i) => ({ posicionMm: 120 + Math.floor(i / 2) * 130 + (i % 2) * 60, anguloBancadaGrados: i % 2 ? 45 : -45, diametroMm: 90, carreraMm: 100 })),
};

describe('mecanica-motor: la referencia da las cifras de antes (±1 %)', () => {
  for (const [nombre, config] of [['4 en línea del catálogo', CONFIGURACION_MOTOR_BASE], ['V6 de carrera larga', V6]] as const) {
    it(`${nombre}: sin mecánica y con mecanicaPorDefecto, mismo par, potencia, rpm y consumo`, () => {
      const antes = calcularMotorCilindros(config);
      const ahora = calcularMotorCilindros({ ...config, mecanica: mecanicaPorDefecto(config) });
      expect(antes.curva).toBeUndefined();
      expect(antes.detonacion).toBeUndefined();
      for (const k of ['parMaxNm', 'potenciaKW', 'rpmMax', 'consumoLh', 'consumoRalentiLh', 'masaKg', 'cilindradaCm3'] as const) cerca(ahora[k], antes[k]);
      expect(ahora.detonacion?.nivel).toBe('ninguna');
      expect(ahora.avisos).toEqual([]);
    });
  }

  it('el motor del ejemplo da las cifras de antes de F6', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    cerca(r.parMaxNm, CIFRAS_MOTOR_4_ANTES_F6.parMaxNm);
    cerca(r.potenciaKW, CIFRAS_MOTOR_4_ANTES_F6.potenciaKW);
    cerca(r.rpmMax, CIFRAS_MOTOR_4_ANTES_F6.rpmMax);
  });
});

describe('mecanica-motor: la curva', () => {
  it('lleva 13 puntos en las rpm de rpmDePuntoCurva, con la potencia del par, sin pasar del par máximo ni de la potencia', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    expect(r.curva).toHaveLength(PUNTOS_CURVA_MOTOR);
    r.curva!.forEach((p, i) => {
      expect(p.rpm).toBeCloseTo(rpmDePuntoCurva(i, r.rpmMax), 9);
      expect(p.potenciaKW).toBeCloseTo(potenciaDeParKW(p.parNm, p.rpm), 9);
      expect(p.parNm).toBeLessThanOrEqual(r.parMaxNm + 1e-9);
      expect(p.potenciaKW).toBeLessThanOrEqual(r.potenciaKW + 1e-9);
    });
  });

  it('coincide con la curva calculada a mano en sus 3 puntos (±1 %)', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    for (const esperado of CURVA_MOTOR_4_A_MANO) {
      const p = r.curva!.find((x) => Math.abs(x.rpm - esperado.rpm) < 1)!;
      expect(p).toBeDefined();
      cerca(p.parNm, esperado.parNm);
      cerca(p.potenciaKW, esperado.potenciaKW);
    }
  });

  it('un motor sin cilindros con mecánica da la curva vacía y el motivo', () => {
    const r = calcularMotorCilindros({ cilindros: [], mecanica: mecanicaPorDefecto({ cilindros: [] }) });
    expect(r.curva).toEqual([]);
    expect(r.motivoSinPar).toBeTruthy();
  });
});

describe('mecanica-motor: qué sube y qué baja cada parámetro', () => {
  const ref = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);

  it('compresión: más compresión, más par (hasta que detona); menos, menos par; el consumo no cambia', () => {
    const c11 = conMecanica({ compresion: 11 });
    const c6 = conMecanica({ compresion: 6 });
    expect(c11.parMaxNm).toBeGreaterThan(ref.parMaxNm);
    expect(c6.parMaxNm).toBeLessThan(ref.parMaxNm);
    expect(c11.consumoLh).toBeCloseTo(ref.consumoLh, 9);
  });

  it('mezcla: λ < 1 da más par y más consumo; λ > 1 menos par y menos consumo', () => {
    const rica = conMecanica({ mezcla: 0.9 });
    const muyRica = conMecanica({ mezcla: 0.8 });
    const pobre = conMecanica({ mezcla: 1.1 });
    expect(rica.parMaxNm).toBeGreaterThan(ref.parMaxNm);
    expect(muyRica.parMaxNm).toBeGreaterThan(ref.parMaxNm);
    expect(muyRica.consumoLh).toBeGreaterThan(rica.consumoLh);
    expect(rica.consumoLh).toBeGreaterThan(ref.consumoLh);
    expect(pobre.parMaxNm).toBeLessThan(ref.parMaxNm);
    expect(pobre.consumoLh).toBeLessThan(ref.consumoLh);
  });

  it('avance: tiene un óptimo (25°): más par que con 15°, y más allá o mucho antes, menos', () => {
    const pares = [0, 10, 15, 20, 25, 30, 35, 40].map((a) => conMecanica({ avanceGrados: a }).parMaxNm);
    const mejor = pares.indexOf(Math.max(...pares));
    expect([0, 10, 15, 20, 25, 30, 35, 40][mejor]).toBe(25);
    expect(pares[4]!).toBeGreaterThan(ref.parMaxNm);
  });

  it('biela: más larga baja el roce (más par) y las rpm útiles; más corta, al revés', () => {
    const larga = conMecanica({ largoBielaMm: 170 });
    const corta = conMecanica({ largoBielaMm: 130 });
    expect(larga.parMaxNm).toBeGreaterThan(ref.parMaxNm);
    expect(larga.rpmMax).toBeLessThan(ref.rpmMax);
    expect(corta.parMaxNm).toBeLessThan(ref.parMaxNm);
    expect(corta.rpmMax).toBeGreaterThan(ref.rpmMax);
  });
});

describe('mecanica-motor: fuera de rango se recorta con aviso', () => {
  it('compresión 20, mezcla 0,5, avance −10 y biela de 400 mm quedan en el borde, con un aviso «recortado» cada uno', () => {
    const r = conMecanica({ compresion: 20, mezcla: 0.5, avanceGrados: -10, largoBielaMm: 400 });
    const recortes = r.avisos.filter((a) => a.tipo === 'recortado');
    expect(recortes).toHaveLength(4);
    expect(recortes.map((a) => a.mensaje).join(' ')).toMatch(/14:1.*0,8.*0°.*176 mm/);
    expect(r.parMaxNm).toBeGreaterThan(0);
  });

  it('la biela se recorta a lo que cumple biela ÷ carrera con la carrera de los cilindros (1,6 a 2,2 veces)', () => {
    const r = conMecanica({ largoBielaMm: 100 });
    expect(r.avisos.some((a) => a.tipo === 'recortado' && a.mensaje.includes('128 mm'))).toBe(true);
    expect(r.parMaxNm).toBeCloseTo(conMecanica({ largoBielaMm: 128 }).parMaxNm, 9);
  });

  it('un número que no es número se toma como el de referencia, con aviso', () => {
    const r = conMecanica({ compresion: Number.NaN });
    expect(r.avisos.filter((a) => a.tipo === 'recortado')).toHaveLength(1);
    expect(r.parMaxNm).toBeCloseTo(calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO).parMaxNm, 9);
  });
});
