// Núcleo de `malla-editable`: triángulos de una malla de caras planas (para la física, el dibujo y la medida de `PA-21`). Cada cara se proyecta al plano de
// su eje dominante y se triangula por recorte de orejas (`orejas` de `parametricas/triangular.ts`): vale para caras no convexas sin agujeros. Puro.
import type { MallaPieza } from '../../../contratos/malla';
import { MM_POR_M } from '../../../contratos/malla';
import type { P2, Tri } from '../../parametricas/triangular';
import { orejas } from '../../parametricas/triangular';

export interface MallaTriangulada {
  /** x, y, z por vértice, en el orden de `malla.vertices`; en m si `enMetros`, si no en mm. */
  posiciones: Float32Array;
  /** Tres índices (en `posiciones`) por triángulo, frente hacia afuera. */
  indices: Uint32Array;
  /** Caras que no se pudieron triangular por orejas (se usó un abanico). */
  carasEnAbanico: number;
}

/** Los triángulos de una cara (índices de sus vértices dentro de la cara), con el frente como la cara. */
function trisDeCara(ps: readonly [number, number, number][]): { tris: Tri[]; abanico: boolean } {
  if (ps.length === 3) return { tris: [[0, 1, 2]], abanico: false };
  const n: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  // Proyección que conserva el sentido antihorario visto desde la normal.
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const signo = n[ax]! >= 0 ? 1 : -1;
  const pts: P2[] = ps.map((p) => [p[u]!, p[w]! * signo]);
  const tris = orejas(pts, ps.map((_, i) => i));
  if (tris) return { tris, abanico: false };
  const abanico: Tri[] = [];
  for (let i = 1; i + 1 < ps.length; i++) abanico.push([0, i, i + 1]);
  return { tris: abanico, abanico: true };
}

/** Triangula la malla. Pura. */
export function triangularMalla(m: Pick<MallaPieza, 'vertices' | 'caras'>, opciones: { enMetros?: boolean } = {}): MallaTriangulada {
  const k = opciones.enMetros ? 1 / MM_POR_M : 1;
  const indice = new Map(m.vertices.map((v, i) => [v.id, i]));
  const posiciones = new Float32Array(m.vertices.length * 3);
  m.vertices.forEach((v, i) => {
    posiciones[i * 3] = v.p[0] * k;
    posiciones[i * 3 + 1] = v.p[1] * k;
    posiciones[i * 3 + 2] = v.p[2] * k;
  });
  const out: number[] = [];
  let carasEnAbanico = 0;
  for (const c of m.caras) {
    const ids = c.v.map((i) => indice.get(i)!);
    const { tris, abanico } = trisDeCara(ids.map((i) => m.vertices[i]!.p));
    if (abanico) carasEnAbanico++;
    for (const t of tris) out.push(ids[t[0]]!, ids[t[1]]!, ids[t[2]]!);
  }
  return { posiciones, indices: Uint32Array.from(out), carasEnAbanico };
}
