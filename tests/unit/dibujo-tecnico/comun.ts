// BL-MJ-15: ayudas de las pruebas del plano con cotas.
import { CATALOGO_BASE, cargarCatalogo } from '../../../src/catalogo';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';

export const def = cargarCatalogo(CATALOGO_BASE).obtener;

export function vehiculo(nombre: string, piezas: PiezaColocada[]): GrafoVehiculo {
  return { nombre, piezas, uniones: [], cables: [], controles: [] } as unknown as GrafoVehiculo;
}

/** Un cubo de 1 m (bloque a escala 2) con la cara de abajo en el suelo. */
export const CUBO_1M = vehiculo('Cubo', [{ uid: 'c', tipo: 'bloque', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: true, parametros: { escala: [2, 2, 2] } } as PiezaColocada]);

/** Una esfera facetada de radio `radioMm` hecha malla: un cubo partido en n × n por cara, inflado a la esfera. 6 · n² · 2 triángulos (n = 16 → 3 072). */
export function mallaEsfera(n: number, radioMm: number): MallaPieza {
  const vertices: { id: number; p: [number, number, number] }[] = [];
  const ids = new Map<string, number>();
  const caras: { id: number; v: number[] }[] = [];
  const vert = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z);
    const p: [number, number, number] = [Math.round((x / l) * radioMm), Math.round((y / l) * radioMm), Math.round((z / l) * radioMm)];
    const k = p.join(',');
    let i = ids.get(k);
    if (i === undefined) {
      i = vertices.length;
      ids.set(k, i);
      vertices.push({ id: i, p });
    }
    return i;
  };
  // Cada cara del cubo: origen y dos ejes (u × w hacia afuera).
  const lados: [[number, number, number], [number, number, number], [number, number, number]][] = [
    [[1, -1, 1], [0, 0, -2], [0, 2, 0]],
    [[-1, -1, -1], [0, 0, 2], [0, 2, 0]],
    [[-1, 1, 1], [2, 0, 0], [0, 0, -2]],
    [[-1, -1, -1], [2, 0, 0], [0, 0, 2]],
    [[-1, -1, 1], [2, 0, 0], [0, 2, 0]],
    [[1, -1, -1], [-2, 0, 0], [0, 2, 0]],
  ];
  const tris: number[][] = [];
  for (const [o, u, w] of lados)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const q = (a: number, b: number) => vert(o[0] + (u[0] * a + w[0] * b) / n, o[1] + (u[1] * a + w[1] * b) / n, o[2] + (u[2] * a + w[2] * b) / n);
        const [a, b, c, d] = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)];
        tris.push([a, b, c], [a, c, d]);
      }
  let id = vertices.length;
  for (const t of tris) caras.push({ id: id++, v: t });
  return { version: 1, vertices, caras, siguienteId: id };
}
