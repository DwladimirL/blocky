// BL-VR-6b: Soldar y «se tocan» con lo elegido también valen cuando un bloque y una pieza esculpida se tocan por una arista, una punta, con caras que no
// son paralelas, cruzadas o una metida en la otra (el caso que quedaba después de BL-VR-6: «2 piezas · no se tocan» con las piezas pegadas en pantalla).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { unionBienFormada } from '../../../src/contratos/vehiculo';
import { contactoCercano, DISTANCIA_TOCAN_M } from '../../../src/editor/contacto-mallas';
import { mallaDePieza } from '../../../src/editor/encaje-superficie';
import { conUnionesDeContacto, unionesPorContacto } from '../../../src/editor/grupo';
import { seTocan } from '../../../src/editor/seleccion';
import { soldar } from '../../../src/vehiculo/soldadura';

const def = cargarCatalogo().obtener;
type V = [number, number, number];
const h = 0.25;
const CUBO: V[] = [[-h, -h, -h], [-h, -h, h], [h, -h, -h], [h, -h, h], [-h, h, -h], [-h, h, h], [h, h, -h], [h, h, h]];
const A: PiezaColocada = { uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
/** Un bloque esculpido: cada vértice del cubo pasa por `f`. */
function esculpido(pos: V, f: (v: V) => V, rot: V = [0, 0, 0]): PiezaColocada {
  return { uid: 'b', tipo: 'bloque', posicion: pos, rotacion: rot, enGrilla: false, esculpido: { puntos: CUBO.map((v, i) => ({ id: `v${i}`, posicion: f(v) })), huecos: [] } };
}
const grafo = (b: PiezaColocada): GrafoVehiculo => ({ nombre: 'vr6b', piezas: [structuredClone(A), b], uniones: [], cables: [], controles: [] });
/** Ahusada hacia −X: la base en +X (0,5 × 0,5) y la punta (1 × 1 cm, menos que el área mínima de cara con cara) 0,5 m hacia −X. */
const haciaMenosX = ([x, y, z]: V): V => (x < 0 ? [-h - 0.5, y * 0.02, z * 0.02] : [x, y, z]);

describe('BL-VR-6b · se tocan sin apoyarse cara con cara', () => {
  const casos: [string, PiezaColocada][] = [
    // La punta de la ahusada clavada 1 cm en la cara +X del bloque.
    ['por la punta', esculpido([0.99, 0.25, 0], haciaMenosX)],
    // Girada 45° sobre Y: solo una arista vertical llega a la cara +X del bloque.
    ['por una arista', esculpido([0.25 + h * Math.SQRT2 - 0.005, 0.25, 0], (v) => v, [0, 45, 0])],
    // Caras que no son paralelas (20°) y apenas se cruzan.
    ['caras no paralelas', esculpido([0.5, 0.25, 0], (v) => v, [0, 20, 0])],
    // Metida 15 cm en el bloque.
    ['encimada 15 cm', esculpido([0.35, 0.25, 0], (v) => v)],
  ];
  for (const [nombre, b] of casos) {
    it(`${nombre}: se tocan y Soldar las funde`, () => {
      const g = grafo(b);
      expect(seTocan(g, def, 'a', 'b')).toBe(true);
      expect(seTocan(g, def, 'b', 'a')).toBe(true);
      const con = conUnionesDeContacto(g, def, ['a', 'b']);
      expect(con.uniones).toHaveLength(1);
      expect(con.uniones[0]!.tipo).toBe('fija');
      expect(unionBienFormada(con.uniones[0]!)).toBe(true);
      const r = soldar(con, def, ['a', 'b']);
      expect(r.ok).toBe(true);
    });
  }

  it('una pieza entera dentro de otra también se toca', () => {
    const grande: PiezaColocada = { uid: 'a', tipo: 'bloque', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [3, 3, 3], ahusado: 0, densidadKgM3: 120 } };
    const chica = esculpido([0, 0.5, 0], ([x, y, z]) => [x * 0.2, y * 0.2, z * 0.2]);
    const g: GrafoVehiculo = { nombre: 'x', piezas: [grande, chica], uniones: [], cables: [], controles: [] };
    const c = contactoCercano(mallaDePieza(def('bloque')!, grande), mallaDePieza(def('bloque')!, chica));
    expect(c?.encimadas).toBe(true);
    expect(seTocan(g, def, 'a', 'b')).toBe(true);
  });

  it(`a más de ${DISTANCIA_TOCAN_M * 100} cm no se tocan, ni por la punta`, () => {
    const g = grafo(esculpido([1.05, 0.25, 0], haciaMenosX));
    expect(seTocan(g, def, 'a', 'b')).toBe(false);
    expect(conUnionesDeContacto(g, def, ['a', 'b'])).toBe(g);
  });

  it('colocar y mover un grupo siguen uniendo solo caras apoyadas (una arista no crea uniones solas)', () => {
    expect(unionesPorContacto(grafo(esculpido([0.25 + h * Math.SQRT2 - 0.005, 0.25, 0], (v) => v, [0, 45, 0])), def, new Set(['b']))).toHaveLength(0);
  });

  it('una rueda pegada a un bloque no se suelda: sigue siendo «no se tocan» para Soldar (se une con «Unir»)', () => {
    const rueda: PiezaColocada = { uid: 'b', tipo: 'rueda', posicion: [0.4, 0.25, 0], rotacion: [0, 0, 0], enGrilla: false };
    expect(seTocan(grafo(rueda), def, 'a', 'b')).toBe(false);
  });
});

describe('BL-VR-6b · piezas soldadas (boceto extruido, fusionadas)', () => {
  it('se tocan si cualquier parte del grupo soldado toca la otra pieza', () => {
    const lejos: PiezaColocada = { uid: 'c', tipo: 'bloque', posicion: [1, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, soldadura: 's1' };
    const cerca: PiezaColocada = { uid: 'b', tipo: 'bloque', posicion: [0.5, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, soldadura: 's1' };
    const g: GrafoVehiculo = {
      nombre: 's',
      piezas: [structuredClone(A), cerca, lejos],
      uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b', punto: 'x+' }, b: { pieza: 'c', punto: 'x-' } }],
      cables: [],
      controles: [],
    };
    // Se eligió la parte lejana del grupo: antes daba «no se tocan».
    expect(seTocan(g, def, 'a', 'c')).toBe(true);
    const r = soldar(conUnionesDeContacto(g, def, ['a', 'c']), def, ['a', 'c']);
    expect(r.ok).toBe(true);
  });
});
