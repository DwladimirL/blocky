// Cierre F3 tanda 1 (D-31, D-33): la masa de una pieza con `material` sale de volumen × densidad del material.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { masaConMaterialKg, material } from '../../../src/catalogo/materiales';
import { conPuntoMovido, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { IdMaterial } from '../../../src/contratos/catalogo';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { masaKg, volumenM3 } from '../../../src/vehiculo/geometria';

const cat = cargarCatalogo();
const bloque = cat.obtener('bloque')!;
const pieza = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'p', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });
const d = (id: IdMaterial) => material(id)!.densidadKgM3;

describe('masaKg con material', () => {
  it('el mismo bloque en madera y en acero: masas en la proporción de sus densidades', () => {
    const madera = masaKg(bloque, pieza({ material: 'madera' }));
    const acero = masaKg(bloque, pieza({ material: 'acero' }));
    expect(madera).toBeCloseTo(0.125 * d('madera'), 9);
    expect(acero).toBeCloseTo(0.125 * d('acero'), 9);
    expect(acero / madera).toBeCloseTo(d('acero') / d('madera'), 9);
    expect(acero).not.toBe(madera);
  });

  it('coincide con masaConMaterialKg del catálogo y respeta la escala', () => {
    const p = pieza({ material: 'aluminio', parametros: { escala: [2, 1, 1.5], ahusado: 0, densidadKgM3: 200 } });
    expect(masaKg(bloque, p)).toBeCloseTo(masaConMaterialKg(bloque, 'aluminio', [2, 1, 1.5])!, 9);
  });

  it('sin material, nada cambia: sigue la densidad de los parámetros', () => {
    expect(masaKg(bloque, pieza())).toBeCloseTo(0.125 * 200, 9);
    expect(masaKg(bloque, pieza({ parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 1000 } }))).toBeCloseTo(125, 9);
  });

  it('un material que la pieza no admite se ignora (la masa no cambia)', () => {
    const rueda = cat.obtener('rueda')!;
    const conOro = masaKg(rueda, { ...pieza({ tipo: 'rueda' }), material: 'madera' });
    const sin = masaKg(rueda, pieza({ tipo: 'rueda' }));
    expect(conOro).toBe(sin);
  });

  it('una pieza esculpida usa el volumen de la forma esculpida por la densidad del material', () => {
    const esc = { ...esculpidoInicial(bloque), huecos: [{ id: 'h1', tipo: 'caja' as const, posicion: [0, 0, 0] as [number, number, number], medidas: [0.25, 0.25, 0.25] as [number, number, number] }] };
    const p = pieza({ esculpido: esc, material: 'acero' });
    const v = volumenM3(bloque, p);
    expect(v).toBeCloseTo(0.125 - 0.25 ** 3, 9);
    expect(masaKg(bloque, p)).toBeCloseTo(v * d('acero'), 9);
    expect(masaKg(bloque, { ...p, material: 'madera' })).toBeCloseTo(v * d('madera'), 9);
    // Un punto movido también cambia el volumen y, con él, la masa.
    const movida = pieza({ esculpido: conPuntoMovido(esculpidoInicial(bloque), 'v7', [0.1, 0.25, 0.25]), material: 'acero' });
    expect(masaKg(bloque, movida)).toBeCloseTo(volumenM3(bloque, movida) * d('acero'), 9);
  });
});
