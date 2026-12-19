// F13 · BL-T13-DANO: la abolladura dibujada (D-116, D-118): copia subdividida y hundida, con tope de triángulos y sin tocar la malla ni el grafo (D-11).
import { BoxGeometry, BufferAttribute, CylinderGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { DanoEnPrueba } from '../../../src/fisica/dano';
import { mallaAbollada, PROFUNDIDAD_MAX_FRACCION } from '../../../src/render/dano';

const posiciones = (g: { getAttribute(n: string): unknown }) => Array.from((g.getAttribute('position') as BufferAttribute).array as ArrayLike<number>);

/** Distancia más corta de un vértice de la malla al centro de la cara +X (0,25, 0, 0). */
function hundimientoEnCara(g: { getAttribute(n: string): unknown }): number {
  const p = posiciones(g);
  let minX = Infinity;
  for (let i = 0; i < p.length; i += 3) if (p[i]! > 0 && Math.hypot(p[i + 1]!, p[i + 2]!) < 1e-3) minX = Math.min(minX, p[i]!);
  return 0.25 - minX;
}

describe('abolladura dibujada', () => {
  it('hunde alrededor del punto, hacia adentro, y más con más abolladura', () => {
    const caja = new BoxGeometry(0.5, 0.5, 0.5);
    const media = mallaAbollada(caja, 0.5, [0.25, 0, 0]);
    const toda = mallaAbollada(caja, 1, [0.25, 0, 0]);
    expect(hundimientoEnCara(media.geometria)).toBeGreaterThan(0.01);
    expect(hundimientoEnCara(toda.geometria)).toBeGreaterThan(hundimientoEnCara(media.geometria));
    // Lo más hondo: abolladura 1 = 40 % de la media medida más corta, y nunca atraviesa la pieza.
    expect(toda.profundidadM).toBeCloseTo(PROFUNDIDAD_MAX_FRACCION * 0.25, 9);
    expect(hundimientoEnCara(toda.geometria)).toBeLessThanOrEqual(toda.profundidadM + 1e-6);
    // Lejos del golpe (la cara −X) no se mueve.
    const p = posiciones(toda.geometria);
    for (let i = 0; i < p.length; i += 3) if (p[i]! < -0.2499) expect(p[i]!).toBeCloseTo(-0.25, 6);
  });

  it('no pasa el tope de triángulos (D-118), con el de la malla o uno más chico', () => {
    for (const geo of [new BoxGeometry(0.5, 0.5, 0.5), new BoxGeometry(4, 0.2, 2, 3, 1, 2), new CylinderGeometry(0.35, 0.35, 0.25, 24)]) {
      const r = mallaAbollada(geo, 1, [0, 0.1, 0]);
      expect(r.triangulos).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
      expect(r.triangulos).toBe(posiciones(r.geometria).length / 9);
      const chico = mallaAbollada(geo, 1, [0, 0.1, 0], { topeTriangulos: 500 });
      expect(chico.triangulos).toBeLessThanOrEqual(Math.max(500, geo.index ? geo.index.count / 3 : 0));
    }
    // Una caja de 12 triángulos llega a 3 072 en cuatro niveles como mucho.
    expect(mallaAbollada(new BoxGeometry(0.5, 0.5, 0.5), 1, [0.25, 0, 0]).niveles).toBeLessThanOrEqual(4);
  });

  it('sin grietas: cada arista de la copia la comparten dos triángulos (malla cerrada)', () => {
    const r = mallaAbollada(new BoxGeometry(0.5, 0.5, 0.5), 1, [0.25, 0.1, 0.05]);
    const p = posiciones(r.geometria);
    const k = (i: number) => `${Math.round(p[i]! * 1e5)},${Math.round(p[i + 1]! * 1e5)},${Math.round(p[i + 2]! * 1e5)}`;
    const aristas = new Map<string, number>();
    for (let t = 0; t < p.length; t += 9) {
      const v = [k(t), k(t + 3), k(t + 6)];
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
        const e = [v[a]!, v[b]!].sort().join('|');
        aristas.set(e, (aristas.get(e) ?? 0) + 1);
      }
    }
    expect([...aristas.values()].every((n) => n === 2)).toBe(true);
  });

  it('abolladura 0 da una copia igual, y la malla original no cambia', () => {
    const caja = new BoxGeometry(0.5, 0.5, 0.5);
    const antes = posiciones(caja);
    const igual = mallaAbollada(caja, 0, [0.25, 0, 0]);
    expect(igual.niveles).toBe(0);
    expect(igual.geometria).not.toBe(caja);
    mallaAbollada(caja, 1, [0.25, 0, 0]);
    expect(posiciones(caja)).toEqual(antes);
    expect(caja.boundingBox).toBeNull();
  });

  it('del golpe al dibujo sin tocar el grafo (D-11)', () => {
    const grafo: GrafoVehiculo = {
      nombre: 'uno',
      piezas: [{ uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, material: 'madera' }],
      uniones: [],
      cables: [],
      controles: [],
    };
    const antes = JSON.stringify(grafo);
    const buscar = (t: string) => CATALOGO_EJEMPLO.piezas.find((p) => p.id === t);
    const d = new DanoEnPrueba(grafo, buscar);
    d.paso([{ pieza: 'a', fuerzaN: 1e6, punto: [0.25, 0.25, 0] }], (_u, x) => [x[0], x[1] - 0.25, x[2]], 1 / 60);
    const e = d.estadoDe('a');
    expect(e.abolladura).toBeGreaterThan(0);
    const r = mallaAbollada(new BoxGeometry(0.5, 0.5, 0.5), e.abolladura, e.punto!);
    expect(r.profundidadM).toBeGreaterThan(0);
    expect(new Vector3(...e.punto!).x).toBeCloseTo(0.25, 9);
    expect(JSON.stringify(grafo)).toBe(antes);
  });
});
