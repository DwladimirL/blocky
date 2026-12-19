// Nodo `dano-choques` (F13, D-116): la abolladura dibujada. Una copia subdividida de la malla de la pieza con los vértices hundidos alrededor del punto del
// golpe; la malla original y el grafo no se tocan (D-11). La subdivisión es uniforme (cada triángulo en cuatro, con el mismo punto medio para la misma
// arista), así no quedan vértices en T y el hundimiento, que es una función continua de la posición, no abre grietas aunque la malla tenga vértices
// repetidos por cara. Se subdivide hasta que las aristas sean más cortas que un cuarto del radio del hundimiento o hasta el tope de triángulos.
import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Vec3 } from '../contratos/comunes';
import { TOPE_TRIANGULOS_MALLA } from '../catalogo/malla/nucleo/topes';

/** Radio del hundimiento, como fracción de la diagonal de la pieza. */
export const RADIO_ABOLLADURA_FRACCION = 0.3;
/** Lo más que se hunde la superficie con abolladura 1, como fracción de la media medida más corta de la pieza (nunca la atraviesa). */
export const PROFUNDIDAD_MAX_FRACCION = 0.4;

export interface OpcionesAbolladura {
  /** Tope de triángulos de la copia (por defecto `TOPE_TRIANGULOS_MALLA`). */
  topeTriangulos?: number;
}

export interface MallaAbollada {
  geometria: BufferGeometry;
  triangulos: number;
  /** Veces que se partió cada triángulo en cuatro. */
  niveles: number;
  radioM: number;
  profundidadM: number;
}

/** Parte cada triángulo en cuatro; los puntos medios se calculan igual para la misma arista desde cualquier lado. Pura. */
function subdividir(pos: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const n = pos.length / 9;
  const r = new Float32Array(n * 36);
  const v = (i: number): [number, number, number] => [pos[i]!, pos[i + 1]!, pos[i + 2]!];
  // La suma es conmutativa en coma flotante: la misma arista da el mismo punto medio desde los dos triángulos que la comparten.
  const medio = (a: [number, number, number], b: [number, number, number]): [number, number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  let o = 0;
  const poner = (...ps: [number, number, number][]) => {
    for (const p of ps) {
      r[o++] = p[0];
      r[o++] = p[1];
      r[o++] = p[2];
    }
  };
  for (let t = 0; t < n; t++) {
    const a = v(t * 9);
    const b = v(t * 9 + 3);
    const c = v(t * 9 + 6);
    const ab = medio(a, b);
    const bc = medio(b, c);
    const ca = medio(c, a);
    poner(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return r;
}

function aristaMasLarga(pos: Float32Array<ArrayBuffer>): number {
  let m = 0;
  for (let t = 0; t < pos.length; t += 9) {
    for (const [i, j] of [[0, 3], [3, 6], [6, 0]] as const) {
      const d = Math.hypot(pos[t + i]! - pos[t + j]!, pos[t + i + 1]! - pos[t + j + 1]!, pos[t + i + 2]! - pos[t + j + 2]!);
      if (d > m) m = d;
    }
  }
  return m;
}

/**
 * La copia abollada de la malla de una pieza (marco local): `abolladura` de 0 a 1 y `punto` (m, marco local) donde pegó, como `EstadoDanoPieza`.
 * Con abolladura 0 devuelve una copia igual. Nunca cambia `geometria` ni pasa de `topeTriangulos`. Pura.
 */
export function mallaAbollada(geometria: BufferGeometry, abolladura: number, punto: Vec3, opciones: OpcionesAbolladura = {}): MallaAbollada {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const base = geometria.index ? geometria.toNonIndexed() : geometria;
  let pos: Float32Array<ArrayBuffer> = Float32Array.from((base.getAttribute('position') as BufferAttribute).array as ArrayLike<number>);
  // La caja se mide aparte: `computeBoundingBox` dejaría escrita la de la geometría original.
  const caja = new Box3().setFromBufferAttribute(base.getAttribute('position') as BufferAttribute);
  const tam = caja.getSize(new Vector3());
  const radioM = Math.max(1e-3, RADIO_ABOLLADURA_FRACCION * tam.length());
  const a = Math.min(1, Math.max(0, Number.isFinite(abolladura) ? abolladura : 0));
  const profundidadM = a * PROFUNDIDAD_MAX_FRACCION * (Math.min(tam.x, tam.y, tam.z) / 2);
  let niveles = 0;
  if (profundidadM > 0) {
    while ((pos.length / 9) * 4 <= tope && aristaMasLarga(pos) > radioM / 4) {
      pos = subdividir(pos);
      niveles++;
    }
    // Hacia adentro: del punto del golpe al centro de la pieza (si el punto es el centro, hacia abajo).
    const centro = caja.getCenter(new Vector3());
    const p = new Vector3(...punto);
    const dir = centro.clone().sub(p);
    if (dir.lengthSq() < 1e-12) dir.set(0, -1, 0);
    dir.normalize();
    for (let i = 0; i < pos.length; i += 3) {
      const d = Math.hypot(pos[i]! - p.x, pos[i + 1]! - p.y, pos[i + 2]! - p.z);
      if (d >= radioM) continue;
      // Campana suave (coseno): profundidad entera en el punto, 0 en el borde del radio.
      const h = profundidadM * 0.5 * (1 + Math.cos((Math.PI * d) / radioM));
      pos[i] = pos[i]! + dir.x * h;
      pos[i + 1] = pos[i + 1]! + dir.y * h;
      pos[i + 2] = pos[i + 2]! + dir.z * h;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (base !== geometria) base.dispose();
  return { geometria: g, triangulos: pos.length / 9, niveles, radioM, profundidadM };
}
