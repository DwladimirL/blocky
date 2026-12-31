// F22 (relaciones): lo que se toca de una pieza y cómo se vuelve a encontrar.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { ponerReferencia, referenciasDe, tocar } from '../../../src/relaciones/referencia';
import { formaDePieza } from '../../../src/relaciones/forma';
import { def, escalado, grafo, pieza, ref } from './ayudas';

const cuantas = (tipo: string, mas = {}) => {
  const g = grafo([pieza('a', tipo, [0, 0, 0], mas)]);
  return (['cara', 'eje', 'arista', 'punto'] as const).map((c) => referenciasDe(g, def, 'a', c).length);
};

describe('lo que tiene una pieza', () => {
  it('un bloque: 6 caras, 12 bordes y 8 esquinas; ahusado, también', () => {
    expect(cuantas('bloque')).toEqual([6, 0, 12, 8]);
    expect(cuantas('bloque', { parametros: { escala: [1, 1, 1], ahusado: 0.5, densidadKgM3: 500 } })).toEqual([6, 0, 12, 8]);
  });
  it('una rueda: dos caras y un eje, con la medida que se le eligió', () => {
    expect(cuantas('rueda')).toEqual([2, 1, 0, 0]);
    const g = grafo([pieza('a', 'rueda', [0, 0, 0], { rueda: { radioM: 0.4, anchoM: 0.3 } })]);
    const eje = ref(g, 'a', 'eje');
    expect(eje.radioM).toBeCloseTo(0.4, 3);
    expect(eje.largoM).toBeCloseTo(0.3, 3);
  });
  it('un agujero hecho en un bloque: su eje, su radio y que es hueco', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0], { esculpido: { puntos: formaCaja(), huecos: [{ id: 'h', tipo: 'cilindro', posicion: [0.1, 0, 0], radio: 0.05, largo: 1, eje: 'y' }] } })]);
    const l = referenciasDe(g, def, 'a', 'eje');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ hueco: true });
    expect(l[0]!.radioM).toBeCloseTo(0.05, 3);
    expect(l[0]!.punto.x).toBeCloseTo(0.1, 5);
    expect(referenciasDe(g, def, 'a', 'cara')).toHaveLength(6);
    expect(referenciasDe(g, def, 'a', 'arista')).toHaveLength(12);
  });
  it('la segunda vez sale de la memoria: mover la pieza no rehace su forma', () => {
    const a = pieza('a', 'viga', [0, 0, 0]);
    expect(formaDePieza(def('viga')!, { ...a, posicion: [3, 1, 2], rotacion: [10, 20, 30] })).toBe(formaDePieza(def('viga')!, a));
  });
  it('de la espejada, la forma reflejada', () => {
    const conPunta = (espejada?: true) => {
      const puntos = formaCaja().map((p) => (p.id === 'v7' ? { ...p, posicion: [0.4, 0.25, 0.25] as Vec3 } : p));
      return referenciasDe(grafo([pieza('a', 'bloque', [0, 0, 0], { esculpido: { puntos, huecos: [] }, ...(espejada ? { espejada } : {}) })]), def, 'a', 'punto').map((r) => r.punto.x);
    };
    expect(Math.max(...conPunta())).toBeCloseTo(0.4, 6);
    expect(Math.min(...conPunta(true))).toBeCloseTo(-0.4, 6);
  });
});

/** Las esquinas de la caja de 0,5 m, como las nombra el contrato. */
function formaCaja() {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: `v${i}`, posicion: [i & 2 ? 0.25 : -0.25, i & 4 ? 0.25 : -0.25, i & 1 ? 0.25 : -0.25] as Vec3 }));
}

describe('tocar', () => {
  const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('v', 'viga', [3, 0, 0])]);
  const bajar = (x: number, z: number, op = {}) => tocar(g, def, { origen: [x, 5, z], dir: [0, -1, 0] }, op);
  it('la cara; cerca del borde, el borde; cerca de la esquina, la esquina', () => {
    expect(bajar(0.1, 0.05, { imanM: 0.02 })).toMatchObject({ clase: 'cara', ref: { pieza: 'a', puntoMm: [0, 250, 0], direccion: [0, 1, 0] } });
    expect(bajar(0.24, 0.05, { imanM: 0.02 })).toMatchObject({ clase: 'arista', ref: { puntoMm: [250, 250, 0], direccion: [0, 0, 1] } });
    expect(bajar(0.24, 0.24, { imanM: 0.02 })).toMatchObject({ clase: 'punto', ref: { puntoMm: [250, 250, 250] } });
    expect(bajar(0.24, 0.24, { imanM: 0.02, clases: ['cara'] })).toMatchObject({ clase: 'cara' });
    expect(bajar(9, 9)).toBeNull();
  });
  it('la boca de un agujero da su eje, con su conector', () => {
    const r = tocar(g, def, { origen: [3.2, 0.01, 5], dir: [0, 0, -1] });
    expect(r).toMatchObject({ clase: 'eje', hueco: true, ref: { pieza: 'v', conector: 'agujero-3' } });
  });
  it('lo ignorado se atraviesa', () => {
    expect(bajar(0.1, 0.05, { ignorar: new Set(['a']) })).toBeNull();
  });
});

describe('volver a encontrar', () => {
  it('sigue a la pieza movida y girada, y a la cara de una estirada', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0])]);
    const r = ref(g, 'a', 'cara', [0, 1, 0]).ref;
    const girada = ponerReferencia(grafo([pieza('a', 'bloque', [1, 2, 3], { rotacion: [0, 0, 90] })]), def, r)!;
    expect(girada.direccion!.x).toBeCloseTo(-1, 6);
    expect(girada.punto.x).toBeCloseTo(0.75, 6);
    expect(ponerReferencia(grafo([pieza('a', 'bloque', [0, 0, 0], escalado([1, 4, 1]))]), def, r)!.punto.y).toBeCloseTo(1, 6);
  });
  it('perdida si no está la pieza o ya no tiene nada que mire así', () => {
    const g = grafo([pieza('a', 'bloque', [0, 0, 0])]);
    const r = ref(g, 'a', 'cara', [0, 0, 1]).ref;
    expect(ponerReferencia(grafo([]), def, r)).toBeNull();
    expect(ponerReferencia(grafo([pieza('a', 'rueda', [0, 0, 0])]), def, r)).toBeNull();
  });
  it('la referencia se puede guardar en JSON y sigue igual', () => {
    const g = grafo([pieza('v', 'viga', [0, 0, 0])]);
    for (const c of ['cara', 'eje', 'arista', 'punto'] as const) {
      for (const x of referenciasDe(g, def, 'v', c)) expect(ponerReferencia(g, def, JSON.parse(JSON.stringify(x.ref)))!.punto.distanceTo(x.punto)).toBeLessThan(1e-6);
    }
  });
});
