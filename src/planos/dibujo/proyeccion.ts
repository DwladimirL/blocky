// Nodo `guardado-planos` · plano de ingeniería (BL-MJ-15): proyección ortográfica de las piezas en cuatro vistas (frente, lado, arriba y tres cuartos).
// De cada pieza salen las aristas que se dibujan: las de silueta (una cara mira a quien ve y la otra no), las de borde (una sola cara) y las de pliegue
// (más de 30° entre caras). Cada arista se parte en tramos y cada tramo es visible u oculto según si alguna cara de cualquier pieza le queda delante
// (prueba de profundidad sobre una rejilla 2D de caras: hidden-line removal por muestreo). Medidas en mm sobre el papel de la vista (u a la derecha, v arriba).
// Puro: se prueba en Node.
import { Vector3 } from 'three';
import { direccionMiniatura } from '../../render/captura';
import type { FormaDibujo } from './geometria';

export type IdVistaDibujo = 'frente' | 'lado' | 'arriba' | 'tresCuartos';

/** Una vista ortográfica: `hacia` apunta del vehículo a quien mira; `derecha` y `arriba` son los ejes del papel (derecha × arriba = hacia). */
export interface VistaDibujo {
  id: IdVistaDibujo;
  nombre: string;
  hacia: Vector3;
  derecha: Vector3;
  arriba: Vector3;
}

function tresCuartos(): VistaDibujo {
  const hacia = direccionMiniatura().normalize();
  const arriba = new Vector3(0, 1, 0).addScaledVector(hacia, -hacia.y).normalize();
  const derecha = new Vector3().crossVectors(arriba, hacia).normalize();
  return { id: 'tresCuartos', nombre: 'Tres cuartos', hacia, derecha, arriba };
}

/**
 * Las cuatro vistas, en el tercer diedro: el frente del vehículo (+Z) mirado de frente; a su derecha en la hoja, el lado izquierdo del vehículo (+X, que
 * en el frente queda a la derecha); encima, la vista de arriba con el frente del vehículo abajo (pegado a la vista de frente). Tres cuartos: la de la foto.
 */
export const VISTAS_DIBUJO: Readonly<Record<IdVistaDibujo, VistaDibujo>> = {
  frente: { id: 'frente', nombre: 'Frente', hacia: new Vector3(0, 0, 1), derecha: new Vector3(1, 0, 0), arriba: new Vector3(0, 1, 0) },
  lado: { id: 'lado', nombre: 'Lado izquierdo', hacia: new Vector3(1, 0, 0), derecha: new Vector3(0, 0, -1), arriba: new Vector3(0, 1, 0) },
  arriba: { id: 'arriba', nombre: 'Arriba', hacia: new Vector3(0, 1, 0), derecha: new Vector3(1, 0, 0), arriba: new Vector3(0, 0, -1) },
  tresCuartos: tresCuartos(),
};

/** Ángulo entre caras desde el que una arista es de pliegue y se dibuja aunque no sea silueta, en grados. */
export const PLIEGUE_GRADOS = 30;
/** Largo máximo de cada tramo con que se prueba si una arista está oculta, en mm del vehículo. */
export const TRAMO_MM = 20;
/** Tramos como mucho por arista. */
export const TRAMOS_MAX = 24;
/** Lo que una cara tiene que estar delante de un punto para taparlo, en mm. */
const DELANTE_MM = 0.5;

/** Un trazo de la vista en mm (u, v), visible u oculto. */
export interface Trazo {
  a: [number, number];
  b: [number, number];
  oculta: boolean;
}

export interface VistaProyectada {
  vista: VistaDibujo;
  trazos: Trazo[];
  /** La caja de lo proyectado, mm. */
  min: [number, number];
  max: [number, number];
}

/** Una arista de pieza con las normales de sus caras (una si es borde). */
interface Arista {
  a: Vector3;
  b: Vector3;
  n1: Vector3;
  n2: Vector3 | null;
  pliegue: boolean;
}

const COS_PLIEGUE = Math.cos((PLIEGUE_GRADOS * Math.PI) / 180);

/** Las aristas de una pieza (en mm), con sus caras: se calculan una vez y sirven para las cuatro vistas. */
function aristasDe(f: FormaDibujo): Arista[] {
  const v = f.vertices;
  const p = (i: number) => new Vector3(v[i * 3]! * 1000, v[i * 3 + 1]! * 1000, v[i * 3 + 2]! * 1000);
  const pts: Vector3[] = [];
  for (let i = 0; i < v.length / 3; i++) pts.push(p(i));
  const mapa = new Map<number, { i: number; j: number; n: Vector3[] }>();
  const nv = pts.length;
  const t = f.triangulos;
  for (let k = 0; k + 2 < t.length; k += 3) {
    const [a, b, c] = [t[k]!, t[k + 1]!, t[k + 2]!];
    const n = new Vector3().subVectors(pts[b]!, pts[a]!).cross(new Vector3().subVectors(pts[c]!, pts[a]!));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    for (const [i, j] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const [lo, hi] = i < j ? [i, j] : [j, i];
      const clave = lo * nv + hi;
      const e = mapa.get(clave);
      if (e) e.n.push(n);
      else mapa.set(clave, { i: lo, j: hi, n: [n] });
    }
  }
  const out: Arista[] = [];
  for (const e of mapa.values()) {
    const n1 = e.n[0]!;
    // Más de dos caras en una arista (malla que no es variedad): se toma la primera pareja.
    const n2 = e.n.length > 1 ? e.n[1]! : null;
    const pliegue = n2 ? n1.dot(n2) < COS_PLIEGUE : true;
    out.push({ a: pts[e.i]!, b: pts[e.j]!, n1, n2, pliegue });
  }
  return out;
}

/** Una cara proyectada que puede tapar: sus tres puntos en el papel y su profundidad (hacia quien mira). */
interface CaraTapa {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  z0: number;
  z1: number;
  z2: number;
}

/** Rejilla 2D de caras (mm): cada celda guarda las caras cuya caja la toca. */
class Rejilla {
  readonly celdas: CaraTapa[][];
  constructor(
    readonly minX: number,
    readonly minY: number,
    readonly lado: number,
    readonly nx: number,
    readonly ny: number,
  ) {
    this.celdas = Array.from({ length: nx * ny }, () => []);
  }
  private cx(x: number) {
    return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.minX) / this.lado)));
  }
  private cy(y: number) {
    return Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.minY) / this.lado)));
  }
  poner(c: CaraTapa): void {
    const [ax, bx] = [this.cx(Math.min(c.x0, c.x1, c.x2)), this.cx(Math.max(c.x0, c.x1, c.x2))];
    const [ay, by] = [this.cy(Math.min(c.y0, c.y1, c.y2)), this.cy(Math.max(c.y0, c.y1, c.y2))];
    for (let j = ay; j <= by; j++) for (let i = ax; i <= bx; i++) this.celdas[j * this.nx + i]!.push(c);
  }
  /** true si alguna cara cubre el punto y le queda delante. */
  tapa(x: number, y: number, z: number): boolean {
    const lista = this.celdas[this.cy(y) * this.nx + this.cx(x)]!;
    for (const c of lista) {
      const d = (c.y1 - c.y2) * (c.x0 - c.x2) + (c.x2 - c.x1) * (c.y0 - c.y2);
      if (Math.abs(d) < 1e-9) continue;
      const l0 = ((c.y1 - c.y2) * (x - c.x2) + (c.x2 - c.x1) * (y - c.y2)) / d;
      const l1 = ((c.y2 - c.y0) * (x - c.x2) + (c.x0 - c.x2) * (y - c.y2)) / d;
      const l2 = 1 - l0 - l1;
      // Estrictamente dentro: un punto sobre el borde de su propia cara no se tapa a sí mismo.
      const eps = 1e-6;
      if (l0 <= eps || l1 <= eps || l2 <= eps) continue;
      if (l0 * c.z0 + l1 * c.z1 + l2 * c.z2 > z + DELANTE_MM) return true;
    }
    return false;
  }
}

/** Las aristas de todas las piezas, para reusarlas en las cuatro vistas. */
export interface AristasVehiculo {
  aristas: Arista[];
  formas: readonly FormaDibujo[];
}

export function aristasDelVehiculo(formas: readonly FormaDibujo[]): AristasVehiculo {
  return { aristas: formas.flatMap(aristasDe), formas };
}

/**
 * Proyecta el vehículo en una vista: los trazos visibles y, si `ocultas`, también los ocultos (discontinuos al dibujarlos). Pura.
 */
export function proyectarVista(datos: AristasVehiculo, vista: VistaDibujo, opciones: { ocultas?: boolean } = {}): VistaProyectada {
  const { hacia: d, derecha: r, arriba: u } = vista;
  // Caras que miran a quien ve: solo esas tapan (las de atrás de un sólido cerrado quedan detrás de las de adelante).
  const caras: CaraTapa[] = [];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  const q = new Vector3();
  for (const f of datos.formas) {
    const v = f.vertices;
    const t = f.triangulos;
    const px = (i: number) => q.set(v[i * 3]! * 1000, v[i * 3 + 1]! * 1000, v[i * 3 + 2]! * 1000);
    for (let k = 0; k + 2 < t.length; k += 3) {
      const A = px(t[k]!).clone();
      const B = px(t[k + 1]!).clone();
      const C = px(t[k + 2]!).clone();
      const n = new Vector3().subVectors(B, A).cross(new Vector3().subVectors(C, A));
      const ca: CaraTapa = { x0: A.dot(r), y0: A.dot(u), z0: A.dot(d), x1: B.dot(r), y1: B.dot(u), z1: B.dot(d), x2: C.dot(r), y2: C.dot(u), z2: C.dot(d) };
      minX = Math.min(minX, ca.x0, ca.x1, ca.x2);
      maxX = Math.max(maxX, ca.x0, ca.x1, ca.x2);
      minY = Math.min(minY, ca.y0, ca.y1, ca.y2);
      maxY = Math.max(maxY, ca.y0, ca.y1, ca.y2);
      if (n.dot(d) > 1e-9 * n.length()) caras.push(ca);
    }
  }
  if (!Number.isFinite(minX)) return { vista, trazos: [], min: [0, 0], max: [0, 0] };
  // Celdas de un lado tal que haya del orden de 4 caras por celda en promedio (y no más de 128 × 128 celdas).
  const ancho = Math.max(1, maxX - minX);
  const alto = Math.max(1, maxY - minY);
  const n = Math.min(128, Math.max(4, Math.ceil(Math.sqrt(caras.length / 2))));
  const lado = Math.max(ancho, alto) / n;
  const rej = new Rejilla(minX, minY, lado, Math.max(1, Math.ceil(ancho / lado)), Math.max(1, Math.ceil(alto / lado)));
  for (const c of caras) rej.poner(c);

  const trazos: Trazo[] = [];
  const P = new Vector3();
  for (const e of datos.aristas) {
    const f1 = e.n1.dot(d);
    const f2 = e.n2 ? e.n2.dot(d) : null;
    const silueta = f2 === null || (f1 > 1e-9) !== (f2 > 1e-9);
    if (!silueta && !e.pliegue) continue;
    const ax = e.a.dot(r);
    const ay = e.a.dot(u);
    const bx = e.b.dot(r);
    const by = e.b.dot(u);
    // Una arista que se ve de punta (a lo largo de la mirada) no deja trazo.
    if (Math.hypot(bx - ax, by - ay) < 1e-3) continue;
    const k = Math.min(TRAMOS_MAX, Math.max(1, Math.ceil(e.a.distanceTo(e.b) / TRAMO_MM)));
    let inicio = 0;
    let oculta: boolean | null = null;
    const cerrar = (hasta: number) => {
      if (oculta === null || (oculta && !opciones.ocultas)) return;
      const t0 = inicio / k;
      const t1 = hasta / k;
      trazos.push({ a: [ax + (bx - ax) * t0, ay + (by - ay) * t0], b: [ax + (bx - ax) * t1, ay + (by - ay) * t1], oculta });
    };
    for (let i = 0; i < k; i++) {
      P.lerpVectors(e.a, e.b, (i + 0.5) / k);
      const o = rej.tapa(P.dot(r), P.dot(u), P.dot(d));
      if (o !== oculta) {
        cerrar(i);
        inicio = i;
        oculta = o;
      }
    }
    cerrar(k);
  }
  return { vista, trazos: fusionarTrazos(trazos), min: [minX, minY], max: [maxX, maxY] };
}

/** Une los intervalos [a, b] que se tocan o se pisan. */
function unir(iv: [number, number][]): [number, number][] {
  iv.sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of iv) {
    const u = out[out.length - 1];
    if (u && a <= u[1] + 1e-6) u[1] = Math.max(u[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Quita de `iv` (unidos) lo que tapan los de `menos` (unidos). */
function restar(iv: [number, number][], menos: [number, number][]): [number, number][] {
  let actual = iv;
  for (const [ma, mb] of menos) {
    const sig: [number, number][] = [];
    for (const [a, b] of actual) {
      if (mb <= a || ma >= b) sig.push([a, b]);
      else {
        if (ma > a) sig.push([a, ma]);
        if (mb < b) sig.push([mb, b]);
      }
    }
    actual = sig;
  }
  return actual;
}

/**
 * Trazos sobre la misma recta (dos piezas que comparten un borde, la rueda de atrás detrás de la de adelante) se funden en uno; un tramo oculto que cae
 * sobre uno visible se quita (así el discontinuo no se ve como línea llena ni se encima al visible, como en el dibujo técnico). Pura.
 */
export function fusionarTrazos(trazos: readonly Trazo[]): Trazo[] {
  const grupos = new Map<string, { dx: number; dy: number; nx: number; ny: number; c: number; vis: [number, number][]; ocu: [number, number][] }>();
  for (const t of trazos) {
    let dx = t.b[0] - t.a[0];
    let dy = t.b[1] - t.a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    dx /= l;
    dy /= l;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) {
      dx = -dx;
      dy = -dy;
    }
    const [nx, ny] = [-dy, dx];
    const c = nx * t.a[0] + ny * t.a[1];
    // Misma recta: mismo rumbo (a 0,001 rad) y misma distancia al origen (a 0,05 mm del vehículo).
    const clave = `${Math.round(Math.atan2(dy, dx) * 1000)}|${Math.round(c * 20)}`;
    let g = grupos.get(clave);
    if (!g) grupos.set(clave, (g = { dx, dy, nx, ny, c, vis: [], ocu: [] }));
    const ta = dx * t.a[0] + dy * t.a[1];
    const tb = dx * t.b[0] + dy * t.b[1];
    (t.oculta ? g.ocu : g.vis).push(ta < tb ? [ta, tb] : [tb, ta]);
  }
  const out: Trazo[] = [];
  for (const g of grupos.values()) {
    const punto = (t: number): [number, number] => [g.dx * t + g.nx * g.c, g.dy * t + g.ny * g.c];
    const vis = unir(g.vis);
    for (const [a, b] of vis) out.push({ a: punto(a), b: punto(b), oculta: false });
    for (const [a, b] of restar(unir(g.ocu), vis)) if (b - a > 0.5) out.push({ a: punto(a), b: punto(b), oculta: true });
  }
  return out;
}
