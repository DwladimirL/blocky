// Nodo `editor-construccion` (BL-VR-6b): ¿se tocan dos piezas aunque no se apoyen cara con cara? Distancia entre sus mallas reales: una arista o una punta
// sobre la otra, dos caras que se cruzan, una pieza metida en la otra o caras que no son paralelas. Lo usan «se tocan» y Soldar con lo que la persona eligió
// (no la colocación ni mover un grupo, que siguen uniendo solo caras apoyadas: `unionesPorContacto`). Pura: sin DOM ni escena.
import { Vector3 } from 'three';
import type { MallaPieza, TrianguloVehiculo } from './encaje-superficie';

/** Distancia máxima entre las mallas para decir que se tocan, en m (la misma que el mensaje de Soldar: «a 4 cm o menos»). */
export const DISTANCIA_TOCAN_M = 0.04;

export interface ContactoCercano {
  /** Distancia entre las mallas, en m (0 si se cruzan o una está dentro de la otra). */
  distanciaM: number;
  /** El punto de contacto, en el marco del vehículo: entre los dos puntos más cercanos. */
  centro: Vector3;
  /** La normal hacia afuera del triángulo de cada malla más cercano al contacto. */
  normalA: Vector3;
  normalB: Vector3;
  /** true si las mallas se cruzan o una está metida en la otra. */
  encimadas: boolean;
}

const EPS = 1e-9;

/** El punto del triángulo más cercano a `p` (Ericson, Real-Time Collision Detection 5.1.5). */
export function puntoMasCercanoEnTriangulo(p: Vector3, t: TrianguloVehiculo): Vector3 {
  const { a, b, c } = t;
  const ab = new Vector3().subVectors(b, a);
  const ac = new Vector3().subVectors(c, a);
  const ap = new Vector3().subVectors(p, a);
  const d1 = ab.dot(ap);
  const d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) return a.clone();
  const bp = new Vector3().subVectors(p, b);
  const d3 = ab.dot(bp);
  const d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) return b.clone();
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return a.clone().addScaledVector(ab, d1 / (d1 - d3));
  const cp = new Vector3().subVectors(p, c);
  const d5 = ab.dot(cp);
  const d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) return c.clone();
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return a.clone().addScaledVector(ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return b.clone().addScaledVector(new Vector3().subVectors(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const den = 1 / (va + vb + vc);
  return a.clone().addScaledVector(ab, vb * den).addScaledVector(ac, vc * den);
}

/** Los puntos más cercanos entre los segmentos p1–q1 y p2–q2 (Ericson 5.1.9). */
function segmentosMasCercanos(p1: Vector3, q1: Vector3, p2: Vector3, q2: Vector3): [Vector3, Vector3] {
  const d1 = new Vector3().subVectors(q1, p1);
  const d2 = new Vector3().subVectors(q2, p2);
  const r = new Vector3().subVectors(p1, p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  let s = 0;
  let t = 0;
  if (a <= EPS && e <= EPS) return [p1.clone(), p2.clone()];
  if (a <= EPS) t = Math.min(1, Math.max(0, f / e));
  else {
    const c = d1.dot(r);
    if (e <= EPS) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = d1.dot(d2);
      const den = a * e - b * b;
      s = den > EPS ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) (t = 0), (s = Math.min(1, Math.max(0, -c / a)));
      else if (t > 1) (t = 1), (s = Math.min(1, Math.max(0, (b - c) / a)));
    }
  }
  return [p1.clone().addScaledVector(d1, s), p2.clone().addScaledVector(d2, t)];
}

/** ¿Cruza el segmento p–q el triángulo? Devuelve el punto de cruce o null (Möller–Trumbore acotado al segmento). */
function segmentoCruzaTriangulo(p: Vector3, q: Vector3, t: TrianguloVehiculo): Vector3 | null {
  const dir = new Vector3().subVectors(q, p);
  const e1 = new Vector3().subVectors(t.b, t.a);
  const e2 = new Vector3().subVectors(t.c, t.a);
  const h = new Vector3().crossVectors(dir, e2);
  const det = e1.dot(h);
  if (Math.abs(det) < EPS) return null;
  const s = new Vector3().subVectors(p, t.a);
  const u = s.dot(h) / det;
  if (u < -1e-7 || u > 1 + 1e-7) return null;
  const qv = new Vector3().crossVectors(s, e1);
  const v = dir.dot(qv) / det;
  if (v < -1e-7 || u + v > 1 + 1e-7) return null;
  const k = e2.dot(qv) / det;
  if (k < -1e-7 || k > 1 + 1e-7) return null;
  return p.clone().addScaledVector(dir, k);
}

/** Los puntos más cercanos entre dos triángulos y su distancia (0 si se cruzan). */
function triangulosMasCercanos(x: TrianguloVehiculo, y: TrianguloVehiculo): { d: number; px: Vector3; py: Vector3 } {
  const ladosX: [Vector3, Vector3][] = [[x.a, x.b], [x.b, x.c], [x.c, x.a]];
  const ladosY: [Vector3, Vector3][] = [[y.a, y.b], [y.b, y.c], [y.c, y.a]];
  for (const [p, q] of ladosX) {
    const c = segmentoCruzaTriangulo(p, q, y);
    if (c) return { d: 0, px: c, py: c.clone() };
  }
  for (const [p, q] of ladosY) {
    const c = segmentoCruzaTriangulo(p, q, x);
    if (c) return { d: 0, px: c, py: c.clone() };
  }
  let mejor = { d: Infinity, px: x.a, py: y.a };
  const probar = (px: Vector3, py: Vector3) => {
    const d = px.distanceTo(py);
    if (d < mejor.d) mejor = { d, px, py };
  };
  for (const v of [x.a, x.b, x.c]) probar(v, puntoMasCercanoEnTriangulo(v, y));
  for (const v of [y.a, y.b, y.c]) probar(puntoMasCercanoEnTriangulo(v, x), v);
  for (const [p1, q1] of ladosX) for (const [p2, q2] of ladosY) probar(...segmentosMasCercanos(p1, q1, p2, q2));
  return mejor;
}

/** ¿Está el punto dentro de la malla cerrada? Cuenta cruces de un rayo inclinado (paridad), para no caer justo en una arista. */
function dentroDeMalla(p: Vector3, m: MallaPieza): boolean {
  const lejos = p.clone().add(new Vector3(0.5773, 0.5774, 0.5775).multiplyScalar(1000));
  let cruces = 0;
  for (const t of m.tris) if (segmentoCruzaTriangulo(p, lejos, t)) cruces++;
  return cruces % 2 === 1;
}

/** Caja alineada de una malla, para descartar rápido. */
function cajaDe(m: MallaPieza): [Vector3, Vector3] {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const t of m.tris) for (const v of [t.a, t.b, t.c]) (min.min(v), max.max(v));
  return [min, max];
}

/**
 * ¿Se tocan dos mallas? Sí si están a `tol` o menos en algún punto (una cara, una arista o una punta sobre la otra, sin importar que las caras sean
 * paralelas), si se cruzan o si una está metida en la otra. Devuelve dónde, o null. Pura.
 */
export function contactoCercano(a: MallaPieza, b: MallaPieza, tol = DISTANCIA_TOCAN_M): ContactoCercano | null {
  if (!a.tris.length || !b.tris.length) return null;
  const [minA, maxA] = cajaDe(a);
  const [minB, maxB] = cajaDe(b);
  for (const k of ['x', 'y', 'z'] as const) if (minA[k] > maxB[k] + tol || minB[k] > maxA[k] + tol) return null;
  let mejor: { d: number; px: Vector3; py: Vector3; ta: TrianguloVehiculo; tb: TrianguloVehiculo } | null = null;
  for (const ta of a.tris) {
    for (const tb of b.tris) {
      const r = triangulosMasCercanos(ta, tb);
      if (!mejor || r.d < mejor.d) mejor = { ...r, ta, tb };
    }
  }
  if (mejor && mejor.d <= tol) {
    return { distanciaM: mejor.d, centro: mejor.px.clone().add(mejor.py).multiplyScalar(0.5), normalA: mejor.ta.normal.clone(), normalB: mejor.tb.normal.clone(), encimadas: mejor.d === 0 };
  }
  // Una entera dentro de la otra (sin caras que se crucen).
  const unaDentro = (x: MallaPieza, y: MallaPieza) => dentroDeMalla(x.tris[0]!.a, y);
  if (unaDentro(a, b) || unaDentro(b, a)) {
    const v = unaDentro(a, b) ? a.tris[0]!.a : b.tris[0]!.a;
    return { distanciaM: 0, centro: v.clone(), normalA: a.tris[0]!.normal.clone(), normalB: b.tris[0]!.normal.clone(), encimadas: true };
  }
  return null;
}
