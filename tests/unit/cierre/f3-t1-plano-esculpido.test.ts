// Cierre F3 tanda 1: un plano con una pieza esculpida y con material, guardado y recargado, conserva forma, material y masa.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { conPuntoMovido, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { AlmacenPlanos, crearPlano } from '../../../src/planos/almacen';
import { masaKg, volumenM3 } from '../../../src/vehiculo/geometria';
import { leerGrafo } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo();
const bloque = cat.obtener('bloque')!;

describe('plano con pieza esculpida y con material', () => {
  it('guardado en IndexedDB y recargado conserva la forma, el material y la masa', async () => {
    const esculpido = {
      ...conPuntoMovido(esculpidoInicial(bloque), 'v7', [0.1, 0.25, 0.25]),
      huecos: [{ id: 'h1', tipo: 'cilindro' as const, posicion: [0, 0, 0] as [number, number, number], radio: 0.08, largo: 0.5, eje: 'y' as const }],
    };
    const g: GrafoVehiculo = {
      nombre: 'Esculpido en acero',
      piezas: [{ uid: 'p1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, esculpido, material: 'acero' }],
      uniones: [],
      cables: [],
      controles: [],
    };
    const masaAntes = masaKg(bloque, g.piezas[0]!);
    const volumenAntes = volumenM3(bloque, g.piezas[0]!);

    const almacen = new AlmacenPlanos(indexedDB);
    const plano = crearPlano(g, 'Esculpido en acero', null);
    await almacen.guardar(plano);
    const leido = await almacen.cargar(plano.id);
    const r = leerGrafo(leido!.vehiculo, (t) => !!cat.obtener(t));
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const p = r.grafo.piezas[0]!;
    expect(p.esculpido).toEqual(esculpido);
    expect(p.material).toBe('acero');
    expect(volumenM3(bloque, p)).toBeCloseTo(volumenAntes, 12);
    expect(masaKg(bloque, p)).toBeCloseTo(masaAntes, 9);
    // El material pesa: en acero, no en la densidad de los parámetros (200 kg/m³).
    expect(masaAntes).toBeCloseTo(volumenAntes * 7850, 9);
    expect(masaAntes).toBeGreaterThan(volumenAntes * 200);
  });
});
