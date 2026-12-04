// Nodo `esculpido-piezas`: resta de sólidos (CSG simple, D-29) con un árbol BSP. Puro: se prueba en Node, sin WebGL.
// Un sólido es una lista de polígonos convexos con el frente hacia afuera (antihorario visto desde afuera). Restar un hueco
// recorta cada polígono del sólido con el árbol del hueco y viceversa (algoritmo clásico de csg.js, reescrito con vectores planos).
import type { Vec3 } from '../../contratos/comunes';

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
    if (!this.plano) this.plano = { n: [...poligonos[0]!.n], w: poligonos[0]!.w };
    const frente: Poligono[] = [];
    const atras: Poligono[] = [];
    for (const p of poligonos) partir(this.plano, p, this.poligonos, this.poligonos, frente, atras);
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
