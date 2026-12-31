// Nodo `rasgos-pieza` (D-142, F16 · BL-T16-RASGOS): marcar la cara (*face imprint*). Los contornos de todos los dibujos de una cara se juntan con su borde en un
// arreglo plano; cada celda queda a una altura (al nivel de la cara, hundida, levantada o pasada de lado a lado) y donde dos vecinas difieren nace una pared.
// No hay booleanas de sólidos: dos dibujos que se cruzan, con el mismo hondo o no, son celdas del mismo arreglo.
//
// La retícula es la de la malla: se quita el eje hacia el que más mira la cara y quedan los otros dos, en mm enteros. Así la topología es exacta en cualquier
// ángulo, y el eje quitado se saca del plano de la cara. Hundir corre los puntos un vector entero: el piso es una copia exacta del contorno.
//
// Lo que no se puede marcar se devuelve en `fuera` para que lo haga el CSG: hundir hasta un borde donde la pieza termina, levantar contra una pared, o atravesar
// hacia algo que no es una sola cara plana. Levantar en un borde o hundir junto a una pared sí se marca: se recorta en el borde. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { IdVertice, VerticeMm } from '../../../contratos/malla';
import { PARED_MIN_HUECO_MM } from '../../../contratos/malla';
import type { PuntoCara, RechazoDibujo } from '../../../contratos/rasgos';
import { Reticula, celdasDe, encadenar, partirCruces, type Cadena, type Celdas } from './arreglo';
import { type Region, type Trabajo, cross, dot, ejeUDe, newell, regionDe, sub, unitario } from './cara';

/** Un dibujo listo para marcar. */
export interface Marca {
  id: string;
  /** Sus vueltas en el marco de la pieza (mm), con lo de adentro a la izquierda vistas desde afuera. */
  vueltas: Vec3[][];
  /** Entero: positivo hunde, negativo levanta. */
  hondoMm: number;
  atravesar: boolean;
}

export type FallaMarca = { ok: false; rasgo?: string; motivo: string; rechazo?: RechazoDibujo; /** El dibujo no está sobre ninguna cara: no es que no quepa. */ sinCara?: true };

/** La retícula de una cara: sus dos ejes y cómo volver al plano. */
class PlanoReticula {
  private readonly ax: number;
  private readonly u: number;
  private readonly w: number;
  private readonly s: number;
  /** Los puntos cuyo plano se corrió para repartir el redondeo. */
  private readonly corridos = new Map<number, number>();
  constructor(
    private readonly n: Vec3,
    private readonly d: number,
    private readonly peso = 1,
  ) {
    const [x, y, z] = n.map(Math.abs) as [number, number, number];
    this.ax = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
    [this.u, this.w] = this.ax === 0 ? [1, 2] : this.ax === 1 ? [2, 0] : [0, 1];
    this.s = n[this.ax]! > 0 ? 1 : -1;
  }
  punto(r: Reticula, p: Vec3): number {
    return r.punto(Math.round(p[this.u]!) || 0, Math.round(p[this.w]! * this.s) || 0);
  }
  /**
   * El lugar de la retícula para un punto nuevo del contorno: entre los veinticinco más cercanos, el que casi no lo corre y casi no se sale del plano al redondear.
   * En una cara inclinada, tomar siempre el más cercano deja la cara con bultos de medio milímetro; en una derecha es lo mismo. `correr`: cuánto se aparta su plano.
   */
  private elegir(p: Vec3, correr: number): { x: number; y: number; sale: number } {
    const d = this.d + correr;
    const x = Math.round(p[this.u]!);
    const y = Math.round(p[this.w]! * this.s);
    let costo = Infinity;
    const mejor = { x, y, sale: 0 };
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const z = (d - this.n[this.u]! * (x + i) - this.n[this.w]! * (y + j) * this.s) / this.n[this.ax]!;
        const sale = (Math.round(z) - z) * this.n[this.ax]!;
        const [a, b, c] = [x + i - p[this.u]!, y + j - p[this.w]! * this.s, z - p[this.ax]!];
        const k = this.peso * (a * a + b * b + c * c) + sale * sale;
        if (k < costo - 1e-9) (costo = k), (mejor.x = x + i || 0), (mejor.y = y + j || 0), (mejor.sale = sale + correr);
      }
    return mejor;
  }
  cerca(r: Reticula, p: Vec3, correr = 0): number {
    const { x, y } = this.elegir(p, correr);
    const i = r.punto(x, y);
    if (correr !== 0) this.corridos.set(i, this.d + correr);
    return i;
  }
  /** Cuánto se sale del plano el lugar que toca con ese corrimiento (mm). */
  saleCon(p: Vec3, correr: number): number {
    return this.elegir(p, correr).sale;
  }
  /** El área en la cara de un triángulo de la retícula (mm²). */
  area(r: Reticula, a: number, b: number, c: number): number {
    const [x, y] = [r.xs, r.ys];
    return ((x[b]! - x[a]!) * (y[c]! - y[a]!) - (y[b]! - y[a]!) * (x[c]! - x[a]!)) / 2 / Math.abs(this.n[this.ax]!);
  }
  /** El punto del plano sobre un lugar de la retícula, en mm enteros. */
  lugar(r: Reticula, i: number): VerticeMm {
    const p: VerticeMm = [0, 0, 0];
    const x = r.xs[i]!;
    const y = r.ys[i]! * this.s;
    p[this.u] = x;
    p[this.w] = y || 0;
    p[this.ax] = Math.round(((this.corridos.get(i) ?? this.d) - this.n[this.u]! * x - this.n[this.w]! * y) / this.n[this.ax]!) || 0;
    return p;
  }
}

/**
 * Cuánto pesa correr un punto en la cara frente a sacarlo de su plano (los dos al cuadrado). Los bultos del redondeo son lo que cruza la malla consigo misma:
 * medido en 756 dibujos sobre caras de 15° a 45°, con 0,08 se cruza en 12 y con 0,01 en 3, pero con 0,08 los trazos finos quedan más parejos. Se empieza por
 * 0,08 y, si se cruza, se sigue con `OTROS_REPARTOS`: así no falla ninguno.
 */
const PESO_CORRER = 0.08;

/** Cómo se reparte el redondeo a mm de una cara inclinada. */
export interface Reparto {
  /** Lo que pesa correr un punto en la cara (ver `PESO_CORRER`). */
  peso: number;
  /** Las paredes lo más derechas que se pueda, aunque el piso pierda hasta medio mm de hondo: dos contornos a 1 mm con hondos distintos no se cruzan. */
  recto: boolean;
  /** Lo que un vértice de una cara de más de tres lados puede salirse de su plano antes de partirla en triángulos (mm). */
  torcidaMm: number;
  /** Correr puntos nuevos para que el volumen dé justo; sin esto la cara queda lo más plana que se puede. */
  compensa: boolean;
}
export const REPARTO: Reparto = { peso: PESO_CORRER, recto: false, torcidaMm: 0.8, compensa: true };
/** Los que se prueban si con `REPARTO` la malla se cruza consigo misma. */
export const OTROS_REPARTOS: readonly Reparto[] = [
  { peso: 0.01, recto: false, torcidaMm: 0.8, compensa: true },
  { peso: 0.002, recto: false, torcidaMm: 0.05, compensa: true },
  { peso: 0.01, recto: false, torcidaMm: 0.05, compensa: false },
  { peso: 0.01, recto: true, torcidaMm: 0.05, compensa: false },
  { peso: 0.05, recto: true, torcidaMm: 0.05, compensa: false },
];
/** Lo mismo para el corrimiento del piso: en un grabado, inclinar la pared se ve más que perder unas décimas de hondo; en algo hondo, 1 o 2 mm ya no se ven. */
const pesoInclinar = (h: number) => 0.2 * Math.min(1, (8 / h) ** 2);

/** El vector entero que más se parece a subir `h` por la normal: que no pierda hondo, y que casi no se incline. */
function correrA(n: Vec3, h: number, recto: boolean): Vec3 {
  const base = n.map((x) => Math.round(x * h));
  let [mejor, costo] = [base as Vec3, Infinity];
  const peso = recto ? 1 : pesoInclinar(h);
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++)
      for (let k = -2; k <= 2; k++) {
        const v: Vec3 = [base[0]! + i, base[1]! + j, base[2]! + k];
        const sube = dot(n, v);
        const c = peso * Math.max(0, dot(v, v) - sube * sube) + (sube - h) ** 2;
        if (c < costo - 1e-9) (costo = c), (mejor = v);
      }
  return mejor.map((x) => x || 0) as Vec3;
}

const PASA = -Infinity;

/** ¿Están todos los puntos de una cara a `torcidaMm` o menos de su plano? */
export function esPlana(ps: readonly Vec3[], torcidaMm: number): boolean {
  if (ps.length <= 3) return true;
  const n = unitario(newell(ps));
  if (n[0] === 0 && n[1] === 0 && n[2] === 0) return false;
  let h = 0;
  const hs = ps.map((p) => dot(n, p));
  for (const x of hs) h += x / hs.length;
  return hs.every((x) => Math.abs(x - h) <= torcidaMm);
}

/** ¿Está el punto dentro de unas vueltas (lados dirigidos)? Cuenta vueltas (*winding number*). */
export function dentroDe(vueltas: readonly (readonly PuntoCara[])[], [x, y]: PuntoCara): boolean {
  let w = 0;
  for (const v of vueltas)
    for (let i = 0; i < v.length; i++) {
      const a = v[i]!;
      const b = v[(i + 1) % v.length]!;
      if (a[1] <= y !== b[1] <= y) {
        const lado = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]);
        if (b[1] > a[1] && lado > 0) w++;
        else if (b[1] < a[1] && lado < 0) w--;
      }
    }
  return w !== 0;
}

/**
 * Las alturas sobre el plano de la cara a las que un prisma con ese contorno toca otra parte de la pieza (la pared del fondo, un techo): `abajo`, la más
 * cercana hacia adentro, y `arriba`, hacia afuera; ±Infinity si no hay. Exacta: la distancia a una cara plana es extrema en una punta o en un cruce de lados.
 * `sinParedes` deja fuera las caras empinadas (para lo que cruza un borde: la pared que cruza no es su fondo). `estorba` mira además si alguna otra cara queda entre el plano y `hasta`.
 */
export function alcance(t: Trabajo, r: Region, vueltas: readonly Vec3[][], entre?: { region?: Region; sinParedes?: boolean }): { abajo: number; arriba: number; estorba: boolean } {
  const U = ejeUDe(r.n);
  const V = cross(r.n, U);
  const uv = vueltas.map((v) => v.map((p): PuntoCara => [dot(U, p), dot(V, p)]));
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const v of uv) for (const [x, y] of v) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  let abajo = -Infinity;
  let arriba = Infinity;
  let estorba = false;
  const e = entre?.region;
  /** Altura de la cara de salida sobre un punto del plano. */
  const salida = e ? (p: PuntoCara) => (e.d - r.d * dot(e.n, r.n) - p[0] * dot(e.n, U) - p[1] * dot(e.n, V)) / dot(e.n, r.n) : null;
  for (const [id, cara] of t.caras) {
    if (r.caras.has(id) || e?.caras.has(id)) continue;
    const nf = t.normal(id);
    const mira = dot(nf, r.n);
    // Al salir de un sólido (o al chocar desde afuera con otro) la cara siempre mira en contra.
    const enContra = mira < (entre?.sinParedes ? -0.5 : -1e-3) * Math.hypot(...nf);
    if (!enContra && !salida) continue;
    const ps = cara.map((i) => {
      const p = t.pos.get(i)!;
      return [dot(U, p), dot(V, p), dot(r.n, p) - r.d] as Vec3;
    });
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of ps) (a0 = Math.min(a0, p[0])), (a1 = Math.max(a1, p[0])), (b0 = Math.min(b0, p[1])), (b1 = Math.max(b1, p[1]));
    if (a0 > x1 || a1 < x0 || b0 > y1 || b1 < y0) continue;
    const anotar = (x: number, y: number, h: number) => {
      if (enContra) {
        if (h < 0.5) abajo = Math.max(abajo, Math.min(0, h));
        else arriba = Math.min(arriba, h);
      }
      if (salida && h < -0.6 && h > salida([x, y]) + 0.6) estorba = true;
    };
    for (const p of ps) if (dentroDe(uv, [p[0], p[1]])) anotar(p[0], p[1], p[2]);
    if (Math.abs(mira) > 1e-6 * Math.hypot(...nf)) {
      const df = dot(nf, t.pos.get(cara[0]!)!);
      const [nu, nv] = [dot(nf, U), dot(nf, V)];
      const suya = [ps.map((p): PuntoCara => [p[0], p[1]])];
      for (const v of uv) for (const q of v) if (q[0] >= a0 && q[0] <= a1 && q[1] >= b0 && q[1] <= b1 && dentroDe(suya, q)) anotar(q[0], q[1], (df - nu * q[0] - nv * q[1]) / mira - r.d);
    }
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]!;
      const q = ps[(i + 1) % ps.length]!;
      if (Math.max(p[0], q[0]) < x0 || Math.min(p[0], q[0]) > x1 || Math.max(p[1], q[1]) < y0 || Math.min(p[1], q[1]) > y1) continue;
      for (const v of uv)
        for (let j = 0; j < v.length; j++) {
          const c = v[j]!;
          const f = v[(j + 1) % v.length]!;
          const o1 = (q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]);
          const o2 = (q[0] - p[0]) * (f[1] - p[1]) - (q[1] - p[1]) * (f[0] - p[0]);
          if (o1 * o2 >= 0) continue;
          const o3 = (f[0] - c[0]) * (p[1] - c[1]) - (f[1] - c[1]) * (p[0] - c[0]);
          const o4 = (f[0] - c[0]) * (q[1] - c[1]) - (f[1] - c[1]) * (q[0] - c[0]);
          if (o3 * o4 >= 0) continue;
          const k = o3 / (o3 - o4);
          anotar(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k);
        }
    }
  }
  return { abajo, arriba, estorba };
}

/** La primera cara que encuentra un rayo desde `p` (en la cara) hacia adentro. */
function primeraAbajo(t: Trabajo, r: Region, p: Vec3): { cara: number; altura: number } | null {
  const U = ejeUDe(r.n);
  const V = cross(r.n, U);
  const q: PuntoCara = [dot(U, p), dot(V, p)];
  let mejor: { cara: number; altura: number } | null = null;
  for (const [id, cara] of t.caras) {
    if (r.caras.has(id)) continue;
    const nf = t.normal(id);
    const mira = dot(nf, r.n);
    if (mira > -1e-3 * Math.hypot(...nf)) continue;
    const altura = dot(nf, sub(t.pos.get(cara[0]!)!, p)) / mira;
    if (altura > -0.5 || (mejor && altura <= mejor.altura)) continue;
    if (dentroDe([cara.map((i): PuntoCara => [dot(U, t.pos.get(i)!), dot(V, t.pos.get(i)!)])], q)) mejor = { cara: id, altura };
  }
  return mejor;
}

/** Hasta dónde se puede hundir (sin contar la pared mínima) y levantar un contorno sobre una cara, en mm. */
export function hondoDisponible(t: Trabajo, r: Region, vueltas: readonly Vec3[][]): { hundirMm: number; levantarMm: number } {
  const a = alcance(t, r, vueltas);
  return { hundirMm: -a.abajo, levantarMm: a.arriba };
}

const mm = (x: number) => `${Math.max(0, Math.floor(x))} mm`;

interface Planteo {
  plano: PlanoReticula;
  ret: Reticula;
  /** El vértice de la pieza en cada lugar del borde. */
  idDe: Map<number, IdVertice>;
  /** Cada punto de los contornos: dónde cayó y dónde estaba en el plano. */
  puestos: { lugar: number; en: Vec3 }[];
  cadenas: Cadena[];
  /** Las primeras cadenas son los lados del borde, en el orden de `Region.borde`. */
  nBorde: number;
  celdas: Celdas;
  /** Qué dibujos cubren cada celda; null fuera de la cara. */
  cubren: (Marca[] | null)[];
  altura: (number | null)[];
  /** El corrimiento de cada altura, en mm enteros. */
  corre: Map<number, Vec3>;
}

/** Intentos de repartir el redondeo de una cara inclinada, y el error de volumen (en partes de lo tallado) con que ya está bien. */
const INTENTOS_VOLUMEN = 16;
const CORRIMIENTOS_MM = [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45];
const ERROR_VOLUMEN = 0.004;

/**
 * El borde de la cara y los contornos en la misma retícula, con la altura de cada celda. En una cara inclinada los puntos nuevos no caen justo en el plano, y unas
 * décimas de mm sobre toda la cara pueden pesar más que un grabado: se corre el plano de uno en uno de los puntos nuevos hasta que el volumen que cambia sea el del dibujo (*error compensation*).
 */
function plantear(t: Trabajo, r: Region, marcas: readonly Marca[], reparte: Reparto): Planteo | null {
  let mejor: Planteo | null = null;
  let error = Infinity;
  const corrido = new Map<number, number>();
  const probados = new Set<string>();
  let viejo = 0;
  for (const c of r.caras) {
    const v = t.caras.get(c)!.map((i) => t.pos.get(i)!);
    for (let i = 1; i + 1 < v.length; i++) viejo += (dot(r.n, cross(sub(v[i]!, v[0]!), sub(v[i + 1]!, v[0]!))) / 2) * ((dot(r.n, v[0]!) + dot(r.n, v[i]!) + dot(r.n, v[i + 1]!)) / 3 - r.d);
  }
  for (let k = 0; k < (reparte.compensa ? INTENTOS_VOLUMEN : 1); k++) {
    const p = plantearEn(t, r, marcas, new PlanoReticula(r.n, r.d, reparte.peso), corrido, reparte.recto);
    if (!p) break;
    let [falta, tallado] = [-viejo, 0];
    // El área que carga cada punto: un tercio de la de sus triángulos.
    const carga = new Map<number, number>();
    const salen = new Map<number, number>();
    const sale = (i: number) => {
      let h = salen.get(i);
      if (h === undefined) {
        const id = p.idDe.get(i);
        salen.set(i, (h = dot(r.n, id === undefined ? p.plano.lugar(p.ret, i) : t.pos.get(id)!) - r.d));
      }
      return h;
    };
    for (let x = 0; x < p.celdas.deTri.length; x++) {
      const h = p.altura[p.celdas.deTri[x]!]!;
      if (h === null) continue;
      const [a, b, c] = [p.celdas.t.v[3 * x]!, p.celdas.t.v[3 * x + 1]!, p.celdas.t.v[3 * x + 2]!];
      const area = p.plano.area(p.ret, a, b, c);
      if (h === PASA) {
        falta += (viejo * area) / r.areaMm2;
        continue;
      }
      for (const i of [a, b, c]) {
        falta += (area / 3) * sale(i);
        carga.set(i, (carga.get(i) ?? 0) + area / 3);
      }
      if (h !== 0) {
        falta += area * (dot(r.n, p.corre.get(h)!) - h);
        tallado += area * Math.abs(h);
      }
    }
    if (Math.abs(falta) < error) (error = Math.abs(falta)), (mejor = p);
    if (Math.abs(falta) <= tallado * ERROR_VOLUMEN) break;
    // El punto que, corrido, deja el error más cerca de cero.
    let [queda, cual, cuanto] = [Math.abs(falta), -1, 0];
    p.puestos.forEach(({ lugar, en }, j) => {
      const c = carga.get(lugar);
      if (c === undefined || p.idDe.has(lugar)) return;
      for (const x of CORRIMIENTOS_MM) {
        if (x === (corrido.get(j) ?? 0) || probados.has(`${j},${x}`)) continue;
        const q = Math.abs(falta + c * (p.plano.saleCon(en, x) - sale(lugar)));
        if (q < queda - 1) (queda = q), (cual = j), (cuanto = x);
      }
    });
    if (cual < 0) break;
    corrido.set(cual, cuanto);
    probados.add(`${cual},${cuanto}`);
  }
  return mejor;
}

/** Hacia dónde sigue la pieza al otro lado de un borde de la cara: arriba (una pared, positivo) o abajo (termina, negativo). null si no hay nada. */
function haciaDonde(t: Trabajo, r: Region, a: IdVertice, b: IdVertice): number | null {
  const o = t.enfrente(a, b);
  return o === undefined ? null : dot(r.n, cross(unitario(t.normal(o)), unitario(sub(t.pos.get(a)!, t.pos.get(b)!))));
}
/** Hundir hasta un borde donde la pieza termina, o levantar contra una pared, no se puede marcar. */
const esDelCsg = (hunde: boolean, sube: number) => (hunde ? sube < 0.02 : sube > -0.02);

/** Un dibujo que llega justo al borde (a esto o menos, en mm) no se sale: se arrima hacia adentro y queda una pared fina. */
const ARRIMO_MM = 1.3;

/** El dibujo con los puntos que rozan un borde que no puede pasar, corridos hacia adentro. Si de verdad lo cruza, queda como está. */
function arrimar(t: Trabajo, r: Region, sigue: readonly number[], m: Marca): Marca {
  let vueltas = m.vueltas;
  r.borde.forEach(([a, b], i) => {
    if (!esDelCsg(m.hondoMm > 0, sigue[i]!)) return;
    const pa = t.pos.get(a)!;
    const lado = sub(t.pos.get(b)!, pa);
    const largo = Math.hypot(...lado);
    const e = unitario(lado);
    const adentro = cross(r.n, e);
    let cruza = false;
    let roza = false;
    const dist = (p: Vec3) => {
      const d = sub(p, pa);
      const x = dot(e, d);
      return x < -ARRIMO_MM || x > largo + ARRIMO_MM ? Infinity : dot(adentro, d);
    };
    for (const v of vueltas)
      for (const p of v) {
        const s = dist(p);
        // Lejos por afuera puede ser otra parte de una cara con entrantes: solo cuenta lo que está cerca o el tramo que lo cruza.
        if (s < -1) cruza = true;
        else if (s < ARRIMO_MM) roza = true;
      }
    if (!roza || cruza) return;
    vueltas = vueltas.map((v) =>
      v.map((p) => {
        const s = dist(p);
        return s < ARRIMO_MM ? ([0, 1, 2].map((k) => p[k]! + adentro[k]! * (ARRIMO_MM - s)) as Vec3) : p;
      }),
    );
  });
  return vueltas === m.vueltas ? m : { ...m, vueltas };
}

/** Vueltas de apartar los dibujos que se rozan en un punto. */
const VUELTAS_ROCE = 6;

/**
 * Los puntos donde dos partes hundidas (o levantadas) se tocan solo por la esquina: ahí cuatro paredes compartirían una misma arista vertical y la malla no
 * sería de variedad (*non-manifold edge*).
 */
function puntosDeRoce(c: Celdas, altura: readonly (number | null)[]): Set<number> {
  const paredes = new Map<number, [number, number][]>();
  recorrerLados(c, altura, (_x, a, b, h, otra) => {
    const o = otra ?? 0;
    if (h === o || (otra !== null && h < o)) return;
    for (const p of [a, b]) {
      const l = paredes.get(p);
      const tramo: [number, number] = [Math.min(h, o), Math.max(h, o)];
      if (l) l.push(tramo);
      else paredes.set(p, [tramo]);
    }
  });
  const out = new Set<number>();
  for (const [p, l] of paredes) if (l.length > 2 && l.some(([lo]) => l.filter((x) => x[0] <= lo && x[1] > lo).length > 2)) out.add(p);
  return out;
}

/** Corre 1 o 2 mm hacia adentro de su dibujo el punto `p` de un contorno: quedan separados por una pared fina. */
function apartar(ret: Reticula, cadenas: readonly Cadena[], nBorde: number, p: number): void {
  for (let k = cadenas.length - 1; k >= nBorde; k--) {
    const v = cadenas[k]!.v;
    const i = v.indexOf(p);
    if (i < 0) continue;
    const a = v[(i + v.length - 2) % (v.length - 1)]!;
    const b = v[i + 1]!;
    const d = [ret.xs[b]! - ret.xs[a]!, ret.ys[b]! - ret.ys[a]!] as const;
    const l = Math.hypot(...d) || 1;
    const q = ret.punto(ret.xs[p]! + Math.round((-d[1] / l) * 1.5) || 0, ret.ys[p]! + Math.round((d[0] / l) * 1.5) || 0);
    v[i] = q;
    if (i === 0) v[v.length - 1] = q;
    return;
  }
}

/** Pasa por cada lado obligado desde cada celda de la cara que lo tiene, con la altura de los dos lados (null: fuera de la cara). */
function recorrerLados(c: Celdas, altura: readonly (number | null)[], accion: (x: number, a: number, b: number, h: number, otra: number | null) => void): void {
  for (let x = 0; x < c.deTri.length; x++) {
    const h = altura[c.deTri[x]!]!;
    if (h === null) continue;
    for (let i = 0; i < 3; i++) {
      const [a, b] = [c.t.v[3 * x + i]!, c.t.v[3 * x + ((i + 1) % 3)]!];
      if (c.lados.has(c.clave(a, b))) accion(x, a, b, h, altura[c.deTri[c.t.vecino[3 * x + i]!]!]!);
    }
  }
}

function plantearEn(t: Trabajo, r: Region, marcas: readonly Marca[], plano: PlanoReticula, corrido: ReadonlyMap<number, number>, recto: boolean): Planteo | null {
  const ret = new Reticula();
  const idDe = new Map<number, IdVertice>();
  const cadenas: Cadena[] = [];
  for (const [a, b] of r.borde) {
    const ab = [a, b].map((id) => {
      const i = plano.punto(ret, t.pos.get(id)!);
      if ((idDe.get(i) ?? id) !== id) return -1;
      idDe.set(i, id);
      return i;
    });
    if (ab.includes(-1)) return null;
    cadenas.push({ fuente: 0, v: ab });
  }
  const nBorde = cadenas.length;
  const puestos: Planteo['puestos'] = [];
  marcas.forEach((m, k) => {
    for (const v of m.vueltas) {
      const ids = v.map((p) => {
        const h = r.d - dot(r.n, p);
        const en: Vec3 = [p[0] + r.n[0] * h, p[1] + r.n[1] * h, p[2] + r.n[2] * h];
        const lugar = plano.cerca(ret, en, corrido.get(puestos.length) ?? 0);
        puestos.push({ lugar, en });
        return lugar;
      });
      const sin = ids.filter((p, i) => p !== ids[(i + 1) % ids.length]);
      if (sin.length >= 3) cadenas.push({ fuente: k + 1, v: [...sin, sin[0]!] });
    }
  });
  for (let vuelta = 0; ; vuelta++) {
    const celdas = partirCruces(ret, cadenas) ? celdasDe(ret, cadenas) : null;
    if (!celdas) return null;
    const cubren = celdas.vueltas.map((w) => ((w.get(0) ?? 0) > 0 ? marcas.filter((_, k) => (w.get(k + 1) ?? 0) > 0) : null));
    // En una cara inclinada dos hondos casi iguales pueden caer en el mismo corrimiento: son uno.
    const corre = new Map<number, Vec3>();
    const igual = new Map<string, number>([['0,0,0', 0]]);
    const altura = cubren.map((c) => {
      if (!c) return null;
      let h = 0;
      for (const m of c) h = m.hondoMm < 0 ? Math.max(h, -m.hondoMm) : Math.min(h > 0 ? 0 : h, m.atravesar ? PASA : -m.hondoMm);
      if (h === 0 || h === PASA) return h;
      const v = correrA(r.n, h, recto);
      const q = igual.get(v.join()) ?? h;
      igual.set(v.join(), q);
      if (!corre.has(q)) corre.set(q, v);
      return q;
    });
    const roces = puntosDeRoce(celdas, altura);
    if (roces.size === 0 || vuelta === VUELTAS_ROCE) return { plano, ret, idDe, puestos, cadenas, nBorde, celdas, cubren, altura, corre };
    for (const p of roces) apartar(ret, cadenas, nBorde, p);
  }
}

/**
 * Marca unos dibujos en una región plana de `t` (la cambia). Si alguno no se puede marcar, no cambia nada: dice cuáles en `fuera` (para el CSG) o por qué no.
 * En lo que dos dibujos comparten manda el más hondo, o el más alto; entre uno hundido y uno levantado, el último de la lista.
 */
export function marcarRegion(t: Trabajo, r: Region, pedidas: readonly Marca[], reparte: Reparto = REPARTO): { ok: true; fuera: string[] } | FallaMarca {
  const irregular: FallaMarca = { ok: false, motivo: 'esta cara es demasiado irregular para dibujar en ella' };
  const sigue = r.borde.map(([a, b]) => haciaDonde(t, r, a, b));
  if (sigue.includes(null)) return irregular;
  const marcas = pedidas.map((m) => arrimar(t, r, sigue as number[], m));
  const p = plantear(t, r, marcas, reparte);
  if (!p) return irregular;
  const { torcidaMm } = reparte;
  const { plano, ret, idDe, cadenas, nBorde, cubren, corre } = p;
  let { celdas, altura } = p;
  for (const m of marcas) if (!cubren.some((c) => c?.includes(m))) return { ok: false, rasgo: m.id, motivo: 'es más fino que 1 mm o quedó fuera de la cara' };

  // 3. Lo que llega al borde de la cara: ¿se recorta ahí o es del CSG?
  const fuera = new Set<string>();
  const inclina = new Map<number, number>();
  for (let i = 0; i < nBorde; i++) {
    const v = cadenas[i]!.v;
    for (let k = 0; k + 1 < v.length; k++) inclina.set(celdas.clave(v[k]!, v[k + 1]!), sigue[i]!);
  }
  let sobran = false;
  recorrerLados(celdas, altura, (x, a, b, h, otra) => {
    if (otra !== null) {
      if (otra === h) sobran = true;
      return;
    }
    if (h === 0) return;
    if (esDelCsg(h < 0, inclina.get(celdas.clave(a, b)) ?? 0)) for (const m of cubren[celdas.deTri[x]!]!) if (h > 0 === m.hondoMm < 0) fuera.add(m.id);
  });

  // 4. ¿Cabe el hondo?
  for (const m of marcas) {
    if (m.atravesar || fuera.has(m.id)) continue;
    const { abajo, arriba } = alcance(t, r, m.vueltas);
    if (m.hondoMm > 0 && -abajo - m.hondoMm < PARED_MIN_HUECO_MM - 1e-6) {
      const quedanMm = Math.max(0, -abajo - m.hondoMm);
      return { ok: false, rasgo: m.id, motivo: `con ese hondo la pared quedaría en ${mm(quedanMm)}: aquí hay ${mm(-abajo)} de fondo`, rechazo: { codigo: 'pared', quedanMm } };
    }
    if (m.hondoMm < 0 && arriba + m.hondoMm < 0)
      return { ok: false, rasgo: m.id, motivo: `no cabe tan alto: choca con otra parte de la pieza a ${mm(arriba)}`, rechazo: { codigo: 'no-cabe', medidaMm: -m.hondoMm, maximaMm: Math.floor(arriba) } };
  }

  // 5. Los lados que ya no separan nada (dentro de lo que dos dibujos comparten) se van.
  if (sobran) {
    const alturas = [...new Set(altura.filter((h): h is number => h !== null))].sort((a, b) => a - b);
    const nuevas: Cadena[] = [];
    recorrerLados(celdas, altura, (_x, a, b, h, otra) => {
      if (otra !== h) nuevas.push({ fuente: alturas.indexOf(h), v: [a, b] });
    });
    const otras = celdasDe(ret, nuevas);
    if (!otras) return irregular;
    celdas = otras;
    altura = celdas.vueltas.map((w) => {
      for (const [f, k] of w) if (k > 0) return alturas[f]!;
      return null;
    });
  }
  const C = celdas;
  const A = altura;

  // 6. Por dónde sale lo que atraviesa: cada celda, por una sola cara plana.
  interface Salida {
    region: Region;
    vueltas: [number, number][];
  }
  const salidas: Salida[] = [];
  A.forEach((h, c) => {
    if (h !== PASA) return;
    const lados: [number, number][] = [];
    let dentro: Vec3 = [0, 0, 0];
    let mayor = 0;
    for (let x = 0; x < C.deTri.length; x++) {
      if (C.deTri[x] !== c) continue;
      const vs = [0, 1, 2].map((i) => C.t.v[3 * x + i]!);
      for (let i = 0; i < 3; i++) if (C.lados.has(C.clave(vs[i]!, vs[(i + 1) % 3]!))) lados.push([vs[i]!, vs[(i + 1) % 3]!]);
      const ps = vs.map((i) => plano.lugar(ret, i));
      const area = Math.hypot(...newell(ps));
      if (area > mayor) (mayor = area), (dentro = [0, 1, 2].map((k) => (ps[0]![k]! + ps[1]![k]! + ps[2]![k]!) / 3) as Vec3);
    }
    const deEsta = () => {
      const U = ejeUDe(r.n);
      const V = cross(r.n, U);
      const uv = (p: Vec3): PuntoCara => [dot(U, p), dot(V, p)];
      for (const m of marcas) if (m.atravesar && dentroDe(m.vueltas.map((v) => v.map(uv)), uv(dentro))) fuera.add(m.id);
    };
    const golpe = primeraAbajo(t, r, dentro);
    if (!golpe) return deEsta();
    let s = salidas.find((q) => q.region.caras.has(golpe.cara));
    if (!s) salidas.push((s = { region: regionDe(t, golpe.cara), vueltas: [] }));
    const vueltas = encadenar(lados, ret.xs, ret.ys).map((v) => v.map((i) => plano.lugar(ret, i) as Vec3));
    if (dot(s.region.n, r.n) > -0.2 || alcance(t, r, vueltas, { region: s.region }).estorba) return deEsta();
    s.vueltas.push(...lados);
  });
  if (fuera.size) return { ok: true, fuera: [...fuera] };

  /** Lo que un lado de arriba es abajo: los puntos de la cara de salida, de punta a punta. */
  const abajoDe = new Map<number, number[]>();
  const LADO = 2 ** 26;
  const pendientes: (() => void)[] = [];
  for (const s of salidas) {
    const p2 = new PlanoReticula(s.region.n, s.region.d, PESO_CORRER);
    const r2 = new Reticula();
    const id2 = new Map<number, IdVertice>();
    const cad: Cadena[] = [];
    for (const [a, b] of s.region.borde) {
      const ab = [a, b].map((id) => {
        const i = p2.punto(r2, t.pos.get(id)!);
        id2.set(i, id);
        return i;
      });
      cad.push({ fuente: 0, v: ab });
    }
    const n2 = cad.length;
    const cae = (i: number) => {
      const p = plano.lugar(ret, i);
      const h = (s.region.d - dot(s.region.n, p)) / dot(s.region.n, r.n);
      return p2.cerca(r2, [p[0] + r.n[0] * h, p[1] + r.n[1] * h, p[2] + r.n[2] * h]);
    };
    // Vista desde afuera de la salida, la vuelta va al revés.
    for (const [a, b] of s.vueltas) cad.push({ fuente: 1, v: [cae(b), cae(a)] });
    const c2 = partirCruces(r2, cad) ? celdasDe(r2, cad) : null;
    const toca =
      !c2 ||
      cad.slice(0, n2).some((c) => c.v.length > 2) ||
      cad.slice(n2).some((c) => c.v.some((i) => id2.has(i))) ||
      c2.vueltas.some((w) => (w.get(1) ?? 0) !== 0 && (w.get(0) ?? 0) !== 1);
    if (toca) return { ok: true, fuera: marcas.filter((m) => m.atravesar).map((m) => m.id) };
    pendientes.push(() => {
      const vertice = (i: number) => {
        let id = id2.get(i);
        if (id === undefined) id2.set(i, (id = t.vertice(p2.lugar(r2, i))));
        return id;
      };
      for (const c of s.region.caras) t.quitar(c);
      caras(t, r2, c2, torcidaMm, (c) => ((c2.vueltas[c]!.get(0) ?? 0) > 0 && (c2.vueltas[c]!.get(1) ?? 0) <= 0 ? vertice : null));
      s.vueltas.forEach(([a, b], k) => abajoDe.set(b * LADO + a, cad[n2 + k]!.v.map(vertice)));
    });
  }

  // 7. Ahora sí se cambia la malla: el borde partido entra en las caras vecinas, y salen las caras nuevas.
  for (const p of pendientes) p();
  const porAltura = new Map<string, IdVertice>();
  const enAltura = (i: number, h: number): IdVertice => {
    if (h === 0) {
      let id = idDe.get(i);
      if (id === undefined) idDe.set(i, (id = t.vertice(plano.lugar(ret, i))));
      return id;
    }
    const k = `${i},${h}`;
    let id = porAltura.get(k);
    if (id === undefined) {
      const id0 = idDe.get(i);
      const p = id0 === undefined ? plano.lugar(ret, i) : t.pos.get(id0)!;
      const v = corre.get(h)!;
      porAltura.set(k, (id = t.vertice([p[0] + v[0], p[1] + v[1], p[2] + v[2]])));
    }
    return id;
  };
  for (const c of r.caras) t.quitar(c);
  for (let i = 0; i < nBorde; i++) {
    const [a, b] = r.borde[i]!;
    const v = cadenas[i]!.v;
    if (v.length > 2) t.partirLado(b, a, v.slice(1, -1).reverse().map((p) => enAltura(p, 0)));
  }
  caras(t, ret, C, torcidaMm, (c) => {
    const h = A[c]!;
    return h === null || h === PASA ? null : (i) => enAltura(i, h);
  });
  // Las alturas que se juntan en cada punto: por ahí pasan las esquinas de las paredes.
  const columna = new Map<number, Set<number>>();
  recorrerLados(C, A, (_x, a, b, h, otra) => {
    for (const p of [a, b]) {
      let s = columna.get(p);
      if (!s) columna.set(p, (s = new Set()));
      s.add(h).add(otra ?? 0);
    }
  });
  const pared = (a: number, b: number, alto: number, bajo: number) => {
    const entre = (p: number) =>
      [...columna.get(p)!]
        .filter((h) => h > bajo && h < alto)
        .sort((x, y) => y - x)
        .map((h) => enAltura(p, h));
    const pie = bajo === PASA ? abajoDe.get(a * LADO + b)! : [enAltura(a, bajo), enAltura(b, bajo)];
    // Vista desde el lado bajo: `a` a la izquierda. Los dos costados, de arriba abajo; el izquierdo sigue por el pie.
    const izq = [enAltura(a, alto), ...entre(a), ...pie.slice(0, -1)];
    const der = [enAltura(b, alto), ...entre(b), pie[pie.length - 1]!];
    const v = [...izq, ...der.reverse()].filter((x, i, l) => x !== l[(i + 1) % l.length]);
    if (v.length < 3) return;
    if (esPlana(v.map((i) => t.pos.get(i)!), torcidaMm)) return void t.poner(v);
    der.reverse();
    const tri = (x: number, y: number, z: number) => {
      if (x !== y && y !== z && z !== x) t.poner([x, y, z]);
    };
    for (let i = 0; i + 1 < izq.length; i++) tri(der[0]!, izq[i]!, izq[i + 1]!);
    for (let i = 0; i + 1 < der.length; i++) tri(izq[izq.length - 1]!, der[i + 1]!, der[i]!);
  };
  recorrerLados(C, A, (_x, a, b, h, otra) => {
    const o = otra ?? 0;
    // Entre dos celdas de la cara, una sola vez: desde la más alta. En el borde, lo de afuera está al nivel de la cara.
    if (h > o) pared(a, b, h, o);
    else if (otra === null && h < o) pared(b, a, o, h);
  });
  return { ok: true, fuera: [] };
}

/** Pone las caras de cada celda que tiene vértices: una sola si su borde es una vuelta simple y quedó plana; si no, sus triángulos. */
function caras(t: Trabajo, ret: Reticula, c: Celdas, torcidaMm: number, de: (celda: number) => ((i: number) => IdVertice) | null): void {
  const tris: number[][] = c.vueltas.map(() => []);
  c.deTri.forEach((k, x) => tris[k]!.push(x));
  tris.forEach((xs, k) => {
    const vertice = de(k);
    if (!vertice || xs.length === 0) return;
    const lados: [number, number][] = [];
    for (const x of xs)
      for (let i = 0; i < 3; i++) {
        const [a, b] = [c.t.v[3 * x + i]!, c.t.v[3 * x + ((i + 1) % 3)]!];
        if (c.lados.has(c.clave(a, b))) lados.push([a, b]);
      }
    const vueltas = encadenar(lados, ret.xs, ret.ys);
    if (vueltas.length === 1) {
      const v = vueltas[0]!.map(vertice);
      if (new Set(v).size === v.length && esPlana(v.map((i) => t.pos.get(i)!), torcidaMm)) return void t.poner(v);
    }
    const plano = t.nuevoPlano();
    for (const x of xs) t.poner([0, 1, 2].map((i) => vertice(c.t.v[3 * x + i]!)), undefined, plano);
  });
}
