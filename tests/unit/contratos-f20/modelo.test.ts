// F20, F22 y F23 · BL-T20-CONTRATOS (D-189, D-193, D-199): cada cambio en el modelo es un solo paso de Deshacer; lo que no se puede no deja ninguno.
import { describe, expect, it } from 'vitest';
import { CARRO_F16_EJEMPLO, CARRO_F20_EJEMPLO, PASOS_HUECO_EJEMPLO, RELACIONES_EJEMPLO } from '../../../src/contratos/ejemplos';
import { pasosDePieza } from '../../../src/contratos/pasos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const G = CARRO_F20_EJEMPLO;
const nuevo = (g: GrafoVehiculo = G) => new ModeloVehiculo(structuredClone(g));
const pieza = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;
const { id: _id, ...SIN_ID } = RELACIONES_EJEMPLO[3]!;
const POSES = new Map([['b2', { posicion: [0, 1, 2] as [number, number, number], rotacion: [0, 15, 0] as [number, number, number] }]]);

describe('cada operación es un paso que se deshace y se rehace', () => {
  it.each<[string, GrafoVehiculo, (m: ModeloVehiculo) => unknown, (g: GrafoVehiculo) => unknown, unknown]>([
    ['relacionar', G, (m) => m.ponerRelacion(SIN_ID), (g) => g.relaciones!.at(-1), { ...SIN_ID, id: 'rel6' }],
    ['relacionar moviendo una pieza', G, (m) => m.ponerRelacion(SIN_ID, { poses: POSES }), (g) => [g.relaciones!.length, pieza(g, 'b2').posicion, pieza(g, 'b2').rotacion], [6, [0, 1, 2], [0, 15, 0]]],
    ['mover la unión con ella', G, (m) => m.apagarRelacion('rel1', true, { uniones: [{ ...G.uniones[0]!, eje: [0, 0, 1] }] }), (g) => g.uniones[0]!.eje, [0, 0, 1]],
    ['cambiar su medida', G, (m) => m.cambiarRelacion('rel3', { distanciaM: 0.5 }), (g) => g.relaciones![2]!.distanciaM, 0.5],
    ['apagarla', G, (m) => m.apagarRelacion('rel1', true), (g) => g.relaciones![0]!.apagada, true],
    ['encenderla', G, (m) => m.apagarRelacion('rel5', false), (g) => 'apagada' in g.relaciones![4]!, false],
    ['quitarla', G, (m) => m.quitarRelacion('rel1'), (g) => [g.relaciones!.length, g.uniones.length], [4, G.uniones.length]],
    ['pintar varias', G, (m) => m.fijarAspecto(['b1', 'b2'], { color: 'rojo' }), (g) => [pieza(g, 'b1').color, pieza(g, 'b1').acabado, pieza(g, 'b2').color], ['rojo', 'pintura', 'rojo']],
    ['volver al material', G, (m) => m.fijarAspecto(['b1'], { color: null, acabado: null }), (g) => ['color' in pieza(g, 'b1'), 'acabado' in pieza(g, 'b1')], [false, false]],
    ['pasar los dibujos a pasos', CARRO_F16_EJEMPLO, (m) => m.fijarPasos('b1', pieza(m.grafo, 'b1').malla!, pasosDePieza(pieza(m.grafo, 'b1')), 'Cambiar un paso'), (g) => ['rasgos' in pieza(g, 'b1'), pieza(g, 'b1').pasos!.lista.map((p) => [p.id, p.tipo])], [false, [['r1', 'dibujo']]]],
    ['juntar los pasos', G, (m) => m.fijarPasos('b1', pieza(m.grafo, 'b1').malla!, null, 'Juntar los pasos'), (g) => 'pasos' in pieza(g, 'b1'), false],
  ])('%s', (_que, inicial, hacer, mirar, espera) => {
    const m = nuevo(inicial);
    const antes = m.historial.pasos().length;
    const r = hacer(m) as boolean | { ok: boolean };
    expect(r === true || (r as { ok: boolean }).ok).toBe(true);
    const despues = structuredClone(m.grafo);
    expect(mirar(despues)).toEqual(espera);
    expect(m.historial.pasos().length).toBe(antes + 1);
    m.deshacer();
    expect(m.grafo).toEqual(inicial);
    m.rehacer();
    expect(m.grafo).toEqual(despues);
  });
  it('quitar una pieza se lleva sus relaciones, y sin ninguna el campo no queda; Deshacer las devuelve', () => {
    const m = nuevo();
    m.quitar('b1');
    expect(m.grafo.relaciones!.map((r) => r.id)).toEqual(['rel2']);
    m.quitar('r1');
    expect(m.grafo).not.toHaveProperty('relaciones');
    m.deshacer();
    m.deshacer();
    expect(m.grafo).toEqual(G);
    const { relaciones: _r, ...sin } = structuredClone(G);
    m.reemplazar(sin as GrafoVehiculo);
    expect(m.grafo).not.toHaveProperty('relaciones');
  });
});

describe('lo que no se puede no deja un paso', () => {
  it.each<[string, (m: ModeloVehiculo) => unknown, unknown]>([
    ['relacionar con una pieza que no está', (m) => m.ponerRelacion({ ...SIN_ID, b: { ...SIN_ID.b, pieza: 'zz' } }), { ok: false, motivo: 'nombra una pieza que no está' }],
    ['nombrar una unión que no está', (m) => m.cambiarRelacion('rel3', { union: 'zz' }), { ok: false, motivo: 'la unión que nombra no está' }],
    ['cambiar una que no está', (m) => m.cambiarRelacion('zz', {}), { ok: false, motivo: 'esa relación no está' }],
    ['dejarla igual', (m) => m.apagarRelacion('rel5', true), { ok: false, motivo: 'ya estaba así' }],
    ['quitar una que no está', (m) => m.quitarRelacion('zz'), false],
    ['el color que ya tenía', (m) => m.fijarAspecto(['b1', 'zz'], { color: 'azul' }), false],
    ['quitar el color de quien no tiene', (m) => m.fijarAspecto(['b2'], { color: null }), false],
    ['pasos de una pieza que no está', (m) => m.fijarPasos('zz', pieza(G, 'b1').malla!, PASOS_HUECO_EJEMPLO, 'x'), false],
  ])('%s', (_que, hacer, espera) => {
    const m = nuevo();
    const antes = m.historial.pasos().length;
    expect(hacer(m)).toEqual(espera);
    expect(m.grafo).toEqual(G);
    expect(m.historial.pasos().length).toBe(antes);
  });
});
