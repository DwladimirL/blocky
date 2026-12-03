// BL-T4-CONTRATOS: hasta la tanda 2 de F4 la física trata la bisagra con motor, el pistón y la cámara como piezas rígidas.
// Un vehículo con ellas arranca, se maneja y no se dispara; el grafo no cambia al probar (D-11).
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { Banco, ESCENARIO_PLANO, iniciarRapier } from '../carro/ayudas';

describe('manejo con piezas de F4', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('el carro con puerta, pistón y cámara avanza a fondo sin reaparecer ni dar números rotos', () => {
    const g: GrafoVehiculo = structuredClone(PUERTA_EJEMPLO);
    g.piezas.push({ uid: 'p1', tipo: 'piston', posicion: [0.25, 0.75, 0.5], rotacion: [0, 0, 0], enGrilla: true });
    g.uniones.push({ uid: 'u17', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'p1', punto: 'base' } });
    const antes = structuredClone(g);
    const b = new Banco(g, ESCENARIO_PLANO);
    b.correr(60, {});
    const p0 = b.posicion.clone();
    const avisos: string[] = [];
    b.correr(60 * 5, { acelerar: 1 }, (r) => avisos.push(...(r.avisos ?? [])));
    const avance = b.posicion.clone().sub(p0).length();
    expect(Number.isFinite(avance)).toBe(true);
    expect(avance).toBeGreaterThan(5);
    expect(avisos.filter((a) => a.startsWith('reaparicion'))).toEqual([]);
    // Rígidas: la puerta, el pistón y la cámara van en el mismo cuerpo que el chasis.
    expect(b.chasis.piezas).toEqual(expect.arrayContaining(['a1', 'b7', 'k1', 'p1']));
    expect(g).toEqual(antes);
    b.liberar();
  });
});
