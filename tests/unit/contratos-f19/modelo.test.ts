// F19 · BL-T19-CONTRATOS (D-173, D-174, D-178, D-180): cada cambio de la transmisión en el modelo es un paso de Deshacer.
import { describe, expect, it } from 'vitest';
import { CARRO_CONVERTIDOR_EJEMPLO, CARRO_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ModeloVehiculo, nuevoUid } from '../../../src/vehiculo/modelo';

const G = CARRO_TRANSMISION_EJEMPLO;
const nuevo = (g: GrafoVehiculo = G) => new ModeloVehiculo(structuredClone(g));

describe('cada operación es un paso que se deshace y se rehace', () => {
  it.each<[string, GrafoVehiculo, (m: ModeloVehiculo) => unknown, (g: GrafoVehiculo) => unknown, unknown]>([
    ['poner un giro', G, (m) => m.ponerGiro({ pieza: 'r1', brida: 'eje' }, { pieza: 'r2', brida: 'eje' }), (g) => g.giros!.at(-1), { uid: 'g4', a: { pieza: 'r1', brida: 'eje' }, b: { pieza: 'r2', brida: 'eje' } }],
    ['cambiar un giro', G, (m) => m.cambiarGiro('g2', { b: { pieza: 'r1', brida: 'eje' } }), (g) => g.giros!.map((x) => [x.uid, x.b.pieza]), [['g1', 'd1'], ['g2', 'r1'], ['g3', 'r4']]],
    ['quitar un giro', G, (m) => m.quitarGiro('g1'), (g) => g.giros!.map((x) => x.uid), ['g2', 'g3']],
    ['ajustar una pieza', G, (m) => m.fijarTransmision('d1', 'diferencial', { relacionFinal: 4 }), (g) => g.piezas.find((p) => p.uid === 'd1')!.transmision, { relacionFinal: 4 }],
    ['volver a la fábrica', CARRO_CONVERTIDOR_EJEMPLO, (m) => m.fijarTransmision('c1', 'caja', null), (g) => 'transmision' in g.piezas.find((p) => p.uid === 'c1')!, false],
    ['soltar al manejar', G, (m) => m.fijarVivas(['u8', 'u9', 'u1', 'nada'], true), (g) => g.uniones.filter((u) => u.viva).map((u) => u.uid), ['u8', 'u9']],
    ['dejar igual', G, (m) => m.dejarVivasIgual(), (g) => [g.vivasDecididas, g.uniones.some((u) => u.viva)], [true, false]],
    ['irrompible', G, (m) => m.fijarIrrompible(true), (g) => g.irrompible, true],
  ])('%s', (_que, inicial, hacer, mirar, espera) => {
    const m = nuevo(inicial);
    const antes = m.historial.pasos().length;
    expect(hacer(m)).toBeTruthy();
    const despues = m.grafo;
    expect(mirar(despues)).toEqual(espera);
    expect(m.historial.pasos().length).toBe(antes + 1);
    m.deshacer();
    expect(m.grafo).toEqual(inicial);
    m.rehacer();
    expect(m.grafo).toEqual(despues);
  });
  it('quitar una pieza se lleva sus giros en el mismo paso, y Deshacer los devuelve', () => {
    const m = nuevo();
    m.quitar('d1');
    expect(m.grafo).not.toHaveProperty('giros');
    expect(m.grafo.uniones.some((u) => u.b.pieza === 'd1')).toBe(false);
    m.deshacer();
    expect(m.grafo).toEqual(G);
    m.quitar('r3');
    expect(m.grafo.giros!.map((x) => x.uid)).toEqual(['g1', 'g3']);
  });
  it('apagar lo encendido borra el campo; dejar algo rígido cuenta como decidir', () => {
    const m = nuevo();
    m.fijarIrrompible(true);
    m.fijarVivas(['u8'], true);
    expect([m.fijarIrrompible(false), m.fijarVivas(['u8'], false)]).toEqual([true, true]);
    expect(m.grafo).toEqual({ ...G, vivasDecididas: true });
    expect(m.dejarVivasIgual()).toBe(false);
  });
});

describe('lo que no se puede no deja un paso', () => {
  it.each<[string, (m: ModeloVehiculo) => unknown, unknown]>([
    ['una brida ocupada', (m) => m.ponerGiro({ pieza: 'd1', brida: 'x+' }, { pieza: 'r1', brida: 'eje' }), { ok: false, motivo: 'esa brida ya lleva otro giro' }],
    ['una pieza que no está', (m) => m.ponerGiro({ pieza: 'zz', brida: 'x+' }, { pieza: 'r1', brida: 'eje' }), { ok: false, motivo: 'une una pieza que no está' }],
    ['la misma pieza dos veces', (m) => m.ponerGiro({ pieza: 'r1', brida: 'eje' }, { pieza: 'r1', brida: 'otra' }), { ok: false, motivo: 'une una pieza consigo misma' }],
    ['cambiar uno que no está', (m) => (m.cambiarGiro('zz', {}) as { ok: boolean }).ok, false],
    ['cambiarlo por lo mismo', (m) => m.cambiarGiro('g1', {}), { ok: false, motivo: 'ya estaba así' }],
    ['pasarlo a una brida ocupada', (m) => (m.cambiarGiro('g2', { b: { pieza: 'r4', brida: 'eje' } }) as { ok: boolean }).ok, false],
    ['quitar uno que no está', (m) => m.quitarGiro('zz'), false],
    ['un ajuste fuera de rango', (m) => m.fijarTransmision('d1', 'diferencial', { relacionFinal: 99 }), false],
    ['un ajuste de otra pieza', (m) => m.fijarTransmision('d1', 'diferencial', { reversa: 3 }), false],
    ['quitar ajustes que no hay', (m) => m.fijarTransmision('d1', 'diferencial', null), false],
    ['soltar lo que no es una articulación', (m) => m.fijarVivas(['u1'], true), false],
    ['hacer rígido lo que ya lo es', (m) => m.fijarVivas(['u8'], false), false],
    ['quitar «Irrompible» sin tenerlo', (m) => m.fijarIrrompible(false), false],
  ])('%s', (_que, hacer, espera) => {
    const m = nuevo();
    const antes = m.historial.pasos().length;
    expect(hacer(m)).toEqual(espera);
    expect(m.grafo).toEqual(G);
    expect(m.historial.pasos().length).toBe(antes);
  });
  it('un id nuevo no choca con el de un giro, y cambiar el vehículo entero no deja lo de antes', () => {
    expect(nuevoUid(G, 'g')).toBe('g4');
    const m = nuevo({ ...structuredClone(G), irrompible: true, vivasDecididas: true });
    const { giros: _giros, ...otro } = structuredClone(G);
    m.reemplazar(otro as GrafoVehiculo);
    expect(m.grafo).toEqual(otro);
  });
  it('lo que se pone es una copia: cambiar lo de afuera no cambia el vehículo', () => {
    const m = nuevo();
    const marchas = [3, 1];
    m.fijarTransmision('c1', 'caja', { marchas });
    marchas.push(9);
    expect(m.grafo.piezas.find((p) => p.uid === 'c1')!.transmision).toEqual({ marchas: [3, 1] });
  });
});
