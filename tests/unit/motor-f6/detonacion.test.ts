// Detonación (F6 criterio 4, D-17, D-35): cada causa con números; fuerte baja el par sin romper, sale el aviso `detona` con la causa y qué barra la baja.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, RIESGO_FUERTE, RIESGO_LEVE, riesgoDetonacion } from '../../../src/catalogo/motor';
import type { CausaDetonacion, MecanicaMotor } from '../../../src/contratos/catalogo';
import { MECANICA_POR_DEFECTO } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';

const motor = (cambio: Partial<MecanicaMotor>) => calcularMotorCilindros({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { ...MECANICA_POR_DEFECTO, ...cambio } });

/** Por causa: un valor sin riesgo, uno leve y uno fuerte, con todo lo demás en la referencia, y la palabra del mensaje que dice qué barra mover. */
const CASOS: { causa: CausaDetonacion; campo: keyof MecanicaMotor; sin: number; leve: number; fuerte: number; barra: RegExp }[] = [
  { causa: 'compresion', campo: 'compresion', sin: 11, leve: 12.5, fuerte: 14, barra: /compresión.*bájala/ },
  { causa: 'avance', campo: 'avanceGrados', sin: 25, leve: 32.5, fuerte: 40, barra: /baja el avance/ },
  { causa: 'mezcla', campo: 'mezcla', sin: 1.05, leve: 1.125, fuerte: 1.2, barra: /enriquécela/ },
];

describe('detonación: cada causa con números', () => {
  for (const c of CASOS) {
    it(`${c.causa}: ${c.sin} no detona, ${c.leve} leve, ${c.fuerte} fuerte; el riesgo es el de la fórmula`, () => {
      const sin = motor({ [c.campo]: c.sin });
      const leve = motor({ [c.campo]: c.leve });
      const fuerte = motor({ [c.campo]: c.fuerte });
      expect(sin.detonacion).toEqual({ nivel: 'ninguna', mensaje: expect.any(String) });
      expect(sin.avisos.some((a) => a.tipo === 'detona')).toBe(false);
      expect(leve.detonacion).toMatchObject({ nivel: 'leve', causa: c.causa });
      expect(fuerte.detonacion).toMatchObject({ nivel: 'fuerte', causa: c.causa });
      expect(fuerte.detonacion!.mensaje).toMatch(c.barra);
      // Riesgo: 1 en el valor «leve» y 2 en el «fuerte» (los umbrales son 0,5 y 1,5).
      expect(riesgoDetonacion({ ...MECANICA_POR_DEFECTO, [c.campo]: c.leve }).riesgo).toBeCloseTo(1, 9);
      expect(riesgoDetonacion({ ...MECANICA_POR_DEFECTO, [c.campo]: c.fuerte }).riesgo).toBeCloseTo(2, 9);
      // Sale el aviso `detona` (de todo el motor: cilindro 0) con el mensaje.
      const aviso = fuerte.avisos.find((a) => a.tipo === 'detona')!;
      expect(aviso).toEqual({ cilindro: 0, tipo: 'detona', mensaje: fuerte.detonacion!.mensaje });
      // Falla sin romper (D-17): baja el par, nunca a 0, y la curva sigue entera.
      expect(fuerte.parMaxNm).toBeGreaterThan(0);
      expect(fuerte.curva!.every((p) => p.parNm > 0)).toBe(true);
    });
  }

  it('la detonación fuerte baja el par: 14:1 da menos par que 13:1, aunque sin detonar más compresión daría más', () => {
    // Sin la pérdida por detonar: rendimiento 1 − c^−0,3. Con 14:1 (riesgo 2) el par se divide por 1 + 0,15 × 1,5 = 1,225.
    const p13 = motor({ compresion: 13 }).parMaxNm;
    const p14 = motor({ compresion: 14 }).parMaxNm;
    const sinDetonar14 = motor({}).parMaxNm * ((1 - 14 ** -0.3) / (1 - 10 ** -0.3));
    expect(p14).toBeLessThan(p13);
    expect(p14).toBeCloseTo(sinDetonar14 / 1.225, 6);
  });

  it('la mezcla rica alivia: 13:1 detona leve con λ 1 y no detona con λ 0,8', () => {
    expect(motor({ compresion: 13 }).detonacion!.nivel).toBe('leve');
    expect(motor({ compresion: 13, mezcla: 0.8 }).detonacion!.nivel).toBe('ninguna');
  });

  it('las causas se suman y manda la que más pesa: el ejemplo que detona sale fuerte por compresión', () => {
    const r = calcularMotorCilindros(MOTOR_4_DETONA_EJEMPLO);
    const { riesgo, porCausa } = riesgoDetonacion(MOTOR_4_DETONA_EJEMPLO.mecanica!);
    expect(riesgo).toBeCloseTo(porCausa.compresion + porCausa.avance + porCausa.mezcla, 9);
    expect(riesgo).toBeGreaterThan(RIESGO_FUERTE);
    expect(r.detonacion).toMatchObject({ nivel: 'fuerte', causa: 'compresion' });
    expect(r.parMaxNm).toBeLessThan(calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO).parMaxNm);
  });

  it('hasta el umbral leve no hay pérdida por detonar', () => {
    expect(RIESGO_LEVE).toBeLessThan(RIESGO_FUERTE);
    // 11,75:1 → riesgo 0,5: nivel ninguna.
    expect(motor({ compresion: 11.75 }).detonacion!.nivel).toBe('ninguna');
  });
});
