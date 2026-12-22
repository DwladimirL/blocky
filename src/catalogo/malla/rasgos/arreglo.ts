// Nodo `rasgos-pieza` (D-142, F16 · BL-T16-RASGOS): el arreglo plano (*planar arrangement*) de varios contornos sobre una retícula de enteros. Parte los
// lados donde se cruzan, se tocan o van encimados, redondea cada cruce a la retícula y repite hasta que no queda ninguno (*iterated snap rounding*); después
// triangula y junta los triángulos en celdas, y dice de cada celda cuántas veces la rodea cada fuente (*winding number*). Con eso, unir, encimar o recortar
// contornos es solo elegir celdas: no hay booleanas de polígonos que se rompan. Puro.
import { triangularConAristas, type Triangulacion } from './delaunay';

/** Puntos de una retícula de enteros, sin repetir. */
export class Reticula {
  readonly xs: number[] = [];
  readonly ys: number[] = [];
  private readonly porLugar = new Map<string, number>();
  /** El índice del punto (x, y); lo crea si no está. */
  punto(x: number, y: number): number {
    const k = `${x},${y}`;
    let i = this.porLugar.get(k);
    if (i === undefined) {
      i = this.xs.length;
      this.porLugar.set(k, i);
      this.xs.push(x);
      this.ys.push(y);
    }
    return i;
  }
  hay(x: number, y: number): boolean {
    return this.porLugar.has(`${x},${y}`);
  }
}

/** Una línea de lados dirigidos, con lo de adentro a la izquierda. `fuente`: de quién es. */
export interface Cadena {
  fuente: number;
  v: number[];
}

/** Vueltas del arreglo antes de rendirse: cada una parte lo que el redondeo de la anterior volvió a cruzar. */
const VUELTAS = 40;
const BASE = 2 ** 26;
const clave = (a: number, b: number) => (a < b ? a * BASE + b : b * BASE + a);

/**
 * Parte las cadenas donde se cruzan o se tocan, hasta que dos lados solo compartan puntas o sean el mismo. Cambia las cadenas en sitio (cada una conserva
 * sus puntas y sigue el mismo camino, a menos de una celda). `false` si no se pudo.
 */
export function partirCruces(r: Reticula, cadenas: readonly Cadena[]): boolean {
  const { xs, ys } = r;
  const orient = (a: number, b: number, c: number) => (xs[b]! - xs[a]!) * (ys[c]! - ys[a]!) - (ys[b]! - ys[a]!) * (xs[c]! - xs[a]!);
  /** ¿Pasa el lado a-b por la celda de `p` (a medio paso o menos)? `o`: la orientación de los tres. Un lado que pasa por un punto se parte en él (*hot pixel*). */
  const pasaPor = (a: number, b: number, p: number, o: number) => {
    if (p === a || p === b) return false;
    const dx = xs[b]! - xs[a]!;
    const dy = ys[b]! - ys[a]!;
    const ancho = Math.abs(dx) + Math.abs(dy);
    if (2 * Math.abs(o) > ancho) return false;
    // Justo por la esquina de la celda, cuenta de un solo lado: si no, dos diagonales de 1 mm que se cruzan se parten una a la otra para siempre.
    if (2 * Math.abs(o) === ancho && o > 0 !== a < b) return false;
    const t = (xs[p]! - xs[a]!) * dx + (ys[p]! - ys[a]!) * dy;
    return t > 0 && t < dx * dx + dy * dy;
  };
  for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
    const vistos = new Set<number>();
    const lados: { a: number; b: number; x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const c of cadenas)
      for (let i = 0; i + 1 < c.v.length; i++) {
        const a = c.v[i]!;
        const b = c.v[i + 1]!;
        const k = clave(a, b);
        if (a === b || vistos.has(k)) continue;
        vistos.add(k);
        lados.push({ a, b, x0: Math.min(xs[a]!, xs[b]!), x1: Math.max(xs[a]!, xs[b]!), y0: Math.min(ys[a]!, ys[b]!), y1: Math.max(ys[a]!, ys[b]!) });
      }
    lados.sort((p, q) => p.x0 - q.x0);
    const cortes = new Map<number, Set<number>>();
    const cortar = (a: number, b: number, p: number) => {
      if (p === a || p === b) return;
      const k = clave(a, b);
      const s = cortes.get(k);
      if (s) s.add(p);
      else cortes.set(k, new Set([p]));
    };
    for (let i = 0; i < lados.length; i++) {
      const s = lados[i]!;
      for (let j = i + 1; j < lados.length && lados[j]!.x0 <= s.x1 + 1; j++) {
        const t = lados[j]!;
        if (t.y0 > s.y1 + 1 || t.y1 < s.y0 - 1) continue;
        const o1 = orient(s.a, s.b, t.a);
        const o2 = orient(s.a, s.b, t.b);
        const o3 = orient(t.a, t.b, s.a);
        const o4 = orient(t.a, t.b, s.b);
        let partido = false;
        if (pasaPor(s.a, s.b, t.a, o1)) cortar(s.a, s.b, t.a), (partido = true);
        if (pasaPor(s.a, s.b, t.b, o2)) cortar(s.a, s.b, t.b), (partido = true);
        if (pasaPor(t.a, t.b, s.a, o3)) cortar(t.a, t.b, s.a), (partido = true);
        if (pasaPor(t.a, t.b, s.b, o4)) cortar(t.a, t.b, s.b), (partido = true);
        // Si ya se partió en un punto, el cruce se mira en la vuelta siguiente.
        if (partido) continue;
        if (((o1 < 0 && o2 > 0) || (o1 > 0 && o2 < 0)) && ((o3 < 0 && o4 > 0) || (o3 > 0 && o4 < 0))) {
          const f = o3 / (o3 - o4);
          const p = r.punto(Math.round(xs[s.a]! + (xs[s.b]! - xs[s.a]!) * f) || 0, Math.round(ys[s.a]! + (ys[s.b]! - ys[s.a]!) * f) || 0);
          cortar(s.a, s.b, p);
          cortar(t.a, t.b, p);
        }
      }
    }
    if (cortes.size === 0) return true;
    for (const c of cadenas) {
      const out: number[] = [];
      for (let i = 0; i < c.v.length; i++) {
        const a = c.v[i]!;
        out.push(a);
        const b = c.v[i + 1];
        if (b === undefined) continue;
        const s = cortes.get(clave(a, b));
        if (!s) continue;
        const dx = xs[b]! - xs[a]!;
        const dy = ys[b]! - ys[a]!;
        const t = (p: number) => (xs[p]! - xs[a]!) * dx + (ys[p]! - ys[a]!) * dy;
        out.push(...[...s].sort((p, q) => t(p) - t(q) || p - q));
      }
      c.v = out.filter((p, i) => i === 0 || p !== out[i - 1]);
    }
  }
  return false;
}

export interface Celdas {
  t: Triangulacion;
  /** La celda de cada triángulo. */
  deTri: Int32Array;
  /** Cuántas veces rodea cada fuente a cada celda (sin las que no la rodean). */
  vueltas: Map<number, number>[];
  /** Los lados obligados: por fuente, cuántas veces va de la punta menor a la mayor menos las que vuelve. */
  lados: Map<number, Map<number, number>>;
  /** La clave de un lado en `lados`. */
  clave: (a: number, b: number) => number;
}

/** Las celdas que forman unas cadenas ya partidas (`partirCruces`). La de afuera de todo no la rodea nadie. null si no se pudo triangular. */
export function celdasDe(r: Reticula, cadenas: readonly Cadena[]): Celdas | null {
  const lados = new Map<number, Map<number, number>>();
  const usados = new Map<number, number>();
  const xs: number[] = [];
  const ys: number[] = [];
  const locales: number[] = [];
  const local = (p: number) => {
    let i = usados.get(p);
    if (i === undefined) {
      i = xs.length;
      usados.set(p, i);
      xs.push(r.xs[p]!);
      ys.push(r.ys[p]!);
      locales.push(p);
    }
    return i;
  };
  const pares: [number, number][] = [];
  for (const c of cadenas)
    for (let i = 0; i + 1 < c.v.length; i++) {
      const a = c.v[i]!;
      const b = c.v[i + 1]!;
      if (a === b) continue;
      const k = clave(a, b);
      let l = lados.get(k);
      if (!l) {
        lados.set(k, (l = new Map()));
        pares.push([local(a), local(b)]);
      }
      l.set(c.fuente, (l.get(c.fuente) ?? 0) + (a < b ? 1 : -1));
    }
  if (xs.length < 3) return null;
  const t = triangularConAristas(xs, ys, pares);
  if (!t) return null;
  // Con los índices de la retícula; los tres puntos de afuera quedan negativos.
  const v = t.v.map((i) => (i < t.n ? locales[i]! : t.n - 1 - i));
  const N = v.length / 3;
  const deTri = new Int32Array(N).fill(-1);
  const vueltas: Map<number, number>[] = [];
  const ladoDe = (a: number, b: number) => (a < 0 || b < 0 ? undefined : lados.get(clave(a, b)));
  let semilla = 0;
  while (v[3 * semilla]! >= 0 && v[3 * semilla + 1]! >= 0 && v[3 * semilla + 2]! >= 0) semilla++;
  const llenar = (s: number, c: number, salidas: [number, number, number][]) => {
    deTri[s] = c;
    const cola = [s];
    while (cola.length) {
      const x = cola.pop()!;
      for (let i = 0; i < 3; i++) {
        const o = t.vecino[3 * x + i]!;
        if (o < 0) continue;
        if (ladoDe(v[3 * x + i]!, v[3 * x + ((i + 1) % 3)]!)) salidas.push([x, i, o]);
        else if (deTri[o] === -1) (deTri[o] = c), cola.push(o);
      }
    }
  };
  const pendientes: [number, number, number][] = [];
  vueltas.push(new Map());
  llenar(semilla, 0, pendientes);
  while (pendientes.length) {
    const [x, i, o] = pendientes.pop()!;
    if (deTri[o] !== -1) continue;
    const a = v[3 * x + i]!;
    const b = v[3 * x + ((i + 1) % 3)]!;
    // `x` está a la izquierda de a → b; `o`, a la derecha: pierde lo que el lado suma de ida.
    const w = new Map(vueltas[deTri[x]!]!);
    for (const [f, neto] of ladoDe(a, b)!) {
      const q = (w.get(f) ?? 0) - (a < b ? neto : -neto);
      if (q === 0) w.delete(f);
      else w.set(f, q);
    }
    vueltas.push(w);
    llenar(o, vueltas.length - 1, pendientes);
  }
  return { t: { v, vecino: t.vecino, n: t.n }, deTri, vueltas, lados, clave };
}

/** Las vueltas cerradas que forman unos lados dirigidos. En un punto por donde pasan varias, gira lo más a la izquierda que puede: así cada una sale simple. */
export function encadenar(lados: readonly (readonly [number, number])[], xs: readonly number[], ys: readonly number[]): number[][] {
  const desde = new Map<number, number[]>();
  for (const [a, b] of lados) {
    const l = desde.get(a);
    if (l) l.push(b);
    else desde.set(a, [b]);
  }
  const out: number[][] = [];
  for (const [inicio, primeros] of desde)
    while (primeros.length) {
      const vuelta = [inicio];
      let antes = inicio;
      let aca = primeros.pop()!;
      while (aca !== inicio) {
        vuelta.push(aca);
        const l = desde.get(aca);
        if (!l?.length) return [];
        let mejor = 0;
        if (l.length > 1) {
          const ang = (p: number, q: number) => Math.atan2(ys[q]! - ys[p]!, xs[q]! - xs[p]!);
          const llega = ang(antes, aca);
          const giro = (q: number) => {
            const d = ang(aca, q) - llega;
            return Math.atan2(Math.sin(d), Math.cos(d));
          };
          for (let i = 1; i < l.length; i++) if (giro(l[i]!) > giro(l[mejor]!)) mejor = i;
        }
        antes = aca;
        aca = l.splice(mejor, 1)[0]!;
      }
      out.push(vuelta);
    }
  return out;
}
