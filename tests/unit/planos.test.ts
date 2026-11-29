import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, PLANO_EJEMPLO } from '../../src/contratos/ejemplos';
import { AlmacenPlanos, crearPlano } from '../../src/planos/almacen';
import { leerGrafo } from '../../src/vehiculo/serializacion';

describe('PlanoGuardado (guardado-planos)', () => {
  it('guarda en IndexedDB, lista y vuelve a cargar el mismo vehículo', async () => {
    const a = new AlmacenPlanos(indexedDB);
    const p = crearPlano(CARRO_EJEMPLO, 'Mi carro', null);
    await a.guardar(p);
    await a.guardar(PLANO_EJEMPLO);
    const lista = await a.listar();
    expect(lista.map((x) => x.nombre)).toContain('Mi carro');
    expect(lista.find((x) => x.nombre === 'Mi carro')!.piezas).toBe(CARRO_EJEMPLO.piezas.length);
    const leido = await a.cargar(p.id);
    const r = leerGrafo(leido!.vehiculo, () => true);
    expect(r.ok && r.grafo.piezas).toEqual(CARRO_EJEMPLO.piezas);
    await a.borrar(p.id);
    expect((await a.listar()).some((x) => x.id === p.id)).toBe(false);
  });
});
