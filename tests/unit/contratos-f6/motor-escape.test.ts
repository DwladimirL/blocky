// BL-T6-CONTRATOS: motor por dentro, escape, banco y dinamómetro (F6, aditivos).
import { describe, expect, it } from 'vitest';
import type { PosesMotor, PoseCilindro, TipoAvisoMotor, ResultadoMotorCilindros, DetonacionMotor } from '../../../src/contratos/catalogo';
import {
  desfaseCilindroGrados,
  erroresDeEscape,
  erroresDeMecanica,
  erroresDePieza,
  MECANICA_POR_DEFECTO,
  mecanicaPorDefecto,
  periodoPenduloS,
  potenciaDeParKW,
  PUNTOS_CURVA_MOTOR,
  RANGOS_ESCAPE,
  RANGOS_MECANICA,
  RPM_RALENTI,
  rpmDePuntoCurva,
} from '../../../src/contratos/catalogo';
import { escapeBienFormado, mecanicaBienFormada, motorBienFormado } from '../../../src/contratos/vehiculo';
import { bancoBienFormado } from '../../../src/contratos/mundo';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { OrdenPieza } from '../../../src/contratos/ordenes';
import {
  BANCO_EJEMPLO,
  CIFRAS_MOTOR_4_ANTES_F6,
  CURVA_MOTOR_4_A_MANO,
  ESCAPE_EJEMPLO,
  MOTOR_4_CON_MECANICA_EJEMPLO,
  MOTOR_4_DETONA_EJEMPLO,
  PIEZA_ESCAPE_EJEMPLO,
  TELEMETRIA_DINAMOMETRO_EJEMPLO,
} from '../../../src/contratos/ejemplos';
import { calcularMotorCilindros } from '../../../src/catalogo/motor/calculo';

describe('mecánica del motor (F6)', () => {
  it('los ejemplos de mecánica pasan su validador y caben en los rangos', () => {
    for (const m of [MECANICA_POR_DEFECTO, MOTOR_4_CON_MECANICA_EJEMPLO.mecanica!, MOTOR_4_DETONA_EJEMPLO.mecanica!]) {
      expect(erroresDeMecanica(m)).toEqual([]);
      expect(mecanicaBienFormada(m)).toBe(true);
    }
    expect(motorBienFormado(MOTOR_4_CON_MECANICA_EJEMPLO)).toBe(true);
    expect(motorBienFormado(MOTOR_4_DETONA_EJEMPLO)).toBe(true);
  });

  it('los rangos son los del encargo y la referencia queda adentro, con biela ÷ carrera de 1,6 a 2,2', () => {
    expect(RANGOS_MECANICA.compresion).toEqual([6, 14]);
    expect(RANGOS_MECANICA.mezcla).toEqual([0.8, 1.2]);
    expect(RANGOS_MECANICA.avanceGrados).toEqual([0, 40]);
    expect(RANGOS_MECANICA.relacionBielaCarrera).toEqual([1.6, 2.2]);
    expect(MECANICA_POR_DEFECTO.largoBielaMm / 80).toBeCloseTo(1.8, 6);
  });

  it('mecanicaPorDefecto ajusta la biela a la carrera y cumple la relación con todos los cilindros', () => {
    const corto = mecanicaPorDefecto({ cilindros: [{ posicionMm: 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 60 }] });
    expect(corto.largoBielaMm).toBeCloseTo(108, 6);
    const mixto = mecanicaPorDefecto({ cilindros: [60, 80].map((c, i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: c })) });
    expect(mixto.largoBielaMm / 80).toBeGreaterThanOrEqual(1.6);
    expect(mixto.largoBielaMm / 60).toBeLessThanOrEqual(2.2);
    expect(mecanicaPorDefecto({ cilindros: [] })).toEqual(MECANICA_POR_DEFECTO);
    expect(mecanicaPorDefecto(MOTOR_4_CON_MECANICA_EJEMPLO)).toEqual(MECANICA_POR_DEFECTO);
  });

  it('una mecánica mal armada o fuera de rango se detecta', () => {
    expect(mecanicaBienFormada({ ...MECANICA_POR_DEFECTO, compresion: Number.NaN })).toBe(false);
    expect(mecanicaBienFormada({ largoBielaMm: 144, compresion: 10, mezcla: 1 })).toBe(false);
    expect(mecanicaBienFormada('10:1')).toBe(false);
    // Fuera de rango de juego pero no absurda: bien armada (el cálculo la recorta y avisa), y el validador del catálogo lo marca.
    expect(mecanicaBienFormada({ ...MECANICA_POR_DEFECTO, compresion: 18 })).toBe(true);
    expect(erroresDeMecanica({ ...MECANICA_POR_DEFECTO, compresion: 18 })).toHaveLength(1);
    expect(motorBienFormado({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { compresion: 'mucha' } })).toBe(false);
  });

  it('sin mecánica, el motor de hoy da las cifras de antes (referencia del ejemplo, criterio 3)', () => {
    const { mecanica: _m, ...sin } = MOTOR_4_CON_MECANICA_EJEMPLO;
    const r = calcularMotorCilindros(sin);
    expect(r.parMaxNm).toBeCloseTo(CIFRAS_MOTOR_4_ANTES_F6.parMaxNm, 1);
    expect(r.potenciaKW).toBeCloseTo(CIFRAS_MOTOR_4_ANTES_F6.potenciaKW, 1);
    expect(r.rpmMax).toBeCloseTo(CIFRAS_MOTOR_4_ANTES_F6.rpmMax, 6);
    expect(r.cilindradaCm3).toBeCloseTo(CIFRAS_MOTOR_4_ANTES_F6.cilindradaCm3, 0);
    expect(r.curva).toBeUndefined();
    expect(r.detonacion).toBeUndefined();
  });

  it('la curva a mano cae en la grilla de la curva y su potencia sale del par', () => {
    expect(PUNTOS_CURVA_MOTOR).toBe(13);
    expect(rpmDePuntoCurva(0, 7500)).toBe(RPM_RALENTI);
    expect(rpmDePuntoCurva(6, 7500)).toBeCloseTo(4150, 6);
    expect(rpmDePuntoCurva(PUNTOS_CURVA_MOTOR - 1, 7500)).toBeCloseTo(7500, 6);
    for (const p of CURVA_MOTOR_4_A_MANO) {
      expect(p.potenciaKW).toBeCloseTo(potenciaDeParKW(p.parNm, p.rpm), 1);
      expect(p.parNm).toBeLessThanOrEqual(CIFRAS_MOTOR_4_ANTES_F6.parMaxNm + 1e-9);
      expect(p.potenciaKW).toBeLessThanOrEqual(CIFRAS_MOTOR_4_ANTES_F6.potenciaKW);
    }
  });

  it('el resultado admite curva y detonación, y el aviso detona', () => {
    const tipo: TipoAvisoMotor = 'detona';
    const detonacion: DetonacionMotor = { nivel: 'fuerte', causa: 'compresion', mensaje: 'Detona fuerte: baja la compresión.' };
    const r: ResultadoMotorCilindros = { ...calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO), curva: CURVA_MOTOR_4_A_MANO, detonacion, avisos: [{ cilindro: 0, tipo, mensaje: detonacion.mensaje }] };
    expect(r.curva).toHaveLength(3);
    expect(r.detonacion?.nivel).toBe('fuerte');
  });

  it('el desfase reparte las explosiones parejas y la firma de poses compila', () => {
    expect([0, 1, 2, 3].map((i) => desfaseCilindroGrados(i, 4))).toEqual([0, 180, 0, 180]);
    expect([0, 1, 2, 3, 4, 5].map((i) => desfaseCilindroGrados(i, 6))).toEqual([0, 120, 240, 0, 120, 240]);
    expect(desfaseCilindroGrados(0, 1)).toBe(0);
    // Implementación de prueba de la firma, con la cinemática que dice el contrato (la real la escribe BL-T6-MOTOR).
    const poses: PosesMotor = (config, angulo) =>
      config.cilindros.map((c, i): PoseCilindro => {
        const th = (((angulo - desfaseCilindroGrados(i, config.cilindros.length)) % 360) + 360) % 360;
        const r = c.carreraMm / 2000;
        const L = (config.mecanica?.largoBielaMm ?? 144) / 1000;
        const t = (th * Math.PI) / 180;
        const x = r * Math.cos(t) + Math.sqrt(L * L - (r * Math.sin(t)) ** 2);
        return { cilindro: i, anguloCiguenalGrados: th, pistonM: r + L - x, bielaAnguloGrados: (Math.asin((r * Math.sin(t)) / L) * 180) / Math.PI };
      });
    const p = poses(MOTOR_4_CON_MECANICA_EJEMPLO, 0);
    expect(p[0]!.pistonM).toBeCloseTo(0, 9);
    expect(p[1]!.pistonM).toBeCloseTo(0.08, 9);
  });
});

describe('escape (F6, D-40)', () => {
  it('periodoPenduloS(0,994) ≈ 2,000 s (±0,1 %)', () => {
    expect(Math.abs(periodoPenduloS(0.994) - 2) / 2).toBeLessThan(0.001);
    expect(periodoPenduloS(0.994, 9.81)).toBe(periodoPenduloS(0.994));
    expect(periodoPenduloS(0)).toBeNaN();
    expect(periodoPenduloS(1, 0)).toBeNaN();
  });

  it('el escape de ejemplo y la pieza escape pasan sus validadores', () => {
    expect(erroresDeEscape(ESCAPE_EJEMPLO)).toEqual([]);
    expect(escapeBienFormado(ESCAPE_EJEMPLO)).toBe(true);
    expect(escapeBienFormado(ESCAPE_EJEMPLO, RANGOS_ESCAPE)).toBe(true);
    expect(erroresDePieza(PIEZA_ESCAPE_EJEMPLO)).toEqual([]);
  });

  it('rangos del escape y lo que se rechaza', () => {
    expect(RANGOS_ESCAPE).toEqual({ largoPenduloM: [0.05, 2], dientes: [15, 60] });
    expect(erroresDeEscape({ largoPenduloM: 3, dientes: 30 })).toHaveLength(1);
    expect(erroresDeEscape({ largoPenduloM: 1, dientes: 30.5 })).toHaveLength(1);
    expect(escapeBienFormado({ largoPenduloM: 3, dientes: 30 })).toBe(true);
    expect(escapeBienFormado({ largoPenduloM: 3, dientes: 30 }, RANGOS_ESCAPE)).toBe(false);
    expect(escapeBienFormado({ largoPenduloM: -1, dientes: 30 })).toBe(false);
    expect(escapeBienFormado({ largoPenduloM: 1 })).toBe(false);
    const polea = { ...PIEZA_ESCAPE_EJEMPLO, acople: { clase: 'polea' as const, radioM: 0.1, parMaxNm: 10, escape: ESCAPE_EJEMPLO } };
    expect(erroresDePieza(polea)).toContain('solo un engranaje puede ser escape');
  });
});

describe('banco y dinamómetro (F6)', () => {
  it('la telemetría del dinamómetro trae escapes y curva medida coherentes', () => {
    const t = TELEMETRIA_DINAMOMETRO_EJEMPLO;
    expect(t.escapesBanco?.[0]?.periodoS).toBeCloseTo(2, 3);
    const d = t.dinamometro!;
    expect(d.potenciaKW).toBeCloseTo(potenciaDeParKW(d.parNm, d.rpm), 9);
    for (const p of d.curvaMedida) expect(p.potenciaKW).toBeCloseTo(potenciaDeParKW(p.parNm, p.rpm), 9);
    const rpms = d.curvaMedida.map((p) => p.rpm);
    expect([...rpms].sort((a, b) => a - b)).toEqual(rpms);
  });

  it('el escenario de banco admite el dinamómetro y sigue bien formado; el de antes no cambia', () => {
    const conDina: EscenarioMundo = { ...BANCO_EJEMPLO, banco: { ...BANCO_EJEMPLO.banco!, dinamometro: true } };
    expect(bancoBienFormado(conDina)).toBe(true);
    expect(bancoBienFormado(BANCO_EJEMPLO)).toBe(true);
    expect(BANCO_EJEMPLO.banco?.dinamometro).toBeUndefined();
  });

  it('la carga del freno va en una orden frenar al motor; las órdenes de antes no la traen', () => {
    const orden: OrdenPieza = { pieza: 'mc1', tipo: 'frenar', intensidad: 0, demandaW: 0, cargaNm: 150 };
    expect(orden.cargaNm).toBe(150);
    expect(TELEMETRIA_DINAMOMETRO_EJEMPLO.dinamometro?.cargaNm).toBe(orden.cargaNm);
  });
});
