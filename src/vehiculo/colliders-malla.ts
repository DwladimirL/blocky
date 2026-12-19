// Nodo `malla-editable` → `simulacion-fisica` (D-95, RD-58, F11 · BL-T11-MALLA): los convexos de una pieza con malla.
// En el taller, al soltar una operación, `mallaConConvexos` calcula la descomposición convexa (VHACD: `ColliderDesc.convexDecomposition` de Rapier 0.21) y la
// guarda en la malla (`convexos`, mm enteros). Una malla convexa se queda con su casco (un convexo, sin VHACD). Si VHACD da más convexos que el tope (`PA-21`)
// o no da ninguno, se usa el casco convexo de toda la malla y `choqueAproximado: true` (el panel dice «choque aproximado»).
// La física lee `convexosDeMalla(pieza)`: misma forma que `convexosDePieza` de `colliders-esculpidos.ts` (vértices en m, marco local de la pieza), para que
// `src/fisica/simulacion.ts` arme un `ColliderDesc.convexHull` por convexo. SIN ENGANCHAR: lo engancha el cierre de la tanda 3 de F11 (ver la entrega).
// Requiere Rapier ya iniciado (`await RAPIER.init()`), como toda la física.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { triangularMalla } from '../catalogo/malla/nucleo/triangular';
import { TOPE_CONVEXOS_MALLA } from '../catalogo/malla/nucleo/topes';
import type { Vec3 } from '../contratos/comunes';
import type { CalcularConvexos, MallaPieza, VerticeMm } from '../contratos/malla';
import { MM_POR_M, redondearMm } from '../contratos/malla';
import type { PiezaColocada } from '../contratos/vehiculo';
import type { ConvexosDePieza } from './colliders-esculpidos';

/** El aviso del panel cuando la malla choca con su casco (BL-P9 `Malla.md`). */
export const AVISO_CHOQUE_APROXIMADO = 'Choque aproximado: la forma tiene demasiadas piezas de choque y la física usa su casco convexo.';

/** Cuánto puede salirse un vértice del plano de una cara (mm) y la malla seguir siendo convexa: el redondeo al mm. */
const TOLERANCIA_CONVEXA_MM = 1;

/**
 * Resolución de VHACD (vóxeles por eje). 64 (la de Rapier): con menos, una L de 0,5 m pierde el rincón; con más, el tiempo sube como el cubo. `maxConvexHulls` no se
 * fija: así se sabe si la forma pasa el tope (y se avisa) en vez de recortarla en silencio.
 */
export const RESOLUCION_VHACD = 64;

/** Muestreo de planos y de cascos y concavidad de VHACD que dejan abierto un hueco pasante (BL-T11-T3-CIERRE; los de Rapier: 4, 4 y 0,01). */
export const PARAMETROS_VHACD = { planeDownsampling: 3, convexHullDownsampling: 3, concavity: 0.004 } as const;

/** ¿Es convexa la malla? Ningún vértice queda por fuera del plano de ninguna cara (con la tolerancia del redondeo al mm). Pura. */
export function mallaEsConvexa(m: Pick<MallaPieza, 'vertices' | 'caras'>): boolean {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  for (const c of m.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    const n: Vec3 = [0, 0, 0];
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!;
      const b = ps[(i + 1) % ps.length]!;
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) return false;
    const u: Vec3 = [n[0] / l, n[1] / l, n[2] / l];
    const d = ps.reduce((s, p) => s + u[0] * p[0] + u[1] * p[1] + u[2] * p[2], 0) / ps.length;
    for (const v of m.vertices) if (u[0] * v.p[0] + u[1] * v.p[1] + u[2] * v.p[2] - d > TOLERANCIA_CONVEXA_MM) return false;
  }
  return true;
}

/** Puntos distintos en mm enteros. */
function sinRepetir(ps: readonly VerticeMm[]): VerticeMm[] {
  const vistos = new Set<string>();
  const out: VerticeMm[] = [];
  for (const p of ps) {
    const k = p.join(',');
    if (!vistos.has(k)) (vistos.add(k), out.push(p));
  }
  return out;
}

/** ¿Tiene volumen una nube de puntos (al menos 4 que no estén en un plano)? */
function conVolumen(ps: readonly VerticeMm[]): boolean {
  if (ps.length < 4) return false;
  const a = ps[0]!;
  for (let i = 1; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const u = [ps[i]![0] - a[0], ps[i]![1] - a[1], ps[i]![2] - a[2]];
      const w = [ps[j]![0] - a[0], ps[j]![1] - a[1], ps[j]![2] - a[2]];
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
      if (n.every((x) => x === 0)) continue;
      for (let k = j + 1; k < ps.length; k++) {
        const d = (ps[k]![0] - a[0]) * n[0]! + (ps[k]![1] - a[1]) * n[1]! + (ps[k]![2] - a[2]) * n[2]!;
        if (d !== 0) return true;
      }
    }
  return false;
}

/** Los vértices del casco convexo de unos puntos en mm (los de adentro no cuentan), redondeados al mm. */
export function cascoConvexoMm(ps: readonly VerticeMm[]): VerticeMm[] {
  const unicos = sinRepetir(ps);
  if (unicos.length <= 4) return unicos;
  try {
    const casco = new ConvexHull().setFromPoints(unicos.map((p) => new Vector3(p[0], p[1], p[2])));
    const r: VerticeMm[] = [];
    for (const f of casco.faces) {
      let a = f.edge;
      do {
        const p = a.head().point;
        r.push(redondearMm([p.x, p.y, p.z]));
        a = a.next;
      } while (a !== f.edge);
    }
    return sinRepetir(r);
  } catch {
    return unicos;
  }
}

/**
 * Los convexos de una malla (`CalcularConvexos` del contrato): convexa → su casco; si no, VHACD; con más convexos que `topeConvexos` (o ninguno), el casco
 * de toda la malla y `aproximado: true`. Cada convexo en mm enteros, marco de la pieza, con 4 o más puntos y volumen. Requiere Rapier iniciado.
 */
export const calcularConvexos = ((malla: MallaPieza, topeConvexos: number, opciones: { resolucion?: number } = {}) => {
  const todos = malla.vertices.map((v) => v.p);
  const casco = () => cascoConvexoMm(todos);
  if (mallaEsConvexa(malla)) return { convexos: [casco()], aproximado: false };
  const partes = descomponer(malla, opciones.resolucion ?? RESOLUCION_VHACD);
  if (partes.length === 0 || partes.length > topeConvexos) return { convexos: [casco()], aproximado: true };
  return { convexos: partes, aproximado: false };
}) satisfies CalcularConvexos;

/** VHACD de Rapier sobre la malla triangulada (en m), de vuelta en mm enteros. Partes sin volumen al redondear se quitan. */
function descomponer(malla: MallaPieza, resolucion: number): VerticeMm[][] {
  const t = triangularMalla(malla, { enMetros: true });
  // BL-T11-T3-CIERRE: con los parámetros por defecto VHACD corta un hueco pasante en rebanadas y cada casco lo tapa. Con muestreo 3 y concavidad 0,004 el
  // hueco queda abierto: los cascos entran ≤ 16 mm en un hueco de 20 × 20 cm y ≤ 8 mm en uno redondo de 16 cm (antes lo tapaban entero). Con 0,002 entran menos
  // pero la Esculpida de 6 puntos da 17 convexos (pasa el tope y queda aproximada); con 0,004, 10.
  const desc = RAPIER.ColliderDesc.convexDecomposition(t.posiciones, t.indices, { ...PARAMETROS_VHACD, resolution: resolucion });
  if (!desc) return [];
  const forma = desc.shape as unknown as { shapes?: { vertices?: Float32Array }[]; positions?: { x: number; y: number; z: number }[]; rotations?: { x: number; y: number; z: number; w: number }[] };
  const out: VerticeMm[][] = [];
  (forma.shapes ?? []).forEach((s, i) => {
    const v = s.vertices;
    if (!v) return;
    const pos = forma.positions?.[i] ?? { x: 0, y: 0, z: 0 };
    const rot = forma.rotations?.[i] ?? { x: 0, y: 0, z: 0, w: 1 };
    const ps: VerticeMm[] = [];
    for (let k = 0; k + 2 < v.length; k += 3) {
      const p = rotar([v[k]!, v[k + 1]!, v[k + 2]!], rot);
      ps.push(redondearMm([(p[0] + pos.x) * MM_POR_M, (p[1] + pos.y) * MM_POR_M, (p[2] + pos.z) * MM_POR_M]));
    }
    const u = cascoConvexoMm(ps);
    if (conVolumen(u)) out.push(u);
  });
  return out;
}

/** Gira un punto con un cuaternión unitario. */
function rotar(p: Vec3, q: { x: number; y: number; z: number; w: number }): Vec3 {
  const { x, y, z, w } = q;
  // t = 2 · (q.xyz × p); p' = p + w·t + q.xyz × t
  const tx = 2 * (y * p[2] - z * p[1]);
  const ty = 2 * (z * p[0] - x * p[2]);
  const tz = 2 * (x * p[1] - y * p[0]);
  return [p[0] + w * tx + (y * tz - z * ty), p[1] + w * ty + (z * tx - x * tz), p[2] + w * tz + (x * ty - y * tx)];
}

/**
 * La malla con sus convexos guardados (lo que el taller llama al soltar una operación): `convexos` y, si hizo falta el casco, `choqueAproximado: true`.
 * No cambia la malla de entrada. Requiere Rapier iniciado.
 */
export function mallaConConvexos(malla: MallaPieza, topeConvexos: number = TOPE_CONVEXOS_MALLA, opciones: { resolucion?: number } = {}): MallaPieza {
  const { convexos, aproximado } = calcularConvexos(malla, topeConvexos, opciones);
  const out: MallaPieza = { ...malla, convexos };
  delete out.choqueAproximado;
  if (aproximado) out.choqueAproximado = true;
  return out;
}

/**
 * Los convexos de una pieza con malla para la física (null si no tiene malla: sirven `convexosDePieza` o su collider de siempre). Usa los guardados; si
 * faltan (malla recién leída de un plano sin convexos), los calcula (requiere Rapier iniciado). Vértices en m, marco local de la pieza.
 */
export function convexosDeMalla(p: Pick<PiezaColocada, 'malla'>, topeConvexos: number = TOPE_CONVEXOS_MALLA): ConvexosDePieza | null {
  if (!p.malla) return null;
  const m = p.malla.convexos && p.malla.convexos.length > 0 ? p.malla : mallaConConvexos(p.malla, topeConvexos);
  const aproximado = m.choqueAproximado === true;
  return {
    modo: aproximado ? 'envolvente' : 'convexos',
    convexos: m.convexos!.map((c) => c.map((q): Vec3 => [q[0] / MM_POR_M, q[1] / MM_POR_M, q[2] / MM_POR_M])),
    aproximado,
    aviso: aproximado ? AVISO_CHOQUE_APROXIMADO : null,
  };
}
