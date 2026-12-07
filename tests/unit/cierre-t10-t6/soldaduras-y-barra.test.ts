// Cierre de la tanda 6 de F10: duplicar un grupo soldado le da a la copia un id de soldadura nuevo (antes todas las copias salían con 's1' y dos grupos
// distintos quedaban soldados entre sí), deshacer vuelve; y la barra de lo unido o varias lleva «Guardar como pieza» (D-94), con «Guardar como ensamble» en «Más».
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { AccionSeleccion } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { duplicarGrupo, grupoDe } from '../../../src/editor/grupo';
import { guardarComoPiezaEnBarra } from '../../../src/ui/barra-contextual';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const bloque = (uid: string, posicion: Vec3, soldadura?: string): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true, ...(soldadura ? { soldadura } : {}) });
/** Dos torres de dos bloques, cada una soldada con su propio id (s1 y s2), lejos una de la otra. */
const dosTorres = (): GrafoVehiculo => ({
  ...grafoVacio('torres'),
  piezas: [bloque('a', [0, 0.25, 0], 's1'), bloque('b', [0, 0.75, 0], 's1'), bloque('c', [4, 0.25, 0], 's2'), bloque('d', [4, 0.75, 0], 's2')],
  uniones: [],
});
const soldadurasDe = (g: GrafoVehiculo, uids: readonly string[]) => new Set(uids.map((u) => g.piezas.find((p) => p.uid === u)!.soldadura));

describe('duplicarGrupo · ids de soldadura', () => {
  it('la copia de un grupo soldado lleva un id que no usa ninguna pieza de antes', () => {
    const r = duplicarGrupo(dosTorres(), def, ['a'], [0, 0, 2]);
    expect(r.ok, r.motivo).toBe(true);
    const ids = soldadurasDe(r.grafo, r.piezas);
    expect(ids.size).toBe(1);
    const [id] = [...ids];
    expect(['s1', 's2']).not.toContain(id);
    // La copia es su propio grupo: no arrastra a las torres de antes.
    expect(grupoDe(r.grafo, [r.piezas[0]!]).sort()).toEqual([...r.piezas].sort());
  });

  it('duplicar los dos grupos soldados: las dos copias no comparten id entre sí ni con los originales', () => {
    const m = new ModeloVehiculo(dosTorres());
    const r1 = duplicarGrupo(m.grafo, def, ['a'], [0, 0, 2]);
    expect(r1.ok, r1.motivo).toBe(true);
    m.aplicarCambio(r1.grafo);
    const r2 = duplicarGrupo(m.grafo, def, ['c'], [0, 0, 2]);
    expect(r2.ok, r2.motivo).toBe(true);
    m.aplicarCambio(r2.grafo);
    const id1 = [...soldadurasDe(m.grafo, r1.piezas)][0];
    const id2 = [...soldadurasDe(m.grafo, r2.piezas)][0];
    expect(new Set(['s1', 's2', id1, id2]).size).toBe(4);
    expect(grupoDe(m.grafo, [r2.piezas[0]!]).sort()).toEqual([...r2.piezas].sort());
    // Deshacer quita la segunda copia y luego la primera: vuelve a las dos torres de antes.
    m.deshacer();
    expect(m.grafo.piezas).toHaveLength(6);
    m.deshacer();
    expect(m.grafo).toEqual(dosTorres());
  });
});

const accion = (id: string, lugar: 'barra' | 'mas', etiqueta = id): AccionSeleccion => ({ id, etiqueta, herramienta: null, disponible: true, lugar }) as AccionSeleccion;

describe('barra · «Guardar como pieza» en lugar de «Guardar» (D-94)', () => {
  it('con lo unido o varias: «Guardar como pieza» toma el sitio de «Guardar» y «Guardar como ensamble» pasa a «Más»', () => {
    const r = guardarComoPiezaEnBarra([accion('soldar', 'barra'), accion('guardar', 'barra', 'Guardar'), accion('duplicar', 'barra'), accion('mas', 'barra'), accion('guardarComoPieza', 'mas', 'Guardar como pieza')]);
    expect(r.filter((a) => a.lugar === 'barra').map((a) => a.id)).toEqual(['soldar', 'guardarComoPieza', 'duplicar', 'mas']);
    const ensamble = r.find((a) => a.id === 'guardar')!;
    expect(ensamble).toMatchObject({ lugar: 'mas', etiqueta: 'Guardar como ensamble' });
    expect(r).toHaveLength(5);
  });
  it('con una pieza (los dos ya en «Más») o sin el contexto de F10, no cambia nada', () => {
    const pieza = [accion('duplicar', 'barra'), accion('guardar', 'mas', 'Guardar como ensamble'), accion('guardarComoPieza', 'mas')];
    expect(guardarComoPiezaEnBarra(pieza)).toEqual(pieza);
    const sinF10 = [accion('guardar', 'barra', 'Guardar'), accion('duplicar', 'barra')];
    expect(guardarComoPiezaEnBarra(sinF10)).toEqual(sinF10);
  });
  it('un motivo apagado viaja con la acción', () => {
    const apagada = { ...accion('guardarComoPieza', 'mas'), disponible: false, motivo: 'Hay una pieza faltante.' };
    const r = guardarComoPiezaEnBarra([accion('guardar', 'barra'), apagada]);
    expect(r[0]).toMatchObject({ id: 'guardarComoPieza', lugar: 'barra', disponible: false, motivo: 'Hay una pieza faltante.' });
  });
});
