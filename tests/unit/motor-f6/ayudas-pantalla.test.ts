// Cuentas para el panel del motor y el banco (contratos visuales de BL-P4): tramo que detona por barra, fase de cada cilindro y curva en pasos parejos.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, curvaEnPasos, fasesCiclo, parACurvaNm, tramosDetonacion } from '../../../src/catalogo/motor';
import { MECANICA_POR_DEFECTO, RANGOS_MECANICA } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';

describe('tramosDetonacion', () => {
  it('con la referencia: compresión detona desde 11,75 (fuerte 13,25), avance desde 28,75° (fuerte 36,25°), mezcla desde λ 1,0875 (fuerte 1,1625); nada que bajar', () => {
    const { tramos, bajaEsta } = tramosDetonacion(MOTOR_4_CON_MECANICA_EJEMPLO);
    const de = (b: string) => tramos.find((t) => t.barra === b)!;
    expect(de('compresion').leveDesde!).toBeCloseTo(11.75, 6);
    expect(de('compresion').fuerteDesde!).toBeCloseTo(13.25, 6);
    expect(de('avanceGrados').leveDesde!).toBeCloseTo(28.75, 6);
    expect(de('avanceGrados').fuerteDesde!).toBeCloseTo(36.25, 6);
    expect(de('mezcla').leveDesde!).toBeCloseTo(1.0875, 6);
    expect(de('mezcla').fuerteDesde!).toBeCloseTo(1.1625, 6);
    expect(tramos.some((t) => t.barra === 'largoBielaMm')).toBe(false);
    expect(bajaEsta).toBeNull();
  });

  it('el motor que detona por compresión marca esa barra, y su tramo empieza en el mínimo si ya detona ahí', () => {
    const { tramos, bajaEsta } = tramosDetonacion(MOTOR_4_DETONA_EJEMPLO);
    expect(bajaEsta).toBe('compresion');
    expect(tramos.find((t) => t.barra === 'avanceGrados')!.leveDesde).toBe(RANGOS_MECANICA.avanceGrados[0]);
  });

  it('con mezcla muy rica la compresión no llega a fuerte en su rango', () => {
    const t = tramosDetonacion({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { ...MECANICA_POR_DEFECTO, mezcla: 0.8 } }).tramos.find((x) => x.barra === 'compresion')!;
    expect(t.fuerteDesde).toBeNull();
    expect(t.leveDesde!).toBeCloseTo(13.25, 6);
  });
});

describe('fasesCiclo', () => {
  it('4 en línea: a 0° el 1 admite, el 2 escapa... cada 180° todos avanzan una fase; 1 y 3 tienen la misma pose y fases opuestas', () => {
    expect(fasesCiclo(MOTOR_4_CON_MECANICA_EJEMPLO, 0)).toEqual(['admision', 'escape', 'explosion', 'compresion']);
    expect(fasesCiclo(MOTOR_4_CON_MECANICA_EJEMPLO, 180)).toEqual(['compresion', 'admision', 'escape', 'explosion']);
    expect(fasesCiclo(MOTOR_4_CON_MECANICA_EJEMPLO, 720)).toEqual(fasesCiclo(MOTOR_4_CON_MECANICA_EJEMPLO, 0));
  });
  it('en todo el ciclo siempre hay exactamente un cilindro en explosión (4 cilindros: una cada 180°)', () => {
    for (let a = 0; a < 720; a += 15) expect(fasesCiclo(MOTOR_4_CON_MECANICA_EJEMPLO, a + 1).filter((f) => f === 'explosion')).toHaveLength(1);
  });
});

describe('curvaEnPasos', () => {
  it('pasos de 500 rpm de 1000 a 7000 con el par de parACurvaNm (la cuenta del tren)', () => {
    const r = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
    const p = curvaEnPasos(r, 500);
    expect(p.map((x) => x.rpm)).toEqual([1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000]);
    for (const x of p) expect(x.parNm).toBeCloseTo(parACurvaNm(r, x.rpm), 12);
    expect(curvaEnPasos(r, 0)).toEqual([]);
    expect(curvaEnPasos(calcularMotorCilindros({ cilindros: [] }), 500)).toEqual([]);
  });
});
