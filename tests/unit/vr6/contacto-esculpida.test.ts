// BL-VR-6: un bloque y una pieza esculpida que se ven apoyados cara con cara tienen que contar como «se tocan», y Soldar tiene que poder fundirlos.
// Antes solo contaba que el centro de una cara (su punto del catálogo) cayera en la otra: una base esculpida torcida, una pieza corrida a medias
// o 3 cm de hueco o de encimado daban «2 piezas · no se tocan» y Soldar decía que no estaban unidas.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { PUNTO_LIBRE, unionBienFormada } from '../../../src/contratos/vehiculo';
import { contactoEntreMallas, mallaDePieza } from '../../../src/editor/encaje-superficie';
import { conUnionesDeContacto, unionesPorContacto } from '../../../src/editor/grupo';
import { seTocan } from '../../../src/editor/seleccion';
import { soldar } from '../../../src/vehiculo/soldadura';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo().obtener;
type V = [number, number, number];
const h = 0.25;
const CUBO: V[] = [[-h, -h, -h], [-h, -h, h], [h, -h, -h], [h, -h, h], [-h, h, -h], [-h, h, h], [h, h, -h], [h, h, h]];
/** El bloque `b` con la cara +X llevada a una punta 0,5 m más allá (la «suspensión» ahusada), y la base cambiada por `base` si se da. */
function ahusada(pos: V, base: (v: V, i: number) => V = (v) => v, rot: V = [0, 0, 0]): PiezaColocada {
  const puntos = CUBO.map((v, i) => ({ id: `v${i}`, posicion: (v[0] > 0 ? [h + 0.5, v[1] * 0.2, v[2] * 0.2] : base(v, i)) as V }));
  return { uid: 'b', tipo: 'bloque', posicion: pos, rotacion: rot, enGrilla: false, esculpido: { puntos, huecos: [] } };
}
const A: PiezaColocada = { uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
const grafo = (b: PiezaColocada): GrafoVehiculo => ({ nombre: 'vr6', piezas: [structuredClone(A), b], uniones: [], cables: [], controles: [] });

describe('BL-VR-6 · contacto de un bloque con una pieza esculpida', () => {
  const casos: [string, PiezaColocada][] = [
    ['base torcida (un vértice de la base 10 cm afuera)', ahusada([0.5, 0.25, 0], (v, i) => (i === 4 ? [v[0] - 0.1, v[1], v[2]] : v))],
    ['corrida a medias (30 cm en Z: ningún centro de cara cae en la otra)', ahusada([0.5, 0.25, 0.3])],
    ['3 cm de hueco', ahusada([0.53, 0.25, 0])],
    ['3 cm encimada', ahusada([0.47, 0.25, 0])],
  ];
  for (const [nombre, b] of casos) {
    it(`${nombre}: se tocan en los dos sentidos y Soldar las funde`, () => {
      const g = grafo(b);
      expect(seTocan(g, def, 'a', 'b')).toBe(true);
      expect(seTocan(g, def, 'b', 'a')).toBe(true);
      expect(soldar(g, def, ['a', 'b']).ok).toBe(false);
      const conUnion = conUnionesDeContacto(g, def, ['a', 'b']);
      expect(conUnion.uniones).toHaveLength(1);
      const u = conUnion.uniones[0]!;
      expect(u.tipo).toBe('fija');
      expect(unionBienFormada(u)).toBe(true);
      expect([u.a.punto, u.b.punto]).toContain(PUNTO_LIBRE);
      const r = soldar(conUnion, def, ['a', 'b']);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const [pa, pb] = ['a', 'b'].map((x) => r.grafo.piezas.find((p) => p.uid === x)!);
      expect(pa!.soldadura).toBeDefined();
      expect(pa!.soldadura).toBe(pb!.soldadura);
      // La unión nueva sobrevive guardar y abrir el plano.
      const leido = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(r.grafo))), (t) => !!def(t));
      expect(leido.ok && leido.grafo.uniones.length).toBe(1);
    });
  }

  it('a 10 cm no se tocan: Soldar dice qué hacer, sin hablar de «unión fija»', () => {
    const g = grafo(ahusada([0.6, 0.25, 0]));
    expect(seTocan(g, def, 'a', 'b')).toBe(false);
    expect(conUnionesDeContacto(g, def, ['a', 'b'])).toBe(g);
    const r = soldar(g, def, ['a', 'b']);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toMatch(/no se tocan/);
      expect(r.motivo).toMatch(/Unir/);
    }
  });

  it('dos piezas que solo comparten una arista no se tocan', () => {
    const b: PiezaColocada = { uid: 'b', tipo: 'bloque', posicion: [0.5, 0.25, 0.5], rotacion: [0, 0, 0], enGrilla: false };
    expect(contactoEntreMallas(mallaDePieza(def('bloque')!, A), mallaDePieza(def('bloque')!, b))).toBeNull();
  });

  it('entre bloques de fábrica bien apoyados no cambia nada: una sola unión por el punto del catálogo', () => {
    const b: PiezaColocada = { uid: 'b', tipo: 'bloque', posicion: [0.5, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
    const us = unionesPorContacto(grafo(b), def, new Set(['b']));
    expect(us).toHaveLength(1);
    expect(us[0]!.a.punto).not.toBe(PUNTO_LIBRE);
    expect(us[0]!.b.punto).not.toBe(PUNTO_LIBRE);
  });
});
