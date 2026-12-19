// Ayudas de las pruebas de BL-T11-CAJA: el catálogo real, piezas y una malla de caja subdividida (cuadriláteros planos) del tamaño que se pida.
import { cargarCatalogo } from '../../../src/catalogo';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { CaraMalla, MallaPieza, VerticeMm } from '../../../src/contratos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';

export const CATALOGO = cargarCatalogo();
export const def = (id: string): DefinicionPieza | undefined => CATALOGO.obtener(id);
export const BLOQUE = def('bloque')!;
export const RUEDA = CATALOGO.datos.piezas.find((d) => d.categoria === 'rueda')!;

export const pieza = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

export const grafo = (piezas: PiezaColocada[], uniones: GrafoVehiculo['uniones'] = []): GrafoVehiculo => ({ nombre: 'prueba', piezas, uniones, cables: [], controles: [] });

/**
 * Una caja de `ladoMm` subdividida en `n` cuadriláteros por eje (caras planas de 4 vértices, hacia afuera, centro en 0): triángulos = 4 · (nx·ny + ny·nz +
 * nx·nz). Con [8, 8, 20] y 50 mm por cuadro: 400 × 400 × 1 000 mm y 1 536 triángulos.
 */
export function mallaCajaSubdividida(n: [number, number, number], pasoMm = 50): MallaPieza {
  const [nx, ny, nz] = n;
  const ids = new Map<string, number>();
  const vertices: { id: number; p: VerticeMm }[] = [];
  const vert = (i: number, j: number, k: number): number => {
    const key = `${i},${j},${k}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = vertices.length;
      ids.set(key, id);
      vertices.push({ id, p: [(i - nx / 2) * pasoMm, (j - ny / 2) * pasoMm, (k - nz / 2) * pasoMm] });
    }
    return id;
  };
  const quads: number[][] = [];
  const cara = (q: number[], afuera: number[]) => {
    // Orden según la normal hacia afuera.
    const p = q.map((id) => vertices[id]!.p);
    const u = [0, 1, 2].map((e) => p[1]![e]! - p[0]![e]!);
    const v = [0, 1, 2].map((e) => p[3]![e]! - p[0]![e]!);
    const c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    quads.push(c[0]! * afuera[0]! + c[1]! * afuera[1]! + c[2]! * afuera[2]! > 0 ? q : [...q].reverse());
  };
  for (const [lado, s] of [[0, -1], [nx, 1]] as const)
    for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) cara([vert(lado, j, k), vert(lado, j + 1, k), vert(lado, j + 1, k + 1), vert(lado, j, k + 1)], [s, 0, 0]);
  for (const [lado, s] of [[0, -1], [ny, 1]] as const)
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) cara([vert(i, lado, k), vert(i + 1, lado, k), vert(i + 1, lado, k + 1), vert(i, lado, k + 1)], [0, s, 0]);
  for (const [lado, s] of [[0, -1], [nz, 1]] as const)
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) cara([vert(i, j, lado), vert(i + 1, j, lado), vert(i + 1, j + 1, lado), vert(i, j + 1, lado)], [0, 0, s]);
  let id = vertices.length;
  const caras: CaraMalla[] = quads.map((v) => ({ id: id++, v }));
  return { version: 1, vertices, caras, siguienteId: id };
}
