// Nodo `guardado-planos` con las herramientas del taller: el plano conserva parámetros de forma y soldaduras,
// y un plano viejo (F0, sin ellos) sigue cargando.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { AlmacenPlanos, crearPlano } from '../../../src/planos/almacen';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import type { PiezaConSoldadura } from '../../../src/vehiculo/soldadura';

const grafoConTaller = (): GrafoVehiculo => {
  const g = structuredClone(CARRO_EJEMPLO);
  const [a, b] = g.piezas.filter((p) => p.tipo === 'bloque');
  a!.parametros = { escala: [2, 1, 1], ahusado: 0.4, densidadKgM3: 300 };
  (a as PiezaConSoldadura).soldadura = 's1';
  (b as PiezaConSoldadura).soldadura = 's1';
  return g;
};

describe('planos con parámetros y soldaduras', () => {
  it('guardar y volver a cargar conserva parámetros de forma y soldadura', async () => {
    const almacen = new AlmacenPlanos(indexedDB);
    const g = grafoConTaller();
    const plano = crearPlano(g, 'Con taller', null);
    await almacen.guardar(plano);
    const leido = await almacen.cargar(plano.id);
    const r = leerGrafo(leido!.vehiculo, () => true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas).toEqual(g.piezas);
    const bloques = r.grafo.piezas.filter((p) => p.tipo === 'bloque');
    expect(bloques[0]!.parametros).toEqual({ escala: [2, 1, 1], ahusado: 0.4, densidadKgM3: 300 });
    expect(bloques.filter((p) => (p as PiezaConSoldadura).soldadura === 's1')).toHaveLength(2);
  });

  it('un plano F0 (sin parámetros ni soldadura) sigue cargando tal cual', () => {
    const viejo = serializarGrafo(CARRO_EJEMPLO);
    expect(JSON.stringify(viejo)).not.toMatch(/parametros|soldadura/);
    const r = leerGrafo(JSON.parse(JSON.stringify(viejo)), () => true);
    expect(r.ok && r.grafo.piezas).toEqual(CARRO_EJEMPLO.piezas);
  });
});
