// BL-T4-RUEDAS: la medida de la rueda (radio y ancho, D-43) en `parametrosDeRueda`, su masa, su agarre y las dos cifras de la suspensión en la hoja.
import { describe, expect, it } from 'vitest';
import { factorAgarrePorAncho, masaRuedaPorMedidaKg } from '../../../src/fisica/constantes';
import { masaPiezaKg, medidaDeRueda, parametrosDeRueda } from '../../../src/fisica/ruedas';
import { calcularHoja } from '../../../src/stats/calculo';
import { suspensionDeVehiculo } from '../../../src/stats/mecanismo';
import { masaKg } from '../../../src/vehiculo/geometria';
import { CARRO_EJEMPLO, conRuedas, def, defPotente } from './ayudas';

const parametros = (radioM?: number, anchoM?: number) => {
  const g = conRuedas(CARRO_EJEMPLO, radioM, anchoM);
  return parametrosDeRueda(def, g, 'r1')!;
};

describe('parametrosDeRueda con la medida elegida', () => {
  it('sin medida elegida todo sigue igual que antes: radio 0,35 m, ancho 0,25 m, masa 15 kg, μ 1,1', () => {
    const p = parametros();
    expect(p).toMatchObject({ radioM: 0.35, anchoM: 0.25, masaKg: 15, rigidezNm: 30000, recorridoM: 0.2 });
    expect(p.agarreMu).toBeCloseTo(1.1, 9);
  });

  it('lee el radio y el ancho de `PiezaColocada.rueda`', () => {
    const p = parametros(0.6, 0.4);
    expect(p.radioM).toBe(0.6);
    expect(p.anchoM).toBe(0.4);
  });

  it('recorta a `rangosRueda` (radio de 0,05 a 0,8 m, ancho de 0,03 a 0,6 m): lo que se pasa del rango queda en el borde', () => {
    expect(parametros(5, 5)).toMatchObject({ radioM: 0.8, anchoM: 0.6 });
    expect(parametros(0.01, 0.01)).toMatchObject({ radioM: 0.05, anchoM: 0.03 });
  });

  it('un valor que no es número cae a la medida del catálogo, no a NaN', () => {
    const g = conRuedas(CARRO_EJEMPLO);
    g.piezas.find((p) => p.uid === 'r1')!.rueda = { radioM: Number.NaN, anchoM: 0.4 } as never;
    const p = parametrosDeRueda(def, g, 'r1')!;
    expect(p.radioM).toBe(0.35);
    expect(p.anchoM).toBe(0.4);
  });

  it('una pieza sin `rangosRueda` en su definición ignora la medida elegida', () => {
    const g = conRuedas(CARRO_EJEMPLO, 0.6);
    const sinRangos = (t: string) => {
      const d = def(t);
      return t === 'rueda' && d ? { ...d, rangosRueda: undefined } : d;
    };
    expect(medidaDeRueda(sinRangos('rueda')!, g.piezas.find((p) => p.uid === 'r1')!).radioM).toBe(0.35);
  });
});

describe('la masa y el agarre crecen con la medida', () => {
  it('la masa es la del catálogo por (radio ÷ 0,35) × (ancho ÷ 0,25): 0,6 × 0,25 m pesa 25,7 kg y no 15', () => {
    expect(masaRuedaPorMedidaKg(15, 0.35, 0.25, 0.35, 0.25)).toBeCloseTo(15, 9);
    expect(parametros(0.6, 0.25).masaKg).toBeCloseTo(15 * (0.6 / 0.35), 9);
    expect(parametros(0.35, 0.5).masaKg).toBeCloseTo(30, 9);
    const p = CARRO_EJEMPLO.piezas.find((x) => x.uid === 'r1')!;
    expect(masaPiezaKg(def('rueda')!, p)).toBe(masaKg(def('rueda')!, p));
  });

  it('el agarre sube 0,4 por cada ancho de referencia de más, con tope de 0,7 a 1,4 veces el μ del catálogo', () => {
    expect(factorAgarrePorAncho(0.25, 0.25)).toBe(1);
    expect(factorAgarrePorAncho(0.375, 0.25)).toBeCloseTo(1.2, 9);
    expect(factorAgarrePorAncho(0.6, 0.25)).toBe(1.4);
    expect(factorAgarrePorAncho(0.1, 0.25)).toBeCloseTo(0.76, 9);
    expect(factorAgarrePorAncho(0.01, 0.25)).toBe(0.7);
    expect(parametros(0.35, 0.375).agarreMu).toBeCloseTo(1.1 * 1.2, 9);
  });

  it('la masa del vehículo en la hoja suma las ruedas con su medida', () => {
    const base = calcularHoja(conRuedas(CARRO_EJEMPLO), def).masa.valor!;
    const grande = calcularHoja(conRuedas(CARRO_EJEMPLO, 0.6, 0.25), def).masa.valor!;
    expect(grande - base).toBeCloseTo(4 * (15 * (0.6 / 0.35) - 15), 6);
  });
});

describe('suspensión en la hoja (D-43)', () => {
  const masa = calcularHoja(CARRO_EJEMPLO, def).masa.valor!;

  it('frecuencia = √(rigidez total ÷ masa) ÷ 2π en Hz y hundimiento = masa·g ÷ rigidez total en cm, con unidad y qué las mueve', () => {
    const h = calcularHoja(CARRO_EJEMPLO, def);
    const K = 4 * 30000;
    expect(h.frecuenciaSuspension.valor!).toBeCloseTo(Math.sqrt(K / masa) / (2 * Math.PI), 9);
    expect(h.hundimientoSuspension.valor!).toBeCloseTo(((masa * 9.81) / K) * 100, 6);
    expect(h.frecuenciaSuspension).toMatchObject({ unidad: 'Hz', valor: expect.any(Number) });
    expect(h.hundimientoSuspension.unidad).toBe('cm');
    expect(h.frecuenciaSuspension.motivo).toBeUndefined();
    expect(h.frecuenciaSuspension.queLaMueve.length).toBeGreaterThan(20);
    expect(h.hundimientoSuspension.queLaMueve.length).toBeGreaterThan(20);
    // Un carro de 280 kg sobre 4 resortes de 30 000 N/m: unos 3,3 Hz y 2,3 cm.
    expect(h.frecuenciaSuspension.valor!).toBeGreaterThan(3.2);
    expect(h.frecuenciaSuspension.valor!).toBeLessThan(3.4);
    expect(h.hundimientoSuspension.valor!).toBeGreaterThan(2.2);
    expect(h.hundimientoSuspension.valor!).toBeLessThan(2.4);
  });

  it('con ruedas más grandes y anchas el carro pesa más: la frecuencia baja y el hundimiento sube', () => {
    const chica = suspensionDeVehiculo(conRuedas(CARRO_EJEMPLO, 0.2, 0.1), def)!;
    const grande = suspensionDeVehiculo(conRuedas(CARRO_EJEMPLO, 0.8, 0.6), def)!;
    expect(grande.frecuenciaHz).toBeLessThan(chica.frecuenciaHz);
    expect(grande.hundimientoCm).toBeGreaterThan(chica.hundimientoCm);
  });

  it('sin ruedas unidas con bisagra salen «—» con su motivo, nunca 0', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    g.uniones = g.uniones.filter((u) => u.tipo !== 'bisagra');
    const h = calcularHoja(g, def);
    for (const k of ['frecuenciaSuspension', 'hundimientoSuspension'] as const) {
      expect(h[k].valor).toBeNull();
      expect(h[k].motivo).toMatch(/ruedas con suspensión/);
    }
  });
});

describe('velocidad máxima y par con el radio de las ruedas', () => {
  it('cuando el límite es el giro del motor (40 kW, 400 rpm), ruedas de 0,6 m dan más velocidad máxima que de 0,35 m: proporcional al radio', () => {
    const v = (r: number) => calcularHoja(conRuedas(CARRO_EJEMPLO, r), defPotente).velocidadMax.valor!;
    expect(v(0.6)).toBeGreaterThan(v(0.35));
    expect(v(0.6) / v(0.35)).toBeCloseTo(0.6 / 0.35, 2);
    // 400 rpm = 41,9 rad/s × 0,35 m = 14,7 m/s = 52,8 km/h.
    expect(v(0.35)).toBeCloseTo(((400 * 2 * Math.PI) / 60) * 0.35 * 3.6, 0);
  });

  it('con la potencia de serie (8 kW) el tope es la potencia, no el radio: la velocidad máxima no cambia (baja un poco: las ruedas pesan más)', () => {
    const v = (r: number) => calcularHoja(conRuedas(CARRO_EJEMPLO, r), def).velocidadMax.valor!;
    expect(v(0.6)).toBeLessThanOrEqual(v(0.35));
    expect(v(0.35) - v(0.6)).toBeLessThan(3);
  });
});
