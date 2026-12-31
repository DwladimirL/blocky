// Las filas de «Relaciones» en el árbol (F22, `RelacionesPosicion.md`).
import { describe, expect, it } from 'vitest';
import { arbolDe, CLAVE_RAIZ, CLAVE_RELACIONES, filasDe, marcaDe, nodoDe, type NodoArbol } from '../../../src/editor/arbol';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { conPistonSuelto, def, pistonRelacionado, U } from './ayudas';

const ultima = (g: GrafoVehiculo): NodoArbol => arbolDe(g, def).at(-1)!;
const nota = (g: GrafoVehiculo) => filasDe(arbolDe(g, def), new Set([CLAVE_RAIZ])).find((f) => f.nodo.uids[0] === U.piston && f.nodo.clase === 'pieza')!.nodo.nota;

describe('árbol con relaciones', () => {
  it('una fila por relación, que elige la pieza que se movió; tocar «Relaciones» no elige nada', () => {
    const n = ultima(pistonRelacionado().grafo);
    expect([n.cuantas, n.uids]).toEqual([2, []]);
    expect(n.hijos.map((h) => [h.nombre, h.uids, h.nota])).toEqual([['Mismo eje · Bloque de motor', [U.piston], undefined], ['Mismo eje · Biela', [U.piston], undefined]]);
    expect(filasDe([n], new Set([CLAVE_RELACIONES])).map((f) => f.nivel)).toEqual([0, 1, 1]);
  });

  it('dice cuál está apagada y a qué pieza le falta', () => {
    const g = pistonRelacionado().grafo;
    expect(nota(g)).toBeUndefined();
    const una = { ...g, relaciones: g.relaciones!.map((r, i) => (i ? { ...r, apagada: true as const } : r)) };
    expect(ultima(una).hijos.map((h) => h.nota)).toEqual([undefined, 'apagada']);
    expect(nota(una)).toBe('le falta');
    expect(nota({ ...g, relaciones: g.relaciones!.map((r) => ({ ...r, apagada: true as const })) })).toBe('suelta');
  });

  it('lo elegido en la escena lleva a la fila de la pieza, no a la de su relación', () => {
    const a = arbolDe(pistonRelacionado().grafo, def);
    expect(nodoDe(a, [U.piston])!.clase).toBe('pieza');
    expect(marcaDe(a.at(-1)!.hijos[0]!, new Set([U.piston]))).toBe('todo');
  });

  it('sin relaciones, el árbol es el de siempre', () => {
    const g = conPistonSuelto();
    expect(ultima(g).hijos).toEqual([]);
    expect(nota(g)).toBeUndefined();
  });
});
