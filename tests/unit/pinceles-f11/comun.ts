// Ayudas de las pruebas de BL-T11-PINCELES: una caja de triángulos finos (la malla que ya pasó por «Afinar»), el grafo y el catálogo.
import { cargarCatalogo } from '../../../src/catalogo';
import type { AjustePincel, MallaPieza, VerticeMm } from '../../../src/contratos/malla';
import { VERSION_MALLA } from '../../../src/contratos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

export const CATALOGO = cargarCatalogo();
export const DEF: BuscarDef = (t) => CATALOGO.obtener(t);

/**
 * Una caja de `medidasMm` (centrada en 0) con `segmentos` por eje, toda de triángulos, caras hacia afuera. Con 400 mm y 8 × 8 × 20 segmentos: 1 536
 * triángulos y aristas de 50 y 20 mm. Ids: vértices 0…n−1, caras después.
 */
export function cajaFina(medidasMm: [number, number, number] = [400, 400, 400], segmentos: [number, number, number] = [8, 8, 20]): MallaPieza {
  const ids = new Map<string, number>();
  const vertices: { id: number; p: VerticeMm }[] = [];
  const idDe = (p: VerticeMm) => {
    const k = p.join(',');
    let i = ids.get(k);
    if (i === undefined) {
      i = vertices.length;
      ids.set(k, i);
      vertices.push({ id: i, p });
    }
    return i;
  };
  const tris: [number, number, number][] = [];
  // Para cada cara: eje normal, signo y los ejes u, v con u × v = signo · normal.
  const caras: [number, 1 | -1, number, number][] = [
    [0, 1, 1, 2], [0, -1, 2, 1],
    [1, 1, 2, 0], [1, -1, 0, 2],
    [2, 1, 0, 1], [2, -1, 1, 0],
  ];
  for (const [a, s, u, v] of caras) {
    const nu = segmentos[u]!;
    const nv = segmentos[v]!;
    const p = (i: number, j: number): VerticeMm => {
      const q: number[] = [0, 0, 0];
      q[a] = (s * medidasMm[a]!) / 2;
      q[u] = -medidasMm[u]! / 2 + (i * medidasMm[u]!) / nu;
      q[v] = -medidasMm[v]! / 2 + (j * medidasMm[v]!) / nv;
      return q.map((x) => Math.round(x)) as VerticeMm;
    };
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a0 = idDe(p(i, j));
        const a1 = idDe(p(i + 1, j));
        const a2 = idDe(p(i + 1, j + 1));
        const a3 = idDe(p(i, j + 1));
        tris.push([a0, a1, a2], [a0, a2, a3]);
      }
  }
  const n = vertices.length;
  return { version: VERSION_MALLA, vertices, caras: tris.map((v, k) => ({ id: n + k, v: [...v] })), siguienteId: n + tris.length };
}

export const ajuste = (extra: Partial<AjustePincel> = {}): AjustePincel => ({ tipo: 'empujar', radioMm: 100, fuerza: 0.4, espejo: false, ...extra });

export const piezaConMalla = (uid: string, malla: MallaPieza, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({
  uid,
  tipo: 'bloque',
  posicion: [0, 0.25, 0],
  rotacion: [0, 0, 0],
  enGrilla: true,
  malla: structuredClone(malla),
  ...extra,
});

export function grafoCon(...piezas: PiezaColocada[]): GrafoVehiculo {
  const g = grafoVacio('Prueba de pinceles');
  g.piezas.push(...piezas);
  return g;
}

/** Arriba del todo, en el centro de la cara de arriba de `cajaFina` con 400 mm. */
export const ARRIBA = { puntoMm: [0, 200, 0] as [number, number, number], normal: [0, 1, 0] as [number, number, number] };
