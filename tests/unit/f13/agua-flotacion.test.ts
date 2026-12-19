// BL-T13-AGUA: la estimación del taller «Flota / se hunde», masa a flote y calado (src/stats/flotacion.ts), como Cifra con unidad y qué la mueve.
import { describe, expect, it } from 'vitest';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import { DENSIDAD_AGUA_KGM3 } from '../../../src/contratos/mundo';
import type { Cifra } from '../../../src/contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { cargarCatalogo } from '../../../src/catalogo';
import { estimarFlotacion } from '../../../src/stats/flotacion';

const catalogo = cargarCatalogo();
const def = (t: string) => catalogo.obtener(t);

const bloque = (uid: string, material: PiezaColocada['material'], posicion: [number, number, number] = [0, 0, 0], escala = 2): PiezaColocada => ({
  uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: false, material, parametros: { escala: [escala, escala, escala], ahusado: 0, densidadKgM3: 200 },
});
const grafo = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ nombre: 'prueba', piezas, uniones: [], cables: [], controles: [] });

const conUnidadYMotivo = (c: Cifra) => {
  expect(c.unidad.length).toBeGreaterThan(0);
  expect(c.queLaMueve.length).toBeGreaterThan(10);
  expect(c.estimada).toBe(true);
  if (c.valor === null) expect(c.motivo?.length).toBeGreaterThan(0);
  else expect(Number.isFinite(c.valor)).toBe(true);
};

describe('BL-T13-AGUA · estimación de flotación en el taller', () => {
  it('cubo de madera de 1 m: flota, masa a flote 1 000 kg, calado 0,60 m', () => {
    const { vehiculo, piezas } = estimarFlotacion(grafo(bloque('c', 'madera')), def);
    expect(vehiculo.flota).toBe(true);
    expect(vehiculo.masaAFlote.valor).toBeCloseTo(1000, 6);
    expect(vehiculo.masaAFlote.unidad).toBe('kg');
    expect(vehiculo.calado.valor).toBeCloseTo(0.6, 6);
    expect(vehiculo.calado.unidad).toBe('m');
    conUnidadYMotivo(vehiculo.masaAFlote);
    conUnidadYMotivo(vehiculo.calado);
    expect(piezas).toHaveLength(1);
    expect(piezas[0]!.pieza).toBe('c');
  });

  it('cubo de acero: se hunde, calado «—» con motivo (nunca 0)', () => {
    const { vehiculo } = estimarFlotacion(grafo(bloque('c', 'acero')), def);
    expect(vehiculo.flota).toBe(false);
    expect(vehiculo.masaAFlote.valor).toBeCloseTo(1000, 6);
    expect(vehiculo.calado.valor).toBeNull();
    expect(vehiculo.calado.motivo).toMatch(/se hunde/);
    conUnidadYMotivo(vehiculo.calado);
  });

  it('el barco de madera de 8 piezas: calado 0,30 m en agua dulce y menos en la de mar', () => {
    const dulce = estimarFlotacion(BARCO_MADERA_EJEMPLO, def);
    expect(dulce.vehiculo.flota).toBe(true);
    expect(dulce.vehiculo.calado.valor).toBeCloseTo(0.3, 6);
    expect(dulce.vehiculo.masaAFlote.valor).toBeCloseTo(1000, 6); // 1 × 2 × 0,5 m³
    expect(dulce.piezas).toHaveLength(8);
    const mar = estimarFlotacion(BARCO_MADERA_EJEMPLO, def, 1025);
    expect(mar.vehiculo.calado.valor!).toBeLessThan(dulce.vehiculo.calado.valor!);
    expect(mar.vehiculo.masaAFlote.valor).toBeCloseTo(1025, 6);
  });

  it('madera con un peso de acero: el conjunto se hunde aunque la madera sola flote; cada pieza dice lo suyo', () => {
    const g = grafo(bloque('m', 'madera'), bloque('a', 'acero', [0, 1, 0], 1)); // 600 kg + 981 kg de un cubo de 0,5 m; volumen 1,125 m³
    const r = estimarFlotacion(g, def);
    expect(r.vehiculo.flota).toBe(false);
    expect(r.piezas.find((p) => p.pieza === 'm')!.flota).toBe(true);
    expect(r.piezas.find((p) => p.pieza === 'a')!.flota).toBe(false);
  });

  it('un bloque de madera chico sobre uno grande sube el calado con su peso', () => {
    const solo = estimarFlotacion(grafo(bloque('m', 'madera')), def).vehiculo.calado.valor!;
    const conCarga = estimarFlotacion(grafo(bloque('m', 'madera'), bloque('n', 'madera', [0, 0.75, 0], 1)), def).vehiculo.calado.valor!;
    // 600 + 75 kg; con el agua bajo el bloque de arriba (0,5 m³ por 0,5 m de alto): 0,675 m.
    expect(conCarga).toBeCloseTo(0.675, 4);
    expect(conCarga).toBeGreaterThan(solo);
  });

  it('sin forma de estimar: «—» con motivo, nunca 0', () => {
    const vacio = estimarFlotacion(grafo(), def);
    expect(vacio.vehiculo.flota).toBeNull();
    expect(vacio.vehiculo.motivo).toBe('no hay piezas');
    expect(vacio.vehiculo.masaAFlote.valor).toBeNull();
    expect(vacio.vehiculo.calado.valor).toBeNull();
    conUnidadYMotivo(vacio.vehiculo.masaAFlote);

    const rara = estimarFlotacion(grafo({ ...bloque('x', 'madera'), tipo: 'no-existe' }), def);
    expect(rara.vehiculo.flota).toBeNull();
    expect(rara.vehiculo.motivo).toMatch(/sin definición/);
    expect(rara.piezas[0]!.flota).toBeNull();

    const densidadMala = estimarFlotacion(grafo(bloque('c', 'madera')), def, 20);
    expect(densidadMala.vehiculo.flota).toBeNull();
    expect(densidadMala.vehiculo.motivo).toMatch(/densidad/);
  });

  it('por defecto usa el agua dulce del contrato', () => {
    const a = estimarFlotacion(BARCO_MADERA_EJEMPLO, def);
    const b = estimarFlotacion(BARCO_MADERA_EJEMPLO, def, DENSIDAD_AGUA_KGM3);
    expect(a).toEqual(b);
  });
});
