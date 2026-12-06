// F10 · BL-T10-SIMETRIA: vehículos de prueba para la simetría.
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';

export const def = cargarCatalogo().obtener;

/** El carro de ejemplo sin las piezas de `fuera` (y sin sus uniones, cables y controles). */
export function sin(g: GrafoVehiculo, fuera: string[]): GrafoVehiculo {
  const f = new Set(fuera);
  return {
    ...structuredClone(g),
    piezas: g.piezas.filter((p) => !f.has(p.uid)).map((p) => structuredClone(p)),
    uniones: g.uniones.filter((u) => !f.has(u.a.pieza) && !f.has(u.b.pieza)).map((u) => structuredClone(u)),
    cables: g.cables.filter((c) => !f.has(c.desde) && !f.has(c.hasta)),
    controles: g.controles.filter((c) => !f.has(c.pieza)),
  };
}

/** El carro de ejemplo con las ruedas de un solo lado (+X): «poner dos ruedas de un lado». */
export const CARRO_UN_LADO = sin(CARRO_EJEMPLO, ['r2', 'r4']);

/** La mitad +X del carro: tres bloques, dos ruedas y la batería. */
export const MEDIO_CARRO = sin(CARRO_EJEMPLO, ['b2', 'b4', 'b6', 'r2', 'r4', 'm1']);

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bloque = (uid: string, x: number, y = 0.25, z = 0): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: true });

/** Un bloque central sobre el plano (`c0`, cruza X = 0) y otro a su derecha (`d1`, en +X), unidos. */
export const CENTRO_Y_LADO: GrafoVehiculo = {
  nombre: 'Centro y lado',
  piezas: [bloque('c0', 0), bloque('d1', 0.5)],
  uniones: [fija('u1', 'c0', 'x+', 'd1', 'x-')],
  cables: [],
  controles: [],
};
