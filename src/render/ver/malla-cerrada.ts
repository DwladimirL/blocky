// Nodo `vista-piezas` (F20, D-190): ¿encierra volumen esta malla? La tapa del corte cuenta las caras de ida y de vuelta que cruza cada rayo; si la malla tiene un hueco, la cuenta sale mal y
// la tapa se riega por la pantalla. Se comprueba arista por arista, no se supone.
import type { BufferGeometry } from 'three';

/** Con más aristas sueltas que estas la malla se da por abierta sin mirar una por una. */
const MAX_SUELTAS = 1500;

/** Los triángulos de una geometría, vértice por vértice: 9 números por triángulo. */
export function triangulosDe(g: BufferGeometry): Float32Array {
  const pos = g.getAttribute('position');
  if (!pos) return new Float32Array();
  const indice = g.getIndex();
  const n = Math.floor((indice?.count ?? pos.count) / 3) * 3;
  const r = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = indice ? indice.getX(i) : i;
    r[i * 3] = pos.getX(v);
    r[i * 3 + 1] = pos.getY(v);
    r[i * 3 + 2] = pos.getZ(v);
  }
  return r;
}

/**
 * ¿Se cierra? Cada arista se recorre tantas veces en un sentido como en el otro. Los cuerpos encimados valen (una rueda con su llanta). También vale que a lo largo de una arista haya vértices
 * de la cara vecina, como los que deja un corte: se parte ahí y se vuelve a contar. Pura.
 */
export function mallaCerrada(tri: Float32Array): boolean {
  if (tri.length < 36) return false;
  let max = 0;
  for (const x of tri) {
    if (!Number.isFinite(x)) return false;
    max = Math.max(max, Math.abs(x));
  }
  const paso = Math.max(1e-7, max * 2e-5);
  // Vértices en el mismo sitio, uno solo. Se busca también en las celdas de al lado, por si el redondeo los separa.
  const celdas = new Map<string, number>();
  const sitios: number[] = [];
  const idDe = (x: number, y: number, z: number): number => {
    const [a, b, c] = [x / paso, y / paso, z / paso];
    const [i, j, k] = [Math.round(a), Math.round(b), Math.round(c)];
    const directo = celdas.get(`${i},${j},${k}`);
    if (directo !== undefined) return directo;
    const [di, dj, dk] = [a < i ? -1 : 1, b < j ? -1 : 1, c < k ? -1 : 1];
    for (let m = 1; m < 8; m++) {
      const v = celdas.get(`${i + (m & 1 ? di : 0)},${j + (m & 2 ? dj : 0)},${k + (m & 4 ? dk : 0)}`);
      if (v !== undefined && Math.hypot(sitios[v * 3]! - x, sitios[v * 3 + 1]! - y, sitios[v * 3 + 2]! - z) <= paso) return v;
    }
    const id = sitios.length / 3;
    sitios.push(x, y, z);
    celdas.set(`${i},${j},${k}`, id);
    return id;
  };
  let cuenta = new Map<number, number>();
  const BASE = tri.length / 3 + 1;
  const sumar = (a: number, b: number, n: number): void => {
    if (a === b) return;
    const k = a < b ? a * BASE + b : b * BASE + a;
    const s = (cuenta.get(k) ?? 0) + (a < b ? n : -n);
    if (s) cuenta.set(k, s);
    else cuenta.delete(k);
  };
  let area = 0;
  for (let i = 0; i < tri.length; i += 9) {
    const [a, b, c] = [idDe(tri[i]!, tri[i + 1]!, tri[i + 2]!), idDe(tri[i + 3]!, tri[i + 4]!, tri[i + 5]!), idDe(tri[i + 6]!, tri[i + 7]!, tri[i + 8]!)];
    if (a === b || b === c || a === c) continue;
    area++;
    sumar(a, b, 1);
    sumar(b, c, 1);
    sumar(c, a, 1);
  }
  if (area < 4) return false;
  if (!cuenta.size) return true;
  if (cuenta.size > MAX_SUELTAS) return false;

  // Lo que quedó suelto: cada arista se parte en los vértices sueltos que tiene encima.
  const sueltas = [...cuenta].map(([k, n]) => ({ a: Math.floor(k / BASE), b: k % BASE, n }));
  const vertices = [...new Set(sueltas.flatMap((s) => [s.a, s.b]))];
  const en = (v: number, k: number) => sitios[v * 3 + k]!;
  cuenta = new Map();
  for (const { a, b, n } of sueltas) {
    const d = [0, 1, 2].map((k) => en(b, k) - en(a, k));
    const largo = Math.hypot(...d);
    const medio: { v: number; t: number }[] = [];
    for (const v of vertices) {
      if (v === a || v === b) continue;
      const w = [0, 1, 2].map((k) => en(v, k) - en(a, k));
      const t = (w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!) / (largo * largo);
      if (t <= 0 || t >= 1) continue;
      if (Math.hypot(...w.map((x, k) => x - t * d[k]!)) <= paso * 4) medio.push({ v, t });
    }
    let desde = a;
    for (const { v } of medio.sort((x, y) => x.t - y.t)) (sumar(desde, v, n), (desde = v));
    sumar(desde, b, n);
  }
  return cuenta.size === 0;
}

const vistas = new Map<string, boolean>();

/** `mallaCerrada`, sin repetir la cuenta con una malla igual: el taller hace mallas nuevas cada vez que algo cambia. */
export function cerrada(tri: Float32Array): boolean {
  const bits = new Uint32Array(tri.buffer, tri.byteOffset, tri.length);
  let [h, g] = [2166136261, 5381];
  for (const x of bits) {
    h = Math.imul(h ^ x, 16777619);
    g = (Math.imul(g, 33) + x) | 0;
  }
  const clave = `${tri.length}:${h}:${g}`;
  let r = vistas.get(clave);
  if (r === undefined) {
    if (vistas.size > 2000) vistas.clear();
    vistas.set(clave, (r = mallaCerrada(tri)));
  }
  return r;
}
