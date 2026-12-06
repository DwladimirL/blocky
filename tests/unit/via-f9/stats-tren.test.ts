// BL-T9-VIA (criterio 6 de F9, `TrenEnVia.md` D19): Tracción máx. (N), Ruedas de tren (cuántas caben en la vía, de cuántas) y Ancho de vía (m) en la hoja
// «Vía y tren», cada una como `Cifra` con unidad y qué la sube o la baja; «—» con su motivo sin ruedas de tren. «Masa del tren» y «Sube hasta» siguen igual.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, LOCOMOTORA_EJEMPLO, TREN_ROTULA_EJEMPLO, VAGON_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ANCHO_VIA_M, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import { cifrasRuedasTren, cifrasTrenEnVia, datosTrenVia, traccionMaxRielN } from '../../../src/stats/tren-via';
import { def } from '../via-f8/ayudas';

const por = (cs: ReturnType<typeof cifrasRuedasTren>, n: string) => cs.find((c) => c.nombre === n)!;

/** La locomotora con una rueda corrida hacia afuera `dx` m. */
function conRuedaCorrida(dx: number): GrafoVehiculo {
  const g = structuredClone(LOCOMOTORA_EJEMPLO);
  const r = g.piezas.find((p) => p.uid === 'r1')!;
  r.posicion = [r.posicion[0] + dx, r.posicion[1], r.posicion[2]];
  return g;
}

describe('las tres cifras del tren (D19)', () => {
  it('la locomotora: tracción máx. la del riel, 4 de 4 ruedas en la vía, ancho de vía 1,25 m', () => {
    const cs = cifrasRuedasTren(LOCOMOTORA_EJEMPLO, def);
    expect(cs.map((c) => c.nombre)).toEqual(['Tracción máx.', 'Ruedas de tren', 'Ancho de vía']);
    expect(por(cs, 'Tracción máx.').valor).toBeCloseTo(traccionMaxRielN(datosTrenVia(LOCOMOTORA_EJEMPLO, def)).valor!, 6);
    expect(por(cs, 'Tracción máx.').unidad).toBe('N');
    expect(por(cs, 'Ruedas de tren').valor).toBe(4);
    expect(por(cs, 'Ruedas de tren').unidad).toBe('de 4');
    expect(por(cs, 'Ancho de vía').valor).toBeCloseTo(ANCHO_VIA_M, 6);
    expect(por(cs, 'Ancho de vía').unidad).toBe('m');
    for (const c of cs) {
      expect(c.queLaMueve).toMatch(/(Sube|sube).+(baja|Baja)/);
      expect(c.motivo).toBeUndefined();
    }
  });

  it('van en la hoja «Vía y tren» después de «Masa del tren» y «Sube hasta»', () => {
    expect(cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def).map((c) => c.nombre)).toEqual(['Masa del tren', 'Sube hasta', 'Tracción máx.', 'Ruedas de tren', 'Ancho de vía']);
  });

  it('sin ruedas de tren salen «—» con su motivo, nunca 0 (y la hoja de la vía no muestra cifras de tren, como en F8)', () => {
    for (const c of cifrasRuedasTren(CARRO_EJEMPLO, def)) {
      expect(c.valor).toBeNull();
      expect(c.motivo).toBe('no tiene ruedas de tren');
    }
    expect(cifrasTrenEnVia(CARRO_EJEMPLO, def)).toEqual([]);
  });

  it('un vagón (sin motor): tracción «—» con su motivo; ruedas y ancho sí', () => {
    const cs = cifrasRuedasTren(VAGON_EJEMPLO, def);
    expect(por(cs, 'Tracción máx.').valor).toBeNull();
    expect(por(cs, 'Tracción máx.').motivo).toMatch(/motriz/);
    expect(por(cs, 'Ruedas de tren').valor).toBe(4);
    expect(por(cs, 'Ancho de vía').valor).toBeCloseTo(ANCHO_VIA_M, 6);
  });

  it('una rueda fuera del ancho deja de contar en la vía y el ancho sube; dentro de la tolerancia sigue contando', () => {
    const fuera = cifrasRuedasTren(conRuedaCorrida(0.5), def);
    expect(por(fuera, 'Ruedas de tren').valor).toBe(3);
    expect(por(fuera, 'Ancho de vía').valor!).toBeGreaterThan(ANCHO_VIA_M);
    const dentro = cifrasRuedasTren(conRuedaCorrida(TOLERANCIA_ANCHO_M * 0.5), def);
    expect(por(dentro, 'Ruedas de tren').valor).toBe(4);
  });

  it('general: el tren de tres cuerpos cuenta sus 12 ruedas', () => {
    const cs = cifrasRuedasTren(TREN_ROTULA_EJEMPLO, def);
    expect(por(cs, 'Ruedas de tren').valor).toBe(12);
    expect(por(cs, 'Ruedas de tren').unidad).toBe('de 12');
    expect(por(cs, 'Ancho de vía').valor).toBeCloseTo(ANCHO_VIA_M, 6);
  });
});
