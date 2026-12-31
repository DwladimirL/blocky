// Nodo `rasgos-pieza` (D-142, F16 · BL-T16-RASGOS): la cara tocada. En una malla, una cara de la pieza puede estar partida en muchas (una lleva agujeros y la malla
// no los admite, D-95): aquí se juntan las vecinas del mismo plano en una región con su plano propio, sus ejes y su contorno con agujeros. Los vértices están
// redondeados al mm, así que «el mismo plano» es a menos de `FUERA_DE_PLANO_MM`. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { IdCara, IdVertice, MallaPieza, VerticeMm } from '../../../contratos/malla';
import { VERSION_MALLA } from '../../../contratos/malla';
import type { PlanoCara, PuntoCara, RechazoDibujo } from '../../../contratos/rasgos';
import { areaDeContorno, puntoEnCara } from './formas';
import { encadenar } from './arreglo';

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unitario = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return l < 1e-12 ? [0, 0, 0] : [a[0] / l || 0, a[1] / l || 0, a[2] / l || 0];
};

/** Lo que un vértice puede apartarse del plano de su cara por el redondeo al mm. */
const FUERA_DE_PLANO_MM = 0.75;
/** Dos caras vecinas con menos que esto entre sus normales (~3°) son la misma, si además están en el mismo plano. Una muy fina puede torcerse más. */
const COS_MISMA = 0.9986;
/** Una cara más angosta que esto (mm) se tuerce con el redondeo: su normal no dice nada. */
const FINA_MM = 30;

const BASE = 2 ** 26;
const ladoDe = (a: number, b: number) => a * BASE + b;

/** Una malla que se puede cambiar cara por cara. */
export class Trabajo {
  readonly pos = new Map<IdVertice, VerticeMm>();
  readonly caras = new Map<IdCara, IdVertice[]>();
  /** Qué cara tiene cada lado dirigido. */
  readonly lado = new Map<number, IdCara>();
  /** Las que se hicieron en el mismo plano (el piso de un dibujo): son una sola aunque el redondeo las tuerza. */
  readonly planoDe = new Map<IdCara, number>();
  private readonly normales = new Map<IdCara, Vec3>();
  private planos = 0;
  siguiente: number;
  constructor(m: Pick<MallaPieza, 'vertices' | 'caras' | 'siguienteId'>) {
    for (const v of m.vertices) this.pos.set(v.id, v.p);
    for (const c of m.caras) this.poner(c.v, c.id);
    this.siguiente = m.siguienteId;
  }
  poner(v: IdVertice[], id: IdCara = this.siguiente++, plano?: number): IdCara {
    this.caras.set(id, v);
    for (let i = 0; i < v.length; i++) this.lado.set(ladoDe(v[i]!, v[(i + 1) % v.length]!), id);
    if (plano !== undefined) this.planoDe.set(id, plano);
    return id;
  }
  quitar(id: IdCara): void {
    const v = this.caras.get(id)!;
    for (let i = 0; i < v.length; i++) {
      const k = ladoDe(v[i]!, v[(i + 1) % v.length]!);
      if (this.lado.get(k) === id) this.lado.delete(k);
    }
    this.caras.delete(id);
    this.planoDe.delete(id);
    this.normales.delete(id);
  }
  nuevoPlano(): number {
    return ++this.planos;
  }
  vertice(p: VerticeMm): IdVertice {
    const id = this.siguiente++;
    this.pos.set(id, p);
    return id;
  }
  /** La cara del otro lado del lado a → b. */
  enfrente(a: IdVertice, b: IdVertice): IdCara | undefined {
    return this.lado.get(ladoDe(b, a));
  }
  /** La normal de una cara, con largo = 2 × área. */
  normal(id: IdCara): Vec3 {
    let n = this.normales.get(id);
    if (!n) this.normales.set(id, (n = newell(this.caras.get(id)!.map((i) => this.pos.get(i)!))));
    return n;
  }
  /** Mete unos vértices en el lado a → b de la cara que lo tiene. */
  partirLado(a: IdVertice, b: IdVertice, dentro: readonly IdVertice[]): void {
    const id = this.lado.get(ladoDe(a, b));
    if (id === undefined || dentro.length === 0) return;
    const v = this.caras.get(id)!;
    const k = v.findIndex((x, i) => x === a && v[(i + 1) % v.length] === b);
    const plano = this.planoDe.get(id);
    this.quitar(id);
    this.poner([...v.slice(0, k + 1), ...dentro, ...v.slice(k + 1)], id, plano);
  }
  malla(): MallaPieza {
    const usados = new Set<number>();
    for (const v of this.caras.values()) for (const i of v) usados.add(i);
    return {
      version: VERSION_MALLA,
      vertices: [...this.pos].filter(([id]) => usados.has(id)).map(([id, p]) => ({ id, p: [p[0], p[1], p[2]] as VerticeMm })),
      caras: [...this.caras].map(([id, v]) => ({ id, v: [...v] })),
      siguienteId: this.siguiente,
    };
  }
}

export function newell(ps: readonly Vec3[]): Vec3 {
  // Con el primer punto de origen: exacto en mm enteros.
  const o = ps[0]!;
  const n: Vec3 = [0, 0, 0];
  for (let i = 1; i + 1 < ps.length; i++) {
    const c = cross(sub(ps[i]!, o), sub(ps[i + 1]!, o));
    n[0] += c[0];
    n[1] += c[1];
    n[2] += c[2];
  }
  return n;
}

export interface Region {
  caras: Set<IdCara>;
  /** Unitaria, hacia afuera. */
  n: Vec3;
  /** n · p = d en el plano. */
  d: number;
  areaMm2: number;
  /** Los lados de su borde, con la región a la izquierda. */
  borde: [IdVertice, IdVertice][];
}

/** La región plana que contiene la cara `semilla`: las vecinas en su mismo plano, y las vecinas de ellas. */
export function regionDe(t: Trabajo, semilla: IdCara): Region {
  const fina = (id: IdCara) => {
    const v = t.caras.get(id)!;
    let l = 0;
    for (let i = 0; i < v.length; i++) l = Math.max(l, Math.hypot(...sub(t.pos.get(v[i]!)!, t.pos.get(v[(i + 1) % v.length]!)!)));
    return Math.hypot(...t.normal(id)) / Math.max(l, 1e-9) < FINA_MM;
  };
  const juntar = (n0: Vec3, d0: number): Set<IdCara> => {
    const caras = new Set([semilla]);
    const cola = [semilla];
    while (cola.length) {
      const c = cola.pop()!;
      const v = t.caras.get(c)!;
      const plano = t.planoDe.get(c);
      for (let i = 0; i < v.length; i++) {
        const o = t.enfrente(v[i]!, v[(i + 1) % v.length]!);
        if (o === undefined || caras.has(o)) continue;
        if (plano === undefined || t.planoDe.get(o) !== plano) {
          const cos = dot(unitario(t.normal(o)), n0);
          if (cos < (fina(o) ? 0.35 : COS_MISMA)) continue;
          if (t.caras.get(o)!.some((x) => Math.abs(dot(n0, t.pos.get(x)!) - d0) > FUERA_DE_PLANO_MM)) continue;
        }
        caras.add(o);
        cola.push(o);
      }
    }
    return caras;
  };
  const medir = (caras: Iterable<IdCara>) => {
    const s: Vec3 = [0, 0, 0];
    const vs = new Set<number>();
    for (const c of caras) {
      const m = t.normal(c);
      for (let k = 0; k < 3; k++) s[k]! += m[k]!;
      for (const x of t.caras.get(c)!) vs.add(x);
    }
    const n = unitario(s);
    let [lo, hi] = [Infinity, -Infinity];
    for (const x of vs) {
      const h = dot(n, t.pos.get(x)!);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return { n, d: (lo + hi) / 2, areaMm2: Math.hypot(...s) / 2, vs };
  };
  // Primero con el plano de la semilla; después con el de todas, que el redondeo tuerce menos.
  let r = medir([semilla]);
  let caras = juntar(r.n, r.d);
  for (let i = 0; i < 2 && caras.size > 1; i++) {
    r = medir(caras);
    const otra = juntar(r.n, r.d);
    if (otra.size === caras.size) break;
    caras = otra;
  }
  r = medir(caras);
  // Una astilla con todas sus puntas en la región es de la región, mire a donde mire.
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const c of [...caras]) {
      const v = t.caras.get(c)!;
      for (let i = 0; i < v.length; i++) {
        const o = t.enfrente(v[i]!, v[(i + 1) % v.length]!);
        if (o === undefined || caras.has(o) || dot(t.normal(o), r.n) <= 0 || !fina(o) || !t.caras.get(o)!.every((x) => r.vs.has(x))) continue;
        caras.add(o);
        cambio = true;
      }
    }
  }
  const borde: [IdVertice, IdVertice][] = [];
  for (const c of caras) {
    const v = t.caras.get(c)!;
    for (let i = 0; i < v.length; i++) {
      const o = t.enfrente(v[i]!, v[(i + 1) % v.length]!);
      if (o === undefined || !caras.has(o)) borde.push([v[i]!, v[(i + 1) % v.length]!]);
    }
  }
  return { caras, n: r.n, d: r.d, areaMm2: r.areaMm2, borde };
}

/**
 * El primer eje de una cara, solo por hacia dónde mira: hacia la derecha de quien la mira de frente, con `v` hacia arriba (y hacia adelante en las de arriba y
 * abajo), como las vistas del taller. No cambia al dibujar en ella. Pura.
 */
export function ejeUDe(n: Vec3): Vec3 {
  return unitario(cross(Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], n));
}

export interface CaraDePieza {
  /** Su plano. El origen es el centro de la caja de su contorno de afuera: centrar un dibujo es ponerlo en (0, 0). */
  plano: PlanoCara;
  /** Su contorno en el plano: el de afuera (antihorario) y los agujeros (horarios). */
  contornoMm: PuntoCara[][];
  areaMm2: number;
  /** Las caras de la malla que la forman. */
  caras: IdCara[];
}

function describir(t: Trabajo, r: Region): CaraDePieza {
  const ejeU = ejeUDe(r.n);
  const plano: PlanoCara = { origenMm: [r.n[0] * r.d, r.n[1] * r.d, r.n[2] * r.d], normal: r.n, ejeU };
  const uv = new Map<number, PuntoCara>();
  for (const [a] of r.borde) uv.set(a, puntoEnCara(plano, t.pos.get(a)!).uv);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [i, [x, y]] of uv) (xs[i] = x), (ys[i] = y);
  const vueltas = encadenar(r.borde, xs, ys).map((v) => v.map((i) => uv.get(i)!));
  vueltas.sort((a, b) => areaDeContorno(b) - areaDeContorno(a));
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of vueltas[0] ?? []) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const c: PuntoCara = [(x0 + x1) / 2, (y0 + y1) / 2];
  const v = cross(r.n, ejeU);
  plano.origenMm = plano.origenMm.map((x, k) => Math.round((x + ejeU[k]! * c[0] + v[k]! * c[1]) * 1e6) / 1e6 || 0) as Vec3;
  return { plano, contornoMm: vueltas.map((w) => w.map(([x, y]): PuntoCara => [x - c[0], y - c[1]])), areaMm2: r.areaMm2, caras: [...r.caras].sort((a, b) => a - b) };
}

/** Un doblez menor que esto (~32°) entre dos caras de tamaño parecido es una curva hecha de facetas, no una arista. */
const COS_FACETA = 0.85;

/** ¿Es una faceta de una superficie curva? Lo es si dobla poco hacia dos o más vecinas que no son mucho más chicas que ella. */
function esCurva(t: Trabajo, r: Region, regionDeCara: (c: IdCara) => Region): boolean {
  const vecinas = new Set<Region>();
  for (const [a, b] of r.borde) {
    const o = t.enfrente(a, b);
    if (o === undefined) continue;
    if (dot(unitario(t.normal(o)), r.n) < COS_FACETA) continue;
    const q = regionDeCara(o);
    const cos = dot(q.n, r.n);
    if (cos > COS_FACETA && cos < COS_MISMA && q.areaMm2 > r.areaMm2 * 0.4) vecinas.add(q);
  }
  return vecinas.size >= 2;
}

function conMemoria(t: Trabajo): (c: IdCara) => Region {
  const memo = new Map<IdCara, Region>();
  return (c) => {
    let r = memo.get(c);
    if (!r) {
      r = regionDe(t, c);
      for (const x of r.caras) if (!memo.has(x)) memo.set(x, r);
      memo.set(c, r);
    }
    return r;
  };
}

/** Todas las regiones planas de una malla, curvas también: cada faceta es la suya. Una astilla puede estar en dos. Pura. */
export function regionesPlanas(m: MallaPieza): Region[] {
  const de = conMemoria(new Trabajo(m));
  return [...new Set(m.caras.map((c) => de(c.id)))];
}

export type ResultadoCara = { ok: true; cara: CaraDePieza } | { ok: false; motivo: string; rechazo?: Extract<RechazoDibujo, { codigo: 'cara-curva' }> };

/** La cara de la pieza donde está la cara `id` de su malla, o por qué no se dibuja ahí (`cara-curva`). Pura. */
export function caraTocada(m: MallaPieza, id: IdCara): ResultadoCara {
  const t = new Trabajo(m);
  if (!t.caras.has(id)) return { ok: false, motivo: 'esa cara ya no está en la pieza' };
  const de = conMemoria(t);
  const r = de(id);
  if (esCurva(t, r, de)) return { ok: false, motivo: 'esta cara es curva: toca una plana', rechazo: { codigo: 'cara-curva' } };
  return { ok: true, cara: describir(t, r) };
}

/** Todas las caras planas de la pieza, de la más grande a la más chica. Pura. */
export function carasPlanas(m: MallaPieza): CaraDePieza[] {
  const t = new Trabajo(m);
  const de = conMemoria(t);
  const vistas = new Set<Region>();
  for (const c of t.caras.keys()) vistas.add(de(c));
  return [...vistas]
    .filter((r) => !esCurva(t, r, de))
    .map((r) => describir(t, r))
    .sort((a, b) => b.areaMm2 - a.areaMm2);
}
