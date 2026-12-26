// BL-MJ-15: importar guarda en «Planos»; con el mismo id (o el mismo nombre, el .blocky.json no trae id) guarda una copia «… (2)» sin pisar nada.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, CARRO_EJEMPLO_JSON } from '../../../src/contratos/ejemplos/vehiculo';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { AlmacenPlanos, crearPlano, textoArchivo } from '../../../src/planos/almacen';
import { guardarImportado, leerArchivoImportado, nombreLibre } from '../../../src/planos/dibujo/importar';
import { TiendaMemoriaObjetos } from '../../../src/planos/tienda';

const nuevoAlmacen = () => new AlmacenPlanos(new TiendaMemoriaObjetos<PlanoGuardado>());

describe('importar guarda en Planos (BL-MJ-15)', () => {
  it('un archivo nuevo queda guardado con su nombre', async () => {
    const a = nuevoAlmacen();
    const { plano, copia } = await guardarImportado(a, CARRO_EJEMPLO, 'Carro de ejemplo');
    expect(copia).toBe(false);
    const lista = await a.listar();
    expect(lista).toHaveLength(1);
    expect(lista[0]!.nombre).toBe('Carro de ejemplo');
    expect((await a.cargar(plano.id))!.vehiculo.grafo.piezas).toHaveLength(CARRO_EJEMPLO.piezas.length);
  });

  it('un kit a medio armar viaja en su archivo y se guarda con él (F18, D-160)', async () => {
    const kit = { ...CARRO_EJEMPLO, kit: { etapas: [{ piezas: CARRO_EJEMPLO.piezas.map((p) => p.uid) }] } } as typeof CARRO_EJEMPLO;
    const medio = { ...CARRO_EJEMPLO, piezas: CARRO_EJEMPLO.piezas.slice(0, 1), uniones: [], cables: [], controles: [] };
    const plano = crearPlano(medio, 'A medias', null, undefined, undefined, kit);
    const archivo = leerArchivoImportado(textoArchivo(plano));
    expect(archivo.armando).toEqual(plano.armando);
    expect(archivo.vehiculo).toEqual(plano.vehiculo);
    const a = nuevoAlmacen();
    const { plano: guardado } = await guardarImportado(a, medio, 'A medias', undefined, null, kit);
    expect((await a.cargar(guardado.id))!.armando).toEqual(plano.armando);
    // Sin kit abierto, el archivo es el de siempre.
    expect(textoArchivo(crearPlano(medio, 'Normal', null))).not.toContain('armando');
  });

  it('el mismo .blocky.json dos veces: la segunda es «… (2)», la tercera «… (3)», y la primera no se pisa', async () => {
    const a = nuevoAlmacen();
    const p1 = (await guardarImportado(a, CARRO_EJEMPLO, 'Carro de ejemplo')).plano;
    const r2 = await guardarImportado(a, CARRO_EJEMPLO, 'Carro de ejemplo');
    const r3 = await guardarImportado(a, CARRO_EJEMPLO, 'Carro de ejemplo');
    expect(r2.copia).toBe(true);
    expect(r2.plano.nombre).toBe('Carro de ejemplo (2)');
    expect(r3.plano.nombre).toBe('Carro de ejemplo (3)');
    expect(new Set([p1.id, r2.plano.id, r3.plano.id]).size).toBe(3);
    expect((await a.cargar(p1.id))!.nombre).toBe('Carro de ejemplo');
    expect(r2.plano.vehiculo.grafo.nombre).toBe('Carro de ejemplo (2)');
  });

  it('un plano entero con un id que ya está: copia con id nuevo; con un id libre, conserva su id', async () => {
    const a = nuevoAlmacen();
    const previo = crearPlano(CARRO_EJEMPLO, 'Mi carro', null, 'id-fijo');
    await a.guardar(previo);
    const archivo = leerArchivoImportado(JSON.stringify({ ...previo, nombre: 'Otro nombre' }));
    expect(archivo.id).toBe('id-fijo');
    const r = await guardarImportado(a, CARRO_EJEMPLO, archivo.nombre!, archivo.id);
    expect(r.copia).toBe(true);
    expect(r.plano.id).not.toBe('id-fijo');
    expect(r.plano.nombre).toBe('Otro nombre (2)');
    expect((await a.cargar('id-fijo'))!.nombre).toBe('Mi carro');
    const libre = await guardarImportado(a, CARRO_EJEMPLO, 'Nuevo', 'id-libre');
    expect(libre.copia).toBe(false);
    expect(libre.plano.id).toBe('id-libre');
  });

  it('leerArchivoImportado: un .blocky.json exportado trae solo el vehículo; un texto roto pasa tal cual (lo rechaza la lectura con su motivo)', () => {
    const r = leerArchivoImportado(JSON.stringify(CARRO_EJEMPLO_JSON));
    expect(r.id).toBeUndefined();
    expect(r.vehiculo).toEqual(CARRO_EJEMPLO_JSON);
    expect(leerArchivoImportado('{ roto').vehiculo).toBe('{ roto');
  });

  it('nombreLibre sigue la cuenta de un nombre que ya es copia', () => {
    expect(nombreLibre('A', new Set())).toBe('A');
    expect(nombreLibre('A', new Set(['A']))).toBe('A (2)');
    expect(nombreLibre('A (2)', new Set(['A', 'A (2)']))).toBe('A (3)');
  });
});
