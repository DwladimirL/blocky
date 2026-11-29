// BL-T3-MOTOR · `motor-cilindros` (D-32): cilindrada, par, potencia, rpm, consumo y masa desde la configuración de cilindros.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, cilindradaDeCilindroCm3, cilindrosChocan, consumoConCargaLh, CONFIGURACION_MOTOR_BASE, PIEZA_MOTOR_CILINDROS, RANGOS_MOTOR, salidaMotor } from '../../../src/catalogo/motor';
import { CATALOGO_BASE } from '../../../src/catalogo';
import type { CilindroMotor, ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { validarCatalogo } from '../../../src/contratos/catalogo';

const cil = (posicionMm: number, extra: Partial<CilindroMotor> = {}): CilindroMotor => ({ posicionMm, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80, ...extra });
/** n cilindros en línea con el diámetro y la carrera dados. */
const enLinea = (n: number, diametroMm = 80, carreraMm = 80, material?: ConfiguracionMotorCilindros['material']): ConfiguracionMotorCilindros => ({
  cilindros: Array.from({ length: n }, (_, i) => cil(diametroMm / 2 + i * (diametroMm + 20), { diametroMm, carreraMm })),
  ...(material ? { material } : {}),
});

describe('motor-cilindros: cifras desde la configuración', () => {
  it('la cilindrada de un cilindro es π/4 · diámetro² · carrera: 80 × 80 mm son ≈402 cm³', () => {
    expect(cilindradaDeCilindroCm3(80, 80)).toBeCloseTo((Math.PI / 4) * 8 * 8 * 8, 6);
    expect(cilindradaDeCilindroCm3(80, 80)).toBeCloseTo(402.12, 1);
  });

  it('el motor base (4 cilindros en línea de 80 × 80) da ≈1 609 cm³, ≈177 N·m, 7 500 rpm, ≈111 kW y se calcula sin avisos', () => {
    const r = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
    expect(r.avisos).toEqual([]);
    expect(r.cilindros).toHaveLength(4);
    expect(r.cilindradaCm3).toBeCloseTo(4 * 402.12, 0);
    // par = litros × 100 × (0,85 + 0,25 · carrera/diámetro) = 1,6085 × 100 × 1,1
    expect(r.parMaxNm).toBeCloseTo(1.60850 * 100 * 1.1, 1);
    // rpm = 30 · 20 m/s ÷ 0,08 m
    expect(r.rpmMax).toBeCloseTo(7500, 6);
    expect(r.potenciaKW).toBeCloseTo((r.parMaxNm * ((7500 * 0.8 * 2 * Math.PI) / 60)) / 1000, 6);
    expect(r.potenciaKW).toBeCloseTo(111.2, 0);
    expect(r.consumoLh).toBeCloseTo(r.potenciaKW * 0.3, 6);
    expect(r.motivoSinPar).toBeUndefined();
  });

  it('más cilindrada da más par y más consumo: 6 cilindros contra 4, y cilindros más anchos contra más angostos', () => {
    const cuatro = calcularMotorCilindros(enLinea(4));
    const seis = calcularMotorCilindros(enLinea(6));
    expect(seis.cilindradaCm3).toBeGreaterThan(cuatro.cilindradaCm3);
    expect(seis.parMaxNm).toBeGreaterThan(cuatro.parMaxNm);
    expect(seis.consumoLh).toBeGreaterThan(cuatro.consumoLh);
    expect(seis.consumoRalentiLh).toBeGreaterThan(cuatro.consumoRalentiLh);
    expect(seis.masaKg).toBeGreaterThan(cuatro.masaKg);
    const ancho = calcularMotorCilindros(enLinea(4, 100, 80));
    expect(ancho.parMaxNm).toBeGreaterThan(cuatro.parMaxNm);
    expect(ancho.consumoLh).toBeGreaterThan(cuatro.consumoLh);
  });

  it('la par crece de forma proporcional a la cilindrada con la misma forma de cilindro: el doble de cilindros, el doble de par', () => {
    const dos = calcularMotorCilindros(enLinea(2));
    const cuatro = calcularMotorCilindros(enLinea(4));
    expect(cuatro.parMaxNm / dos.parMaxNm).toBeCloseTo(2, 9);
  });

  it('una carrera larga da más par y menos rpm que una corta con el mismo diámetro; las rpm nunca pasan del tope', () => {
    const larga = calcularMotorCilindros(enLinea(4, 80, 100));
    const corta = calcularMotorCilindros(enLinea(4, 80, 50));
    expect(larga.rpmMax).toBeLessThan(corta.rpmMax);
    expect(larga.parMaxNm / larga.cilindradaCm3).toBeGreaterThan(corta.parMaxNm / corta.cilindradaCm3);
    expect(calcularMotorCilindros(enLinea(1, 40, 40)).rpmMax).toBe(12000);
  });

  it('las rpm del motor son las del cilindro de carrera más larga', () => {
    const r = calcularMotorCilindros({ cilindros: [cil(60), cil(160, { carreraMm: 100 })] });
    expect(r.rpmMax).toBeCloseTo((30 * 20) / 0.1, 6);
  });

  it('el material cambia la masa: acero > aluminio > fibra > madera, con las mismas cifras de potencia', () => {
    const m = (mat: 'madera' | 'aluminio' | 'acero' | 'fibra') => calcularMotorCilindros(enLinea(4, 80, 80, mat));
    expect(m('acero').masaKg).toBeGreaterThan(m('aluminio').masaKg);
    expect(m('aluminio').masaKg).toBeGreaterThan(m('fibra').masaKg);
    expect(m('fibra').masaKg).toBeGreaterThan(m('madera').masaKg);
    expect(m('acero').potenciaKW).toBe(m('madera').potenciaKW);
    // Sin material elegido, aluminio.
    expect(calcularMotorCilindros(enLinea(4)).masaKg).toBe(m('aluminio').masaKg);
  });

  it('de 1 a 12 cilindros: uno solo funciona, doce funcionan y el 13.º no entra (con aviso)', () => {
    expect(calcularMotorCilindros(enLinea(1)).cilindros).toHaveLength(1);
    // 12 en V (dos bancadas a ±30°, 6 cada una, sin chocar).
    const v12: ConfiguracionMotorCilindros = {
      cilindros: Array.from({ length: 12 }, (_, i) => cil(60 + Math.floor(i / 2) * 100, { anguloBancadaGrados: i % 2 === 0 ? -45 : 45, diametroMm: 80, carreraMm: 80 })),
    };
    const r = calcularMotorCilindros(v12);
    expect(r.cilindros).toHaveLength(12);
    expect(r.avisos).toEqual([]);
    const trece = calcularMotorCilindros({ cilindros: [...v12.cilindros, cil(1200, { anguloBancadaGrados: 90 })] });
    expect(trece.cilindros).toHaveLength(12);
    expect(trece.avisos).toEqual([expect.objectContaining({ cilindro: 12, tipo: 'sobra' })]);
  });
});

describe('motor-cilindros: rangos y choques', () => {
  it('un cilindro fuera de rango se recorta con aviso: diámetro, carrera y ángulo', () => {
    const r = calcularMotorCilindros({ cilindros: [cil(100, { diametroMm: 500, carreraMm: 5, anguloBancadaGrados: 200 })] });
    expect(r.cilindros).toHaveLength(1);
    expect(r.cilindros[0]).toMatchObject({ diametroMm: RANGOS_MOTOR.diametroMm[1], carreraMm: RANGOS_MOTOR.carreraMm[0], anguloBancadaGrados: RANGOS_MOTOR.anguloBancadaGrados[1] });
    expect(r.avisos.map((a) => a.tipo)).toEqual(['recortado', 'recortado', 'recortado']);
    expect(r.avisos[0]!.mensaje).toContain('diámetro');
    expect(r.avisos[0]!.mensaje).toContain('mm');
    expect(r.cilindradaCm3).toBeCloseTo(cilindradaDeCilindroCm3(120, 40), 6);
  });

  it('el ángulo de bancada se lleva a pasos de 15°: 22° queda en 15° y 23° en 30°', () => {
    expect(calcularMotorCilindros({ cilindros: [cil(100, { anguloBancadaGrados: 22 })] }).cilindros[0]!.anguloBancadaGrados).toBe(15);
    expect(calcularMotorCilindros({ cilindros: [cil(100, { anguloBancadaGrados: 23 })] }).cilindros[0]!.anguloBancadaGrados).toBe(30);
    const r = calcularMotorCilindros({ cilindros: [cil(100, { anguloBancadaGrados: 45 })] });
    expect(r.avisos).toEqual([]);
  });

  it('un cilindro que sale del bloque se mete dentro con aviso; un número que no es número no rompe nada', () => {
    const r = calcularMotorCilindros({ cilindros: [cil(5), cil(1590)] });
    expect(r.cilindros[0]!.posicionMm).toBe(40);
    expect(r.cilindros[1]!.posicionMm).toBe(1560);
    expect(r.avisos.every((a) => a.tipo === 'recortado' && a.mensaje.includes('posición'))).toBe(true);
    const nan = calcularMotorCilindros({ cilindros: [cil(Number.NaN, { diametroMm: Number.NaN })] });
    expect(Number.isFinite(nan.parMaxNm)).toBe(true);
    expect(nan.cilindros).toHaveLength(1);
  });

  it('dos cilindros en el mismo lugar y bancada chocan y el segundo se rechaza con aviso', () => {
    const r = calcularMotorCilindros({ cilindros: [cil(100), cil(100)] });
    expect(r.cilindros).toHaveLength(1);
    expect(r.avisos).toEqual([expect.objectContaining({ cilindro: 1, tipo: 'choca' })]);
    expect(r.avisos[0]!.mensaje).toContain('cilindro 1');
    expect(r.cilindradaCm3).toBeCloseTo(cilindradaDeCilindroCm3(80, 80), 6);
  });

  it('en línea, chocan si se pisan a lo largo del cigüeñal y no chocan con pared de por medio', () => {
    expect(cilindrosChocan(cil(100), cil(150))).toBe(true);
    expect(cilindrosChocan(cil(100), cil(187))).toBe(true);
    expect(cilindrosChocan(cil(100), cil(190))).toBe(false);
  });

  it('en V no chocan si las bancadas están lejos; sí si están pegadas y los cilindros son anchos', () => {
    expect(cilindrosChocan(cil(100, { anguloBancadaGrados: -45 }), cil(100, { anguloBancadaGrados: 45 }))).toBe(false);
    expect(cilindrosChocan(cil(100, { anguloBancadaGrados: 0, diametroMm: 100 }), cil(100, { anguloBancadaGrados: 15, diametroMm: 100 }))).toBe(true);
    // Un bóxer (±90°) con los cilindros enfrentados no choca.
    expect(cilindrosChocan(cil(100, { anguloBancadaGrados: -90 }), cil(100, { anguloBancadaGrados: 90 }))).toBe(false);
  });

  it('un cilindro que choca no entra y los siguientes que no chocan sí; el aviso nombra el cilindro con el que choca', () => {
    const r = calcularMotorCilindros({ cilindros: [cil(100), cil(300), cil(110), cil(500)] });
    expect(r.cilindros.map((c) => c.posicionMm)).toEqual([100, 300, 500]);
    expect(r.avisos).toEqual([expect.objectContaining({ cilindro: 2, tipo: 'choca' })]);
    expect(r.avisos[0]!.mensaje).toContain('cilindro 1');
  });

  it('un motor sin cilindros no da par y dice por qué (no devuelve un 0 mudo)', () => {
    const r = calcularMotorCilindros({ cilindros: [] });
    expect(r.parMaxNm).toBe(0);
    expect(r.potenciaKW).toBe(0);
    expect(r.consumoLh).toBe(0);
    expect(r.motivoSinPar).toBe('el motor no tiene cilindros');
  });
});

describe('motor-cilindros: consumo con carga y salida del paso', () => {
  const r = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);

  it('el consumo va del ralentí (sin carga) al consumo a plena carga', () => {
    expect(consumoConCargaLh(r, 0)).toBeCloseTo(r.consumoRalentiLh, 9);
    expect(consumoConCargaLh(r, 1)).toBeCloseTo(r.consumoLh, 9);
    expect(consumoConCargaLh(r, 0.5)).toBeGreaterThan(consumoConCargaLh(r, 0.1));
    expect(consumoConCargaLh(r, 7)).toBeCloseTo(r.consumoLh, 9);
  });

  it('con combustible, el motor da su par y su potencia con la carga pedida', () => {
    const s = salidaMotor(r, 1, 1);
    expect(s.parNm).toBeCloseTo(r.parMaxNm, 9);
    expect(s.potenciaKW).toBeCloseTo(r.potenciaKW, 9);
    expect(salidaMotor(r, 0.5, 1).parNm).toBeCloseTo(r.parMaxNm / 2, 9);
  });

  it('sin combustible el motor da 0 de par, de potencia y de consumo', () => {
    expect(salidaMotor(r, 1, 0)).toEqual({ parNm: 0, potenciaKW: 0, consumoLh: 0 });
    expect(salidaMotor(calcularMotorCilindros({ cilindros: [] }), 1, 1)).toEqual({ parNm: 0, potenciaKW: 0, consumoLh: 0 });
  });

  it('con media fracción de combustible da la mitad', () => {
    expect(salidaMotor(r, 1, 0.5).parNm).toBeCloseTo(r.parMaxNm / 2, 9);
  });
});

describe('la pieza «Motor de cilindros»', () => {
  it('declara masa, puntos de unión y como mucho 3 stats con unidad; entra al catálogo sin romperlo', () => {
    expect(PIEZA_MOTOR_CILINDROS.puntosUnion.length).toBeGreaterThan(0);
    expect(PIEZA_MOTOR_CILINDROS.stats.length).toBeLessThanOrEqual(3);
    for (const s of PIEZA_MOTOR_CILINDROS.stats) expect(s.unidad.trim()).not.toBe('');
    expect(validarCatalogo({ ...CATALOGO_BASE, piezas: [...CATALOGO_BASE.piezas, PIEZA_MOTOR_CILINDROS] }).ok).toBe(true);
  });

  it('sus stats y su masa son los del motor base calculado', () => {
    const r = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
    const stat = (k: string) => PIEZA_MOTOR_CILINDROS.stats.find((s) => s.clave === k)!.valor;
    expect(stat('cilindrada')).toBe(Math.round(r.cilindradaCm3));
    expect(stat('par')).toBe(Math.round(r.parMaxNm));
    expect(stat('potencia')).toBe(Math.round(r.potenciaKW));
    expect(PIEZA_MOTOR_CILINDROS.masa).toEqual({ modo: 'fija', kg: Math.round(r.masaKg * 10) / 10 });
  });
});
