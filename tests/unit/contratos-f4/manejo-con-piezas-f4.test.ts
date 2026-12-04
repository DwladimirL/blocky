// BL-T4-CONTRATOS: un vehículo con bisagra con motor, pistón y cámara arranca, se maneja y no se dispara; el grafo no cambia al probar (D-11).
// Desde BL-T4-ACTUADORES la cara móvil de un mecanismo es otro cuerpo (la puerta ya no va con el chasis).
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
    // La bisagra con motor, el pistón y la cámara van en el cuerpo del chasis por su cara base; la puerta cuelga de la cara móvil (BL-T4-ACTUADORES, D-39).
    expect(b.chasis.piezas).toEqual(expect.arrayContaining(['a1', 'k1', 'p1']));
    expect(b.chasis.piezas).not.toContain('b7');
    expect(g).toEqual(antes);
    b.liberar();
  });
});
