// Nodo `esculpido-piezas`: resta de sólidos (CSG simple, D-29) con un árbol BSP. Puro: se prueba en Node, sin WebGL.
// Un sólido es una lista de polígonos convexos con el frente hacia afuera (antihorario visto desde afuera). Restar un hueco
// recorta cada polígono del sólido con el árbol del hueco y viceversa (algoritmo clásico de csg.js, reescrito con vectores planos).
import type { Vec3 } from '../../contratos/comunes';
import { MOTIVO_PARTE_EN_DOS, type CodigoNoAplica, type TipoBooleana } from '../../contratos/malla';

export interface Poligono {
  vertices: Vec3[];
  /** Normal unitaria hacia afuera. */
  n: Vec3;
  /** Distancia del plano al origen: n · p = w. */
  w: number;
}

const EPS = 1e-5;
const COPLANAR = 0;
const FRENTE = 1;
const ATRAS = 2;
const CRUZA = 3;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mezcla = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Un polígono a partir de sus vértices; null si es degenerado (área casi nula). */
export function poligono(vertices: Vec3[]): Poligono | null {
  if (vertices.length < 3) return null;
  // Normal de Newell: sirve aunque los tres primeros vértices estén casi alineados.
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return null;
  const n: Vec3 = [nx / l, ny / l, nz / l];
  return { vertices, n, w: dot(n, vertices[0]!) };
}

function invertir(p: Poligono): Poligono {
  return { vertices: [...p.vertices].reverse(), n: [-p.n[0], -p.n[1], -p.n[2]], w: -p.w };
}

interface Plano {
  n: Vec3;
  w: number;
}

function partir(plano: Plano, p: Poligono, coplanarFrente: Poligono[], coplanarAtras: Poligono[], frente: Poligono[], atras: Poligono[]): void {
  let tipo = 0;
  const tipos: number[] = [];
  for (const v of p.vertices) {
    const t = dot(plano.n, v) - plano.w;
    const k = t < -EPS ? ATRAS : t > EPS ? FRENTE : COPLANAR;
    tipo |= k;
    tipos.push(k);
  }
  switch (tipo) {
    case COPLANAR:
      (dot(plano.n, p.n) > 0 ? coplanarFrente : coplanarAtras).push(p);
      break;
    case FRENTE:
      frente.push(p);
      break;
    case ATRAS:
      atras.push(p);
      break;
    default: {
      const f: Vec3[] = [];
      const b: Vec3[] = [];
      for (let i = 0; i < p.vertices.length; i++) {
        const j = (i + 1) % p.vertices.length;
        const ti = tipos[i]!;
        const tj = tipos[j]!;
        const vi = p.vertices[i]!;
        const vj = p.vertices[j]!;
        if (ti !== ATRAS) f.push(vi);
        if (ti !== FRENTE) b.push(vi);
        if ((ti | tj) === CRUZA) {
          const t = (plano.w - dot(plano.n, vi)) / dot(plano.n, resta(vj, vi));
          const v = mezcla(vi, vj, t);
          f.push(v);
          b.push(v);
        }
      }
      const pf = f.length >= 3 ? poligono(f) : null;
      const pb = b.length >= 3 ? poligono(b) : null;
      if (pf) frente.push(pf);
      if (pb) atras.push(pb);
    }
  }
}

class Nodo {
  plano: Plano | null = null;
  frente: Nodo | null = null;
  atras: Nodo | null = null;
  poligonos: Poligono[] = [];

  constructor(poligonos?: Poligono[]) {
    if (poligonos) this.construir(poligonos);
  }

  invertir(): void {
    this.poligonos = this.poligonos.map(invertir);
    if (this.plano) this.plano = { n: [-this.plano.n[0], -this.plano.n[1], -this.plano.n[2]], w: -this.plano.w };
    this.frente?.invertir();
    this.atras?.invertir();
    [this.frente, this.atras] = [this.atras, this.frente];
  }

  recortar(poligonos: Poligono[]): Poligono[] {
    if (!this.plano) return poligonos.slice();
    let frente: Poligono[] = [];
    let atras: Poligono[] = [];
    for (const p of poligonos) partir(this.plano, p, frente, atras, frente, atras);
    if (this.frente) frente = this.frente.recortar(frente);
    atras = this.atras ? this.atras.recortar(atras) : [];
    return frente.concat(atras);
  }

  recortarCon(otro: Nodo): void {
    this.poligonos = otro.recortar(this.poligonos);
    this.frente?.recortarCon(otro);
    this.atras?.recortarCon(otro);
  }

  todos(): Poligono[] {
    return this.poligonos.concat(this.frente?.todos() ?? [], this.atras?.todos() ?? []);
  }

  construir(poligonos: Poligono[]): void {
    if (poligonos.length === 0) return;
    const frente: Poligono[] = [];
    const atras: Poligono[] = [];
    let resto = poligonos;
    if (!this.plano) {
      // El primero da el plano y se queda en él sin medirlo: una astilla larga puede salirse de su propio plano más que `EPS`, y entonces bajaba entera a un
      // nodo nuevo que volvía a tomarla de plano, sin fin (BL-T16-RASGOS: el desborde de pila de `RD-70`).
      this.plano = { n: [...poligonos[0]!.n], w: poligonos[0]!.w };
      this.poligonos.push(poligonos[0]!);
      resto = poligonos.slice(1);
    }
    for (const p of resto) partir(this.plano, p, this.poligonos, this.poligonos, frente, atras);
    if (frente.length) (this.frente ??= new Nodo()).construir(frente);
    if (atras.length) (this.atras ??= new Nodo()).construir(atras);
  }
}

/** A − B: lo que queda del sólido `a` fuera del sólido `b`. Los dos deben ser cerrados y con el frente hacia afuera. */
export function restar(a: Poligono[], b: Poligono[]): Poligono[] {
  const na = new Nodo(a);
  const nb = new Nodo(b);
  na.invertir();
  na.recortarCon(nb);
  nb.recortarCon(na);
  nb.invertir();
  nb.recortarCon(na);
  nb.invertir();
  na.construir(nb.todos());
  na.invertir();
  return na.todos().filter((p) => areaPoligono(p) > 1e-10);
}

export function areaPoligono(p: Poligono): number {
  let a = 0;
  const v0 = p.vertices[0]!;
  for (let i = 1; i < p.vertices.length - 1; i++) {
    const c = cruz(resta(p.vertices[i]!, v0), resta(p.vertices[i + 1]!, v0));
    a += Math.hypot(c[0], c[1], c[2]) / 2;
  }
  return a;
}

/** Volumen de un sólido cerrado con el frente hacia afuera (teorema de la divergencia): Σ a · (b × c) / 6 sobre cada triángulo del abanico. */
export function volumenPoligonos(ps: Poligono[]): number {
  let v = 0;
  for (const p of ps) {
    const a = p.vertices[0]!;
    for (let i = 1; i < p.vertices.length - 1; i++) v += dot(a, cruz(p.vertices[i]!, p.vertices[i + 1]!)) / 6;
  }
  return v;
}

/** Triángulos (abanico) de una lista de polígonos convexos. */
export function triangulos(ps: Poligono[]): [Vec3, Vec3, Vec3][] {
  const r: [Vec3, Vec3, Vec3][] = [];
  for (const p of ps) for (let i = 1; i < p.vertices.length - 1; i++) r.push([p.vertices[0]!, p.vertices[i]!, p.vertices[i + 1]!]);
  return r;
}

/** Un prisma convexo cerrado: la tapa de abajo, la de arriba y los lados. `base` va antihorario visto desde +normal. */
function prisma(base: Vec3[], desplazamiento: Vec3): Poligono[] {
  const arriba = base.map((v): Vec3 => [v[0] + desplazamiento[0], v[1] + desplazamiento[1], v[2] + desplazamiento[2]]);
  const r: (Poligono | null)[] = [poligono([...base].reverse()), poligono(arriba)];
  for (let i = 0; i < base.length; i++) {
    const j = (i + 1) % base.length;
    r.push(poligono([base[i]!, base[j]!, arriba[j]!, arriba[i]!]));
  }
  return r.filter((p): p is Poligono => p !== null);
}

/** Caja alineada con los ejes, centrada en `c`, de medidas `m`. */
export function solidoCaja(c: Vec3, m: Vec3): Poligono[] {
  const [hx, hy, hz] = [m[0] / 2, m[1] / 2, m[2] / 2];
  const base: Vec3[] = [
    [c[0] - hx, c[1] - hy, c[2] - hz],
    [c[0] + hx, c[1] - hy, c[2] - hz],
    [c[0] + hx, c[1] - hy, c[2] + hz],
    [c[0] - hx, c[1] - hy, c[2] + hz],
  ];
  // Visto desde arriba (+Y), la base va en sentido horario con este orden: se invierte para que sea antihoraria.
  return prisma([...base].reverse(), [0, m[1], 0]);
}

/** Lados del prisma que aproxima a un cilindro. */
export const LADOS_CILINDRO = 24;

/** Radio del polígono de `LADOS_CILINDRO` lados con la misma área que un círculo de radio `r`: así el volumen del hueco es π·r²·largo exacto. */
export function radioEquivalente(r: number, lados = LADOS_CILINDRO): number {
  const a = (2 * Math.PI) / lados;
  return r * Math.sqrt(a / Math.sin(a));
}

/** Cilindro (prisma de `LADOS_CILINDRO` lados de igual área) a lo largo de un eje, centrado en `c`. */
export function solidoCilindro(c: Vec3, radio: number, largo: number, eje: 'x' | 'y' | 'z'): Poligono[] {
  const R = radioEquivalente(radio);
  const base: Vec3[] = [];
  for (let i = 0; i < LADOS_CILINDRO; i++) {
    const a = (2 * Math.PI * i) / LADOS_CILINDRO;
    const u = R * Math.cos(a);
    const v = R * Math.sin(a);
    // (u, v, w) → ejes de modo que el sentido sea antihorario visto desde +eje.
    base.push(eje === 'y' ? [c[0] + u, c[1] - largo / 2, c[2] - v] : eje === 'x' ? [c[0] - largo / 2, c[1] + u, c[2] + v] : [c[0] + u, c[1] + v, c[2] - largo / 2]);
  }
  return prisma(base, eje === 'x' ? [largo, 0, 0] : eje === 'y' ? [0, largo, 0] : [0, 0, largo]);
}

/** BL-MOD: el semiespacio del lado de `n` (unitario) del plano que pasa por `p`, como un bloque grande de lado 2·`L` (más que cualquier pieza). */
export function solidoSemiespacio(p: Vec3, n: Vec3, L = 8): Poligono[] {
  const ayuda: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u0 = cruz(ayuda, n);
  const lu = Math.hypot(...u0);
  const u: Vec3 = [u0[0] / lu, u0[1] / lu, u0[2] / lu];
  const v = cruz(n, u);
  const en = (a: number, b: number): Vec3 => [p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b, p[2] + u[2] * a + v[2] * b];
  // Antihoraria vista desde +n (u × v = n).
  return prisma([en(-L, -L), en(L, -L), en(L, L), en(-L, L)], [n[0] * L, n[1] * L, n[2] * L]);
}

// — F11 (D-95): unir e intersecar, y la revisión del resultado —
// Mismo árbol BSP que `restar` (algoritmo de csg.js). Las tres booleanas «con motivo» revisan el resultado antes de darlo:
// cerrado (cada arista, partida en sus T, tiene ida y vuelta), sin caras cruzadas, con volumen y en un solo cuerpo.

/**
 * Un árbol BSP de un sólido (o de su complemento, si `invertido`) con su caja: las caras que no tocan la caja se clasifican sin
 * recorrer el árbol (fuera del sólido), así los planos infinitos del árbol no trocean caras lejanas (lo que en csg.js multiplica
 * los polígonos y deja astillas). Mismo resultado que recortar todo, con menos trozos.
 */
class ArbolConCaja {
  private readonly nodo: Nodo;
  private invertido = false;
  private readonly lo: Vec3;
  private readonly hi: Vec3;
  constructor(ps: Poligono[]) {
    this.nodo = new Nodo(ps);
    [this.lo, this.hi] = cajaDe(ps.flatMap((p) => p.vertices));
  }
  invertir(): void {
    this.nodo.invertir();
    this.invertido = !this.invertido;
  }
  /** Lo de `ps` que queda fuera del sólido del árbol (con el criterio de coplanares de csg.js). */
  recortar(ps: Poligono[]): Poligono[] {
    const cerca: Poligono[] = [];
    const lejos: Poligono[] = [];
    for (const p of ps) {
      const [l, h] = cajaDe(p.vertices);
      const separado =
        l[0] > this.hi[0] + EPS ||
        l[1] > this.hi[1] + EPS ||
        l[2] > this.hi[2] + EPS ||
        h[0] < this.lo[0] - EPS ||
        h[1] < this.lo[1] - EPS ||
        h[2] < this.lo[2] - EPS;
      (separado ? lejos : cerca).push(p);
    }
    const r = cerca.length > 0 ? this.nodo.recortar(cerca) : [];
    // Lejos de la caja = fuera del sólido: se queda si el árbol es el sólido, se va si es su complemento.
    return this.invertido ? r : r.concat(lejos);
  }
}

const invertirTodos = (ps: Poligono[]) => ps.map(invertir);
const sinAstillas = (ps: Poligono[]) => ps.filter((p) => areaPoligono(p) > 1e-10);

/** A ∪ B (sin revisar): el sólido que ocupan `a` o `b`. Los dos cerrados y con el frente hacia afuera. Pasos de csg.js `union`. */
export function unirSinRevisar(a: Poligono[], b: Poligono[]): Poligono[] {
  const ta = new ArbolConCaja(a);
  const tb = new ArbolConCaja(b);
  const pa = tb.recortar(a);
  let pb = ta.recortar(b);
  pb = invertirTodos(ta.recortar(invertirTodos(pb)));
  return sinAstillas(pa.concat(pb));
}

/** A ∩ B (sin revisar): el sólido que ocupan `a` y `b` a la vez. Pasos de csg.js `intersect`. */
export function intersecarSinRevisar(a: Poligono[], b: Poligono[]): Poligono[] {
  const ta = new ArbolConCaja(a);
  const tb = new ArbolConCaja(b);
  let pa = invertirTodos(a);
  ta.invertir();
  let pb = ta.recortar(b);
  pb = invertirTodos(pb);
  tb.invertir();
  pa = tb.recortar(pa);
  pb = ta.recortar(pb);
  return sinAstillas(invertirTodos(pa.concat(pb)));
}

/** A − B (sin revisar) por el mismo camino que unir e intersecar (pasos de csg.js `subtract`). `restar` queda como estaba para la forma esculpida. */
export function restarSinRevisar(a: Poligono[], b: Poligono[]): Poligono[] {
  const ta = new ArbolConCaja(a);
  const tb = new ArbolConCaja(b);
  let pa = invertirTodos(a);
  ta.invertir();
  pa = tb.recortar(pa);
  let pb = ta.recortar(b);
  pb = invertirTodos(pb);
  pb = ta.recortar(pb);
  pb = invertirTodos(pb);
  return sinAstillas(invertirTodos(pa.concat(pb)));
}

/** Lo que dice la revisión de un sólido hecho de polígonos. Puro. */
export interface RevisionSolido {
  /** Cada arista (partida donde otro vértice cae sobre ella) tiene su vuelta en otra cara: sin huecos ni caras dadas vuelta. */
  cerrado: boolean;
  /** Largo total de los tramos de arista sin vuelta (0 en un sólido perfecto). */
  largoAbierto: number;
  /** Cuántos cuerpos sueltos (grupos de caras unidos por aristas, con volumen positivo: la pared de un hueco interior no cuenta). */
  cuerpos: number;
  /** Alguna arista atraviesa el interior de una cara que no es suya. */
  cruzado: boolean;
  /** Volumen con signo (unidades del sólido al cubo); negativo si está dado vuelta. */
  volumen: number;
  triangulos: number;
}

/** Tolerancia de la revisión, relativa al tamaño del sólido (diagonal de su caja). */
const TOL_REVISION = 1e-7;
/** Rendija máxima (suma del largo de las aristas sin vuelta) que se toma como cerrado, relativa a la diagonal: 1e-4 = 0,1 mm por metro. */
export const RENDIJA_MAX_RELATIVA = 1e-4;
/** Área mínima de un trozo suelto para contarlo como cuerpo, relativa a la diagonal²: 1e-6 = 1 mm² por m². */
export const AREA_CUERPO_MIN_RELATIVA = 1e-6;

/** Une vértices casi iguales (a menos de `tol`) con una grilla; devuelve el id de cada uno. */
class Soldadora {
  readonly puntos: Vec3[] = [];
  private readonly celdas = new Map<string, number[]>();
  constructor(private readonly tol: number) {}
  private clave(i: number, j: number, k: number): string {
    return `${i},${j},${k}`;
  }
  id(p: Vec3): number {
    const c = this.tol * 4;
    const ci = Math.floor(p[0] / c);
    const cj = Math.floor(p[1] / c);
    const ck = Math.floor(p[2] / c);
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (let dk = -1; dk <= 1; dk++) {
          const l = this.celdas.get(this.clave(ci + di, cj + dj, ck + dk));
          if (!l) continue;
          for (const id of l) {
            const q = this.puntos[id]!;
            if (Math.abs(q[0] - p[0]) <= this.tol && Math.abs(q[1] - p[1]) <= this.tol && Math.abs(q[2] - p[2]) <= this.tol) return id;
          }
        }
    const id = this.puntos.length;
    this.puntos.push(p);
    const k = this.clave(ci, cj, ck);
    const l = this.celdas.get(k);
    if (l) l.push(id);
    else this.celdas.set(k, [id]);
    return id;
  }
}

/** Grilla uniforme de cajas (AABB) para buscar vecinos sin mirar todos contra todos. */
class GrillaCajas {
  private readonly celdas = new Map<string, number[]>();
  constructor(
    private readonly min: Vec3,
    private readonly lado: number,
  ) {}
  private rango(lo: Vec3, hi: Vec3): [number, number, number, number, number, number] {
    const f = (x: number, k: number) => Math.floor((x - this.min[k]!) / this.lado);
    return [f(lo[0], 0), f(hi[0], 0), f(lo[1], 1), f(hi[1], 1), f(lo[2], 2), f(hi[2], 2)];
  }
  meter(id: number, lo: Vec3, hi: Vec3): void {
    const [i0, i1, j0, j1, k0, k1] = this.rango(lo, hi);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const c = `${i},${j},${k}`;
          const l = this.celdas.get(c);
          if (l) l.push(id);
          else this.celdas.set(c, [id]);
        }
  }
  /** Ids cuya caja comparte celda con [lo, hi], sin repetir. */
  buscar(lo: Vec3, hi: Vec3, visto: Set<number>): number[] {
    visto.clear();
    const r: number[] = [];
    const [i0, i1, j0, j1, k0, k1] = this.rango(lo, hi);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const l = this.celdas.get(`${i},${j},${k}`);
          if (!l) continue;
          for (const id of l)
            if (!visto.has(id)) {
              visto.add(id);
              r.push(id);
            }
        }
    return r;
  }
}

const cajaDe = (ps: readonly Vec3[]): [Vec3, Vec3] => {
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of ps)
    for (let k = 0; k < 3; k++) {
      if (p[k]! < lo[k]!) lo[k] = p[k]!;
      if (p[k]! > hi[k]!) hi[k] = p[k]!;
    }
  return [lo, hi];
};

/** Revisa un sólido de polígonos convexos: cerrado, cuerpos, cruces y volumen. Tolera las uniones en T que deja el BSP. Puro. */
export function revisarSolido(ps: readonly Poligono[], tolAbs = EPS): RevisionSolido {
  const volumen = volumenPoligonos(ps as Poligono[]);
  const tris = triangulos(ps as Poligono[]);
  if (ps.length === 0)
    return {
      cerrado: false,
      largoAbierto: 0,
      cuerpos: 0,
      cruzado: false,
      volumen: 0,
      triangulos: 0,
    };
  const [lo, hi] = cajaDe(ps.flatMap((p) => p.vertices));
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const tol = Math.max(diag * TOL_REVISION, tolAbs);

  // 1. Soldar vértices y juntar las aristas de cada polígono.
  const sold = new Soldadora(tol);
  const aristas: { a: number; b: number; cara: number }[] = [];
  ps.forEach((p, cara) => {
    const ids = p.vertices.map((v) => sold.id(v));
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i]!;
      const b = ids[(i + 1) % ids.length]!;
      if (a !== b) aristas.push({ a, b, cara });
    }
  });
  const pts = sold.puntos;
  const lado = Math.max(diag / Math.max(1, Math.cbrt(pts.length)), tol * 10);
  const gv = new GrillaCajas(lo, lado);
  pts.forEach((p, i) => gv.meter(i, p, p));

  // 2. Partir cada arista en los vértices que caen sobre ella (uniones en T) y contar ida y vuelta de cada tramo.
  const neto = new Map<string, number>();
  const carasDeTramo = new Map<string, number[]>();
  const visto = new Set<number>();
  for (const { a, b, cara } of aristas) {
    const pa = pts[a]!;
    const pb = pts[b]!;
    const d = resta(pb, pa);
    const l2 = dot(d, d);
    const [elo, ehi] = cajaDe([pa, pb]);
    const sobre: { t: number; id: number }[] = [];
    for (const id of gv.buscar(elo, ehi, visto)) {
      if (id === a || id === b) continue;
      const q = pts[id]!;
      const t = dot(resta(q, pa), d) / l2;
      if (t <= 0 || t >= 1) continue;
      const m = mezcla(pa, pb, t);
      if (Math.abs(m[0] - q[0]) <= tol && Math.abs(m[1] - q[1]) <= tol && Math.abs(m[2] - q[2]) <= tol) sobre.push({ t, id });
    }
    sobre.sort((x, y) => x.t - y.t);
    const cadena = [a, ...sobre.map((s) => s.id), b];
    for (let i = 0; i < cadena.length - 1; i++) {
      const u = cadena[i]!;
      const v = cadena[i + 1]!;
      const k = u < v ? `${u}-${v}` : `${v}-${u}`;
      neto.set(k, (neto.get(k) ?? 0) + (u < v ? 1 : -1));
      const l = carasDeTramo.get(k);
      if (l) l.push(cara);
      else carasDeTramo.set(k, [cara]);
    }
  }
  // Tramos sin su vuelta: se suma su largo. Las astillas numéricas del BSP dejan rendijas de centésimas de mm; por debajo de
  // `RENDIJA_MAX_RELATIVA` de la diagonal (en suma) se toma como cerrado (la malla redondea a mm y `validarMalla` vuelve a mirar).
  let largoAbierto = 0;
  for (const [k, n] of neto)
    if (n !== 0) {
      const [u, v] = k.split('-').map(Number) as [number, number];
      largoAbierto += Math.abs(n) * Math.hypot(...resta(pts[u]!, pts[v]!));
    }
  const cerrado = largoAbierto <= diag * RENDIJA_MAX_RELATIVA;

  // 3. Cuerpos: caras unidas por un tramo común.
  const padre = ps.map((_, i) => i);
  const raiz = (i: number): number => {
    while (padre[i] !== i) i = padre[i] = padre[padre[i]!]!;
    return i;
  };
  for (const l of carasDeTramo.values()) for (let i = 1; i < l.length; i++) padre[raiz(l[i]!)] = raiz(l[0]!);
  // Un trozo suelto cuenta como cuerpo si su área pasa de `AREA_CUERPO_MIN_RELATIVA`·diagonal² (las astillas sueltas no parten la pieza)
  // y su volumen es positivo: una cáscara de volumen negativo es la pared de un hueco interior, no otro cuerpo.
  const areaDe = new Map<number, number>();
  const volDe = new Map<number, number>();
  for (let i = 0; i < ps.length; i++) {
    const r = raiz(i);
    areaDe.set(r, (areaDe.get(r) ?? 0) + areaPoligono(ps[i]!));
    volDe.set(r, (volDe.get(r) ?? 0) + volumenPoligonos([ps[i]!]));
  }
  let cuerpos = 0;
  for (const [r, a] of areaDe) if (a > diag * diag * AREA_CUERPO_MIN_RELATIVA && volDe.get(r)! > 0) cuerpos++;

  // 4. Cruces: una arista de una cara que pasa por el interior de otra cara (convexa, no coplanar). Se mira contra el polígono entero,
  // no contra sus triángulos, para que un cruce justo sobre una diagonal interna no se escape.
  const lp = Math.max(diag / Math.max(1, Math.cbrt(ps.length)), tol * 10);
  const gp = new GrillaCajas(lo, lp);
  const cajas = ps.map((p) => cajaDe(p.vertices));
  cajas.forEach(([l, h], i) => gp.meter(i, l, h));
  let cruzado = false;
  buscar: for (let i = 0; i < ps.length; i++) {
    const [l, h] = cajas[i]!;
    for (const j of gp.buscar(l, h, visto)) {
      if (j <= i) continue;
      const [l2, h2] = cajas[j]!;
      if (l[0] > h2[0] + tol || l2[0] > h[0] + tol || l[1] > h2[1] + tol || l2[1] > h[1] + tol || l[2] > h2[2] + tol || l2[2] > h[2] + tol) continue;
      if (aristaAtraviesa(ps[i]!, ps[j]!, tol) || aristaAtraviesa(ps[j]!, ps[i]!, tol)) {
        cruzado = true;
        break buscar;
      }
    }
  }
  return {
    cerrado,
    largoAbierto,
    cuerpos,
    cruzado,
    volumen,
    triangulos: tris.length,
  };
}

/** ¿Alguna arista de `t` cruza el interior de la cara convexa `s` (con margen `tol`: tocar un borde o un vértice no cuenta)? */
function aristaAtraviesa(t: Poligono, s: Poligono, tol: number): boolean {
  const { n, w } = s;
  const m = t.vertices.length;
  for (let i = 0; i < m; i++) {
    const p = t.vertices[i]!;
    const q = t.vertices[(i + 1) % m]!;
    const dp = dot(n, p) - w;
    const dq = dot(n, q) - w;
    if (!((dp > tol && dq < -tol) || (dp < -tol && dq > tol))) continue;
    const x = mezcla(p, q, dp / (dp - dq));
    // Dentro estricto: a más de `tol` de cada lado de la cara, por dentro (antihoraria vista desde `n`).
    let dentro = true;
    const k = s.vertices.length;
    for (let e = 0; e < k; e++) {
      const a = s.vertices[e]!;
      const ab = resta(s.vertices[(e + 1) % k]!, a);
      const le = Math.hypot(ab[0], ab[1], ab[2]);
      if (le < 1e-20) continue;
      if (dot(cruz(ab, resta(x, a)), n) / le <= tol) {
        dentro = false;
        break;
      }
    }
    if (dentro) return true;
  }
  return false;
}

/** Volumen por debajo del cual el resultado se toma como vacío, relativo al menor de los dos sólidos. */
const VOLUMEN_VACIO_RELATIVO = 1e-9;

/** Resultado de una booleana revisada: el sólido o el motivo (con el código de la vista previa de `malla.ts`). */
export type ResultadoBooleana =
  | { ok: true; poligonos: Poligono[]; volumen: number; triangulos: number }
  | { ok: false; motivo: string; codigo?: CodigoNoAplica };

/** Motivos de las booleanas (el de partir en dos es el del contrato, `MOTIVO_PARTE_EN_DOS`, para la resta). */
export const MOTIVOS_BOOLEANA = {
  unirNoSeTocan: 'las dos piezas no se tocan: no hay nada que unir',
  intersecarNoSeTocan: 'las dos piezas no comparten volumen: la intersección queda vacía',
  intersecarEnDos: 'la intersección deja dos trozos sueltos',
  restaVacia: 'la resta se come toda la pieza',
  abierta: 'el resultado queda abierto',
  cruzada: 'el resultado se cruza consigo mismo',
  /** El árbol de cortes no cabe en la pila (`RangeError`): sin esto, el error salía sin atrapar. */
  muyCargada: 'la forma tiene demasiados cortes para esta operación: simplifícala o dibuja más lejos de los otros cortes',
} as const;

function revisarResultado(tipo: TipoBooleana, ps: Poligono[], volumenMin: number): ResultadoBooleana {
  const r = revisarSolido(ps);
  if (ps.length === 0 || r.volumen <= volumenMin) {
    if (tipo === 'intersecar')
      return {
        ok: false,
        motivo: MOTIVOS_BOOLEANA.intersecarNoSeTocan,
        codigo: 'no-cabe',
      };
    if (tipo === 'restar') return { ok: false, motivo: MOTIVOS_BOOLEANA.restaVacia };
    return {
      ok: false,
      motivo: MOTIVOS_BOOLEANA.abierta,
      codigo: 'malla-abierta',
    };
  }
  if (!r.cerrado)
    return {
      ok: false,
      motivo: MOTIVOS_BOOLEANA.abierta,
      codigo: 'malla-abierta',
    };
  if (r.cruzado)
    return {
      ok: false,
      motivo: MOTIVOS_BOOLEANA.cruzada,
      codigo: 'caras-cruzadas',
    };
  if (r.cuerpos > 1) {
    if (tipo === 'unir')
      return {
        ok: false,
        motivo: MOTIVOS_BOOLEANA.unirNoSeTocan,
        codigo: 'se-cruza',
      };
    return {
      ok: false,
      motivo: tipo === 'restar' ? MOTIVO_PARTE_EN_DOS : MOTIVOS_BOOLEANA.intersecarEnDos,
      codigo: 'parte-en-dos',
    };
  }
  return {
    ok: true,
    poligonos: ps,
    volumen: r.volumen,
    triangulos: r.triangulos,
  };
}

/** La booleana `tipo` entre `a` y `b`, revisada: cerrado, sin cruces, con volumen y en un cuerpo; si no, el motivo. Puro. */
export function booleana(tipo: TipoBooleana, a: Poligono[], b: Poligono[]): ResultadoBooleana {
  const volumenMin = Math.min(Math.abs(volumenPoligonos(a)), Math.abs(volumenPoligonos(b))) * VOLUMEN_VACIO_RELATIVO;
  let ps: Poligono[];
  try {
    ps = tipo === 'unir' ? unirSinRevisar(a, b) : tipo === 'intersecar' ? intersecarSinRevisar(a, b) : restarSinRevisar(a, b);
  } catch (e) {
    if (e instanceof RangeError) return { ok: false, motivo: MOTIVOS_BOOLEANA.muyCargada, codigo: 'no-cabe' };
    throw e;
  }
  return revisarResultado(tipo, ps, volumenMin);
}

/** A ∪ B revisada. Si no se tocan quedan dos cuerpos: no se aplica (`se-cruza`). */
export const unir = (a: Poligono[], b: Poligono[]): ResultadoBooleana => booleana('unir', a, b);
/** A ∩ B revisada. Vacía o solo por una cara: `no-cabe`; en dos trozos: `parte-en-dos`. */
export const intersecar = (a: Poligono[], b: Poligono[]): ResultadoBooleana => booleana('intersecar', a, b);
/** A − B revisada (la `restar` de siempre no cambia). En dos trozos: `parte-en-dos` con `MOTIVO_PARTE_EN_DOS`. */
export const restarRevisado = (a: Poligono[], b: Poligono[]): ResultadoBooleana => booleana('restar', a, b);
