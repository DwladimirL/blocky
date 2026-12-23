// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): del toque en la pantalla al plano de una cara. El rayo de la cámara (marco del vehículo, m) se lleva al marco
// de la pieza (mm), se busca la cara que toca y el punto sale en el plano de esa cara: por eso se dibuja igual desde cualquier ángulo y en una pieza girada o
// espejada. Puro: no sabe de la cámara ni del DOM.
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { IdCara, MallaPieza } from '../../contratos/malla';
import { MM_POR_M } from '../../contratos/malla';
import type { PlanoCara, PuntoCara } from '../../contratos/rasgos';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { puntoDeCara } from '../../catalogo/malla/rasgos';
import { localAVehiculoMm, vehiculoALocalMm } from '../malla/pinceles';

/** Un rayo: en el marco del vehículo (m), como lo da la escena, o en el de la pieza (mm), según quién lo lea. `dir` es unitaria. */
export interface Rayo {
  origen: Vec3;
  dir: Vec3;
}
/** Dónde está colocada la pieza. */
export type PosePieza = Pick<PiezaColocada, 'posicion' | 'rotacion' | 'espejada'> & { uid?: Uid };

const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** El rayo de la pantalla en el marco de la pieza, en mm. Pura. */
export function rayoEnPieza(pose: PosePieza, r: Rayo): Rayo {
  const mm: Vec3 = [r.origen[0] * MM_POR_M, r.origen[1] * MM_POR_M, r.origen[2] * MM_POR_M];
  return { origen: vehiculoALocalMm(pose, mm), dir: vehiculoALocalMm(pose, r.dir, true) };
}

/** Un punto de la pieza (mm) en el marco del vehículo (m), que es el de la escena. Pura. */
export function enVehiculoM(pose: PosePieza, pMm: Vec3): Vec3 {
  const v = localAVehiculoMm(pose, pMm);
  return [v[0] / MM_POR_M, v[1] / MM_POR_M, v[2] / MM_POR_M];
}
/** Una dirección de la pieza en el marco del vehículo. Pura. */
export function direccionEnVehiculo(pose: PosePieza, d: Vec3): Vec3 {
  return localAVehiculoMm(pose, d, true);
}

/** La cara que toca el rayo (marco de la pieza, mm): la más cercana de las que miran hacia él, y dónde. null si no toca la pieza. Pura. */
export function caraBajoRayo(m: Pick<MallaPieza, 'vertices' | 'caras'>, r: Rayo): { id: IdCara; puntoMm: Vec3; distanciaMm: number } | null {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  let mejor: { id: IdCara; puntoMm: Vec3; distanciaMm: number } | null = null;
  for (const c of m.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    const n: Vec3 = [0, 0, 0];
    for (let i = 0; i < ps.length; i++) {
      const [a, b] = [ps[i]!, ps[(i + 1) % ps.length]!];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const den = punto(n, r.dir);
    if (den >= -1e-9) continue;
    const t = punto(n, resta(ps[0]!, r.origen)) / den;
    if (t < 0 || (mejor && t >= mejor.distanciaMm)) continue;
    const q: Vec3 = [r.origen[0] + r.dir[0] * t, r.origen[1] + r.dir[1] * t, r.origen[2] + r.dir[2] * t];
    // El punto en el polígono, en el plano de ejes donde la cara se ve más grande (par-impar).
    const k = [0, 1, 2].reduce((a, b) => (Math.abs(n[b]!) > Math.abs(n[a]!) ? b : a), 0);
    const [i, j] = [(k + 1) % 3, (k + 2) % 3] as const;
    let dentro = false;
    for (let x = 0, y = ps.length - 1; x < ps.length; y = x++) {
      const [a, b] = [ps[x]!, ps[y]!];
      if (a[j]! > q[j]! !== b[j]! > q[j]! && q[i]! < ((b[i]! - a[i]!) * (q[j]! - a[j]!)) / (b[j]! - a[j]!) + a[i]!) dentro = !dentro;
    }
    if (dentro) mejor = { id: c.id, puntoMm: q, distanciaMm: t };
  }
  return mejor;
}

/** Dónde corta el rayo (marco de la pieza, mm) el plano de una cara, aunque caiga fuera de ella. null si va de canto o el plano queda atrás. Pura. */
export function uvDeRayo(plano: PlanoCara, r: Rayo): PuntoCara | null {
  const den = punto(plano.normal, r.dir);
  if (Math.abs(den) < 1e-4) return null;
  const t = punto(plano.normal, resta(plano.origenMm, r.origen)) / den;
  if (t < 0) return null;
  const d = resta([r.origen[0] + r.dir[0] * t, r.origen[1] + r.dir[1] * t, r.origen[2] + r.dir[2] * t], plano.origenMm);
  return [punto(d, plano.ejeU), punto(d, cruz(plano.normal, plano.ejeU))];
}

/** A qué altura sobre la cara (mm, hacia afuera) queda el rayo más cerca de la normal que sale de `uv`. null si se la mira casi de frente. Pura. */
export function alturaDeRayo(plano: PlanoCara, uv: PuntoCara, r: Rayo): number | null {
  const base = puntoDeCara(plano, uv, 0);
  const b = punto(plano.normal, r.dir);
  const den = 1 - b * b;
  if (den < 0.03) return null;
  const w = resta(base, r.origen);
  // El punto de la normal más cercano al rayo: (n, d) no son paralelas.
  return (b * punto(r.dir, w) - punto(plano.normal, w)) / den;
}

/** Cuánto de lado se ve una cara, en grados: 0 de frente, 90 de canto. `rayo` va por el centro de la cara, en el marco de la pieza. Pura. */
export function deLadoGrados(plano: PlanoCara, r: Rayo): number {
  return (Math.acos(Math.min(1, Math.max(-1, -punto(plano.normal, r.dir)))) * 180) / Math.PI;
}
