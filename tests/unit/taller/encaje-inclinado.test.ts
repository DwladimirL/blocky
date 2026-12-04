// Nodo `editor-construccion` (BL-VR-3): encajar sobre una pieza inclinada. La pieza nueva se alinea en los ejes de la pieza objetivo
// (snap to local axes), cara con cara, y no choca por un giro mal redondeado a 15°.
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { candidataEnPunto, grafoCon, orientarEnPunto, puntosLibres } from '../../../src/editor/candidata';
import { girarPieza } from '../../../src/editor/giro';
import { puntosEnVehiculo } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;

/** Un bloque solo, girado con los pasos dados (como en el taller, con el botón de giro). */
function inclinado(pasos: ['x' | 'y' | 'z', number][]): GrafoVehiculo {
  let g: GrafoVehiculo = { ...grafoVacio('inclinado'), piezas: [{ uid: 'a', tipo: 'bloque', posicion: [0, 1, 0], rotacion: [0, 0, 0], enGrilla: true }] };
  for (const [eje, grados] of pasos) {
    const r = girarPieza(g, def, 'a', eje, grados);
    if (!r.ok) throw new Error(r.motivo);
    g = r.grafo;
  }
  return g;
}

const GIROS: ['x' | 'y' | 'z', number][][] = [[['x', 15]], [['z', -15]], [['x', 15], ['y', 15]], [['z', 15], ['y', 15]], [['x', 30], ['y', 15]], [['x', 45], ['z', 15]]];

describe('taller · encajar sobre una pieza inclinada', () => {
  for (const pasos of GIROS) {
    const g = inclinado(pasos);
    const rot = g.piezas[0]!.rotacion;
    it(`un bloque encaja en las 6 caras de un bloque girado ${JSON.stringify(rot)}, con su mismo giro y cara con cara`, () => {
      const libres = puntosLibres(g, def);
      expect(libres).toHaveLength(6);
      for (const p of libres) {
        const c = candidataEnPunto(g, def, 'bloque', p)!;
        expect(c.valida, `cara ${p.id}: ${c.motivo}`).toBe(true);
        expect(c.pieza.rotacion).toEqual(rot);
        // El punto de la pieza nueva cae sobre el del objetivo y mira de frente.
        const mio = puntosEnVehiculo(def('bloque')!, c.pieza).find((x) => x.id === c.uniones[0]!.b.punto)!;
        expect(mio.posicion.distanceTo(p.posicion)).toBeLessThan(0.002);
        expect(mio.normal.dot(p.normal)).toBeLessThan(-0.9999);
      }
    });
  }

  it('encima del bloque encajado se puede seguir apilando (la torre inclinada crece)', () => {
    let g = inclinado([['x', 15], ['y', 15]]);
    for (let i = 0; i < 3; i++) {
      const ultimo = g.piezas[g.piezas.length - 1]!.uid;
      const arriba = puntosLibres(g, def).find((p) => p.pieza === ultimo && p.id === 'y+')!;
      const c = candidataEnPunto(g, def, 'bloque', arriba)!;
      expect(c.valida, c.motivo).toBe(true);
      g = grafoCon(g, c);
    }
    expect(g.piezas).toHaveLength(4);
  });

  it('una rueda en el costado de un bloque inclinado queda con el eje perpendicular a la cara', () => {
    const g = inclinado([['z', 15]]);
    const lado = puntosLibres(g, def).find((p) => p.id === 'x+')!;
    const c = candidataEnPunto(g, def, 'rueda', lado)!;
    expect(c.valida, c.motivo).toBe(true);
    const mio = puntosEnVehiculo(def('rueda')!, c.pieza).find((x) => x.id === c.uniones[0]!.b.punto)!;
    expect(mio.normal.dot(lado.normal)).toBeLessThan(-0.9999);
  });

  it('sin giro, el resultado es el de siempre: el punto que mira de frente y giro cero', () => {
    const r = orientarEnPunto(def('bloque')!.puntosUnion, new Vector3(0, 1, 0), new Quaternion());
    expect(r?.mio.id).toBe('y-');
    expect(r?.rotacion).toEqual([0, 0, 0] as Vec3);
    expect(r?.errorGrados).toBe(0);
  });
});
