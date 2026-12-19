// F11 · BL-T11-MALLA, criterio 18: volumen y masa de la malla con su material, como `Cifra` con unidad y qué las sube o baja; sin dato con motivo, nunca 0.
import { describe, expect, it } from 'vitest';
import { aMalla, cifrasDeMallaConDensidad, cifrasDeMallaPieza, densidadDeMallaKgM3, TEXTOS_CHOQUE, TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { masaKg } from '../../../src/vehiculo/geometria';
import { BLOQUE, CATALOGO, ESCULPIDOS, pieza } from './comun';

describe('densidad de la malla', () => {
  it('la del material elegido; si no, la de los parámetros o la de la definición; masa fija → null', () => {
    expect(densidadDeMallaKgM3(BLOQUE, {})).toBe(200);
    expect(densidadDeMallaKgM3(BLOQUE, { material: 'acero' })).toBe(7850);
    expect(densidadDeMallaKgM3(BLOQUE, { parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 900 } })).toBe(900);
    const fija = CATALOGO.datos.piezas.find((d) => d.masa.modo === 'fija')!;
    expect(densidadDeMallaKgM3(fija, {})).toBeNull();
  });
});

describe('cifras de la pieza con malla', () => {
  it('Bloque de madera: 125 L y 25 kg, lo mismo que pesa hoy sin malla', () => {
    const p = pieza({ malla: BLOQUE_MALLA_EJEMPLO });
    const c = cifrasDeMallaPieza(p, BLOQUE)!;
    expect(c.cifras.volumenM3).toBeCloseTo(0.125, 12);
    expect(c.cifras.masaKg).toBeCloseTo(25, 9);
    expect(c.cifras.masaKg).toBeCloseTo(masaKg(BLOQUE, pieza()), 9);
    expect(c.hoja.map((x) => [x.nombre, x.unidad, x.valor])).toEqual([
      ['Volumen', 'L', 125],
      ['Masa', 'kg', 25],
      ['Triángulos', 'triángulos', 12],
      ['Piezas de choque', 'convexos', null],
    ]);
    for (const x of c.hoja) expect(x.queLaMueve.length).toBeGreaterThan(20);
    expect(c.hoja[2]!.queLaMueve).toContain(`Tope: ${TOPE_TRIANGULOS_MALLA}`);
    expect(c.cifras.choque).toBe('sin-dato');
    expect(c.hoja[3]!.motivo).toBe(TEXTOS_CHOQUE['sin-dato']);
  });
  it('con material acero la masa sube; con un hueco baja', () => {
    const acero = cifrasDeMallaPieza(pieza({ malla: BLOQUE_MALLA_EJEMPLO, material: 'acero' }), BLOQUE)!;
    expect(acero.cifras.masaKg).toBeCloseTo(0.125 * 7850, 6);
    const hueco = cifrasDeMallaPieza(pieza({ malla: BLOQUE_CON_HUECO_EJEMPLO }), BLOQUE)!;
    expect(hueco.cifras.masaKg).toBeCloseTo(0.121 * 200, 9);
  });
  it('una esculpida pasada a malla pesa lo mismo que antes de pasar (±0,5 %)', () => {
    for (const hacer of Object.values(ESCULPIDOS)) {
      const p = pieza({ esculpido: hacer() });
      const r = aMalla(p, BLOQUE);
      if (!r.ok) throw new Error(r.motivo);
      const c = cifrasDeMallaPieza({ ...p, malla: r.malla }, BLOQUE)!;
      expect(Math.abs(c.cifras.masaKg! - masaKg(BLOQUE, p)) / masaKg(BLOQUE, p)).toBeLessThan(0.005);
    }
  });
  it('con convexos: choque exacto y cuántos; con casco: aproximado', () => {
    const conv = { ...BLOQUE_MALLA_EJEMPLO, convexos: [BLOQUE_MALLA_EJEMPLO.vertices.map((v) => v.p)] };
    const c = cifrasDeMallaConDensidad(conv, 200);
    expect([c.cifras.choque, c.hoja[3]!.valor, c.choque]).toEqual(['exacto', 1, TEXTOS_CHOQUE.exacto]);
    const a = cifrasDeMallaConDensidad({ ...conv, choqueAproximado: true }, 200);
    expect([a.cifras.choque, a.choque]).toEqual(['aproximado', TEXTOS_CHOQUE.aproximado]);
  });
  it('una malla inválida: volumen y masa sin dato con motivo, nunca 0', () => {
    const abierta = { ...BLOQUE_MALLA_EJEMPLO, caras: BLOQUE_MALLA_EJEMPLO.caras.slice(1) };
    const c = cifrasDeMallaConDensidad(abierta, 200);
    expect([c.hoja[0]!.valor, c.hoja[1]!.valor]).toEqual([null, null]);
    expect(c.hoja[0]!.motivo).toMatch(/abierta/);
  });
  it('sin densidad: masa sin dato con motivo; el volumen sí', () => {
    const c = cifrasDeMallaConDensidad(BLOQUE_MALLA_EJEMPLO, null);
    expect(c.hoja[0]!.valor).toBe(125);
    expect([c.hoja[1]!.valor, c.hoja[1]!.motivo]).toEqual([null, 'la pieza no tiene densidad']);
  });
  it('una pieza sin malla no tiene cifras de malla', () => {
    expect(cifrasDeMallaPieza(pieza(), BLOQUE)).toBeNull();
  });
});
