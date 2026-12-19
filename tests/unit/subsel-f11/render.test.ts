// F11 · BL-T11-SUBSEL: qué vértice, arista o cara hay bajo el dedo (`subelementoBajo`, solo lo que mira a la cámara) y qué dibuja la capa de lo elegido
// (`Seleccion.md` v4); los convexos al soltar (`conConvexosDeMalla`) y la espera fuera del cuadro (`programarFueraDelCuadro`).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { conConvexosDeMalla, programarFueraDelCuadro } from '../../../src/editor/taller/tipos';
import { dibujoDeElegidos, mallaEnVehiculo, segmentosDeMalla, subelementoBajo } from '../../../src/render/subelementos';
import { bloqueConMalla, malla } from './ayuda';

/** Una cámara ortográfica que mira desde +Y hacia abajo: x de pantalla = 400 + 1000·X, y de pantalla = 400 + 1000·Z (1 px por mm). */
const deArriba = (p: Vec3) => ({ x: 400 + 1000 * p[0], y: 400 + 1000 * p[2] });
const rayoArriba = (x: number, y: number) => ({ origen: [(x - 400) / 1000, 10, (y - 400) / 1000] as Vec3, dir: [0, -1, 0] as Vec3 });

describe('F11 · subelemento bajo el puntero', () => {
  const t = bloqueConMalla();
  const p = t.modelo.vista.piezas[0]!;
  const m = mallaEnVehiculo(p)!;

  it('la malla en el marco del vehículo: el vértice 7 del Bloque en (0,5; 0,5; 0,5) m', () => {
    expect(m.vertices.get(7)).toEqual([0.5, 0.5, 0.5]);
    expect(mallaEnVehiculo({ ...p, malla: undefined })).toBeNull();
  });

  it('desde arriba: el centro de la pieza es la cara de arriba; una esquina, su vértice; el medio de un borde, su arista', () => {
    // El Bloque va de 0 a 500 mm en X y en Z: en pantalla, de 400 a 900 px.
    expect(subelementoBajo(m, deArriba, rayoArriba(650, 650), 650, 650, null, 16)).toEqual({ clase: 'cara', id: 10 });
    expect(subelementoBajo(m, deArriba, rayoArriba(898, 899), 898, 899, null, 16)).toEqual({ clase: 'vertice', id: 7 });
    expect(subelementoBajo(m, deArriba, rayoArriba(650, 897), 650, 897, null, 16)).toEqual({ clase: 'arista', id: '6-7' });
    // Fuera de la pieza no hay nada.
    expect(subelementoBajo(m, deArriba, rayoArriba(100, 100), 100, 100, null, 16)).toBeNull();
  });

  it('con la clase del segmento, solo esa clase (la cara de abajo, que no mira a la cámara, nunca)', () => {
    expect(subelementoBajo(m, deArriba, rayoArriba(898, 899), 898, 899, 'cara', 16)).toEqual({ clase: 'cara', id: 10 });
    expect(subelementoBajo(m, deArriba, rayoArriba(650, 650), 650, 650, 'vertice', 16)).toBeNull();
    expect(subelementoBajo(m, deArriba, rayoArriba(650, 405), 650, 405, 'arista', 16)).toEqual({ clase: 'arista', id: '2-3' });
    // Los vértices de abajo caen en el mismo píxel que los de arriba, pero solo tocan caras de atrás o de canto: gana el de arriba.
    expect(subelementoBajo(m, deArriba, rayoArriba(400, 400), 400, 400, 'vertice', 16)).toEqual({ clase: 'vertice', id: 2 });
  });

  it('lo que se dibuja: 12 aristas del Bloque; una cara elegida da 2 triángulos y su borde; un vértice, un punto', () => {
    expect(segmentosDeMalla(m).length).toBe(12 * 6);
    const c = dibujoDeElegidos(m, { clase: 'cara', ids: [10] });
    expect(c.caras.length).toBe(2 * 9);
    expect(c.aristas.length).toBe(4 * 6);
    expect(dibujoDeElegidos(m, { clase: 'vertice', ids: [7] }).vertices).toEqual([0.5, 0.5, 0.5]);
    expect(dibujoDeElegidos(m, { clase: 'arista', ids: ['6-7', '3-7'] }).aristas.length).toBe(12);
    expect(dibujoDeElegidos(m, null)).toEqual({ vertices: [], aristas: [], caras: [] });
  });
});

describe('F11 · convexos al soltar, fuera del cuadro', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('conConvexosDeMalla calcula los convexos de las piezas que cambiaron y no toca el grafo de entrada', () => {
    const t = bloqueConMalla();
    const g = t.modelo.grafo;
    const r = conConvexosDeMalla(g, [t.uid]);
    expect(r.avisos).toEqual([]);
    const conv = r.grafo.piezas[0]!.malla!.convexos!;
    expect(conv.length).toBeGreaterThan(0);
    expect(g.piezas[0]!.malla!.convexos).toBeUndefined();
    // Una que ya los tiene, o que no se pidió, queda igual (el mismo objeto).
    expect(conConvexosDeMalla(r.grafo, [t.uid]).grafo.piezas[0]).toBe(r.grafo.piezas[0]);
    expect(conConvexosDeMalla(g, []).grafo.piezas[0]).toBe(g.piezas[0]);
    expect(malla(t.modelo, t.uid).convexos).toBeUndefined();
  });

  it('programarFueraDelCuadro no corre en el mismo turno; cancelar lo evita', async () => {
    const f = vi.fn();
    programarFueraDelCuadro(f);
    expect(f).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 20));
    expect(f).toHaveBeenCalledTimes(1);
    const g = vi.fn();
    programarFueraDelCuadro(g)();
    await new Promise((r) => setTimeout(r, 20));
    expect(g).not.toHaveBeenCalled();
  });
});
