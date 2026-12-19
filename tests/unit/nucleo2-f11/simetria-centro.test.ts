// BL-T11-NUCLEO2: la gemela de Volteado y del espejo en vivo lleva la malla moldeada (queda reflejada en X = 0 por su marca `espejada`), y el centro de
// masa de una pieza con malla es el centroide de su malla.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { centroDeMasa, centroDePieza } from '../../../src/fisica/ruedas';
import { mover, verticesEnVehiculo } from './comun';

const def = cargarCatalogo().obtener;
const BLOQUE = def('bloque')!;
const pieza = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'a', tipo: 'bloque', posicion: [1, 0.25, 0.5], rotacion: [0, 30, 0], enGrilla: false, ...extra });
const grafo = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio('Prueba'), piezas });

/** El Bloque alargado hacia +X local (forma moldeada asimétrica), 500 × 500 × 500 → 700 × 500 × 500 corrido 100 mm. */
const alargada = mover(mallaCaja(700, 500, 500), [100, 0, 0]);

/** ¿Los vértices de `b` son el reflejo en X = 0 de los de `a` (mismo id)? */
function esReflejo(a: PiezaColocada, b: PiezaColocada): void {
  const va = verticesEnVehiculo(a);
  const vb = verticesEnVehiculo(b);
  expect(vb.size).toBe(va.size);
  for (const [id, p] of va) {
    const q = vb.get(id)!;
    expect(q[0]).toBeCloseTo(-p[0], 3);
    expect(q[1]).toBeCloseTo(p[1], 3);
    expect(q[2]).toBeCloseTo(p[2], 3);
  }
}

describe('simetria.ts copia la malla a la gemela', () => {
  it('Volteado: la gemela tiene la misma malla (mismos ids) y en el vehículo queda reflejada en X = 0', () => {
    const original = pieza({ malla: alargada });
    const r = duplicarVolteado(grafo(original), def, ['a']);
    if (!r.ok) throw new Error(r.motivo);
    const copia = r.grafo.piezas.find((p) => p.uid === r.piezas[0])!;
    expect(copia.malla).toEqual(alargada);
    expect(copia.malla).not.toBe(r.grafo.piezas.find((p) => p.uid === 'a')!.malla);
    expect(copia.espejada).toBe(true);
    esReflejo(original, copia);
  });

  it('espejo en vivo: moldear la original repite la malla nueva en la gemela', () => {
    const r = duplicarVolteado(grafo(pieza()), def, ['a']);
    if (!r.ok) throw new Error(r.motivo);
    const antes = r.grafo;
    const despues = structuredClone(antes);
    despues.piezas.find((p) => p.uid === 'a')!.malla = alargada;
    const e = aplicarEspejo(antes, despues, def);
    if (!e.ok) throw new Error(e.motivo);
    const a = e.grafo.piezas.find((p) => p.uid === 'a')!;
    const gem = e.grafo.piezas.find((p) => p.uid === a.gemela)!;
    expect(gem.malla).toEqual(alargada);
    esReflejo(a, gem);
  });

  it('sin malla, la gemela tampoco tiene (quitarla en la original la quita en la gemela)', () => {
    const r = duplicarVolteado(grafo(pieza({ malla: alargada })), def, ['a']);
    if (!r.ok) throw new Error(r.motivo);
    const despues = structuredClone(r.grafo);
    delete despues.piezas.find((p) => p.uid === 'a')!.malla;
    const e = aplicarEspejo(r.grafo, despues, def);
    if (!e.ok) throw new Error(e.motivo);
    expect(e.grafo.piezas.every((p) => p.malla === undefined)).toBe(true);
  });
});

describe('ruedas.ts · centroDePieza con malla', () => {
  it('sin malla, el origen de la pieza (como antes)', () => {
    const c = centroDePieza(BLOQUE, pieza({ rotacion: [0, 0, 0] }));
    expect(c.toArray()).toEqual([1, 0.25, 0.5]);
  });

  it('con malla corrida 100 mm hacia +X local: el centroide, girado con la pieza', () => {
    const sinGiro = centroDePieza(BLOQUE, pieza({ rotacion: [0, 0, 0], malla: alargada }));
    expect(sinGiro.x).toBeCloseTo(1.1, 9);
    expect(sinGiro.y).toBeCloseTo(0.25, 9);
    expect(sinGiro.z).toBeCloseTo(0.5, 9);
    // Girada 90° en Y: +X local apunta a −Z del vehículo.
    const girada = centroDePieza(BLOQUE, pieza({ rotacion: [0, 90, 0], malla: alargada }));
    expect(girada.x).toBeCloseTo(1, 6);
    expect(girada.z).toBeCloseTo(0.4, 6);
  });

  it('espejada: el centroide se refleja en X local; la gemela de Volteado tiene el centro en el reflejo del de la original', () => {
    const esp = centroDePieza(BLOQUE, pieza({ rotacion: [0, 0, 0], malla: alargada, espejada: true }));
    expect(esp.x).toBeCloseTo(0.9, 9);
    const r = duplicarVolteado(grafo(pieza({ malla: alargada })), def, ['a']);
    if (!r.ok) throw new Error(r.motivo);
    const [a, b] = r.grafo.piezas;
    const ca = centroDePieza(BLOQUE, a!);
    const cb = centroDePieza(BLOQUE, b!);
    expect(cb.x).toBeCloseTo(-ca.x, 6);
    expect(cb.y).toBeCloseTo(ca.y, 6);
    expect(cb.z).toBeCloseTo(ca.z, 6);
  });

  it('el centro de masa del vehículo se corre hacia el lado moldeado', () => {
    const plano = centroDeMasa(grafo(pieza({ rotacion: [0, 0, 0] })), def);
    const moldeado = centroDeMasa(grafo(pieza({ rotacion: [0, 0, 0], malla: alargada })), def);
    expect(moldeado.x).toBeGreaterThan(plano.x + 0.05);
  });
});
