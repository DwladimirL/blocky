// Nodo `rasgos-pieza` (F16 · BL-T16-ARREGLOS): jalar el hondo sin rehacer la pieza en cada cuadro. Con la malla ya hecha a un hondo, cambiarlo unos mm solo corre
// los vértices de su piso (o de su tapa) por la normal de la cara: las paredes siguen verticales y nada más se mueve. El molde dice qué vértices son y entre qué
// hondos vale; fuera de ahí (el piso llega a otra cara, a otro dibujo o al fondo) hay que rehacerla. Dentro, da la misma forma que `rehacerRasgos`. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, VerticeMm } from '../../../contratos/malla';
import type { Rasgo } from '../../../contratos/rasgos';
import { triangularMalla } from '../nucleo/triangular';
import { newell } from './cara';
import { cambiarRasgo, contornosEnPieza } from './rehacer';

export interface MoldeHondo {
  /** La pieza hecha a `hondoMm`. */
  malla: MallaPieza;
  hondoMm: number;
  /** El eje de la pieza por el que se mueve el piso, y hacia dónde mira la cara en él. */
  eje: 0 | 1 | 2;
  signo: 1 | -1;
  /** Los vértices del piso: sus lugares en `malla.vertices`. */
  fondo: ReadonlySet<number>;
  /** Vale para los hondos entre estos dos, sin incluirlos (mm). */
  desdeMm: number;
  hastaMm: number;
  triangulos: number;
}

/** Lo que un vértice del piso puede salirse del contorno por el redondeo al mm. */
const HOLGURA_MM = 2.5;

/**
 * El molde del dibujo `id` de `lista`: `malla` es la pieza hecha con esa lista y `sin`, la pieza sin ese dibujo. null si su hondo no se puede cambiar corriendo
 * solo el piso: una cara inclinada (cada punto se redondea aparte), un dibujo que atraviesa, uno con otros en su piso, o paredes que no quedaron verticales. Pura.
 */
export function moldeDeHondo(malla: MallaPieza, sin: MallaPieza, lista: readonly Rasgo[], id: string): MoldeHondo | null {
  const r = lista.find((x) => x.id === id);
  if (!r || r.atravesar || !Number.isInteger(r.hondoMm) || r.hondoMm === 0) return null;
  const eje = ([0, 1, 2] as const).find((k) => Math.abs(r.plano.normal[k]) === 1);
  if (eje === undefined) return null;
  const signo = r.plano.normal[eje] as 1 | -1;
  const plano = signo * r.plano.origenMm[eje];
  if (Math.abs(plano - Math.round(plano)) > 1e-6) return null;
  // Los que están en su piso se mueven con él: la malla cambia en más sitios.
  if (cambiarRasgo(lista, id, { hondoMm: r.hondoMm + Math.sign(r.hondoMm) }).some((x, i) => x.id !== id && x !== lista[i])) return null;

  const [u, v] = ([0, 1, 2] as const).filter((k) => k !== eje) as [0 | 1 | 2, 0 | 1 | 2];
  const alto = (p: Vec3 | VerticeMm) => signo * p[eje] - Math.round(plano);
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const w of contornosEnPieza(r)) for (const p of w) (u0 = Math.min(u0, p[u])), (u1 = Math.max(u1, p[u])), (v0 = Math.min(v0, p[v])), (v1 = Math.max(v1, p[v]));
  const encima = (ps: readonly (Vec3 | VerticeMm)[]) =>
    Math.max(...ps.map((p) => p[u])) >= u0 - HOLGURA_MM && Math.min(...ps.map((p) => p[u])) <= u1 + HOLGURA_MM && Math.max(...ps.map((p) => p[v])) >= v0 - HOLGURA_MM && Math.min(...ps.map((p) => p[v])) <= v1 + HOLGURA_MM;

  // Hasta dónde: la altura del piso no cruza ninguna cara que no sea vertical (la propia cara incluida).
  const piso = -r.hondoMm;
  let [bajo, sobre] = r.hondoMm > 0 ? [-Infinity, 0] : [0, Infinity];
  const pos = new Map(sin.vertices.map((x) => [x.id, x.p]));
  for (const c of sin.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    if (newell(ps)[eje] === 0 || !encima(ps)) continue;
    const hs = ps.map(alto);
    const [lo, hi] = [Math.min(...hs), Math.max(...hs)];
    if (lo <= piso && hi >= piso) return null;
    if (hi < piso) bajo = Math.max(bajo, hi);
    else sobre = Math.min(sobre, lo);
  }

  const fondo = new Set<number>();
  const ids = new Set<number>();
  malla.vertices.forEach((x, i) => {
    if (alto(x.p) === piso && encima([x.p])) (fondo.add(i), ids.add(x.id));
  });
  if (fondo.size < 3) return null;
  const nuevas = new Map(malla.vertices.map((x) => [x.id, x.p]));
  for (const c of malla.caras) {
    const n = c.v.filter((i) => ids.has(i)).length;
    if (n > 0 && n < c.v.length && newell(c.v.map((i) => nuevas.get(i)!))[eje] !== 0) return null;
  }
  // En una pared, un triángulo con vértices del piso y otros que se quedan no puede darse vuelta: su área cambia en línea recta con lo que se corre.
  const t = triangularMalla(malla);
  for (let k = 0; k < t.indices.length; k += 3) {
    const tri = [t.indices[k]!, t.indices[k + 1]!, t.indices[k + 2]!];
    const suyos = tri.filter((i) => fondo.has(i)).length;
    if (suyos === 0 || suyos === 3) continue;
    const area = (corre: number): Vec3 => newell(tri.map((i) => malla.vertices[i]!.p.map((x, e) => (e === eje && fondo.has(i) ? x + signo * corre : x)) as Vec3));
    const [a, b] = [area(0), area(1)];
    const e = Math.abs(a[u]) >= Math.abs(a[v]) ? u : v;
    const cambia = b[e] - a[e];
    if (a[e] === 0) {
      if (area(1).some((x) => x !== 0)) return null;
      continue;
    }
    if (cambia === 0) continue;
    const cero = piso - a[e] / cambia;
    if (cero < piso) bajo = Math.max(bajo, cero);
    else sobre = Math.min(sobre, cero);
  }
  return { malla, hondoMm: r.hondoMm, eje, signo, fondo, desdeMm: 0 - sobre, hastaMm: 0 - bajo, triangulos: t.indices.length / 3 };
}

/** ¿Sirve el molde para ese hondo? Pura. */
export const enElMolde = (m: MoldeHondo, hondoMm: number): boolean => hondoMm > m.desdeMm && hondoMm < m.hastaMm;

/** Cuánto se corre el piso por su eje para pasar a ese hondo (mm). Pura. */
export const correDelMolde = (m: MoldeHondo, hondoMm: number): number => m.signo * (m.hondoMm - hondoMm);

/** La pieza a otro hondo, corriendo solo su piso; null si el molde no llega hasta ahí. No cambia el molde. Pura. */
export function mallaDelMolde(m: MoldeHondo, hondoMm: number): MallaPieza | null {
  if (!enElMolde(m, hondoMm)) return null;
  const corre = correDelMolde(m, hondoMm);
  const vertices = m.malla.vertices.map((x, i) => {
    if (!m.fondo.has(i)) return x;
    const p: VerticeMm = [x.p[0], x.p[1], x.p[2]];
    p[m.eje] += corre;
    return { ...x, p };
  });
  const { convexos: _c, choqueAproximado: _a, ...resto } = m.malla;
  return { ...resto, vertices };
}
