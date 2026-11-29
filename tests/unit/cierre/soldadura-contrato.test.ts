// Cierre T1 (D-25): `soldadura?: string` es parte de `PiezaColocada` y el lector de planos la acepta.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { grupoDe } from '../../../src/vehiculo/soldadura';

describe('PiezaColocada.soldadura', () => {
  it('se escribe sin casts y el plano lo conserva al leerlo', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const pieza: PiezaColocada = g.piezas[0]!;
    pieza.soldadura = 's7';
    const r = leerGrafo(aTexto(g), () => true);
    expect(r.ok && r.grafo.piezas[0]!.soldadura).toBe('s7');
    expect(r.ok && grupoDe(r.grafo.piezas[0]!)).toBe('s7');
  });

  it('un plano de F0, sin el campo, carga igual; uno con un valor que no es texto lo pierde sin fallar', () => {
    const r0 = leerGrafo(aTexto(CARRO_EJEMPLO), () => true);
    expect(r0.ok && r0.grafo.piezas.every((p) => p.soldadura === undefined)).toBe(true);
    const malo = JSON.parse(aTexto(CARRO_EJEMPLO));
    malo.grafo.piezas[0].soldadura = 42;
    malo.grafo.piezas[1].soldadura = '';
    const r = leerGrafo(malo, () => true);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.grafo.piezas[0]!.soldadura).toBeUndefined();
      expect(r.grafo.piezas[1]!.soldadura).toBeUndefined();
    }
  });
});
