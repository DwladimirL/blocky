// Nodo `render-escena` · F11 (BL-T11-SUBSEL, D-101, `Seleccion.md` v4, `Malla.md` MV1–MV5): los vértices, aristas y caras de la malla de una pieza.
// - Lo puro (pasar la malla al marco del vehículo, qué subelemento hay bajo el dedo o el ratón) se prueba en Node.
// - `CapaSubelementos` dibuja en la escena: las aristas de la malla en línea fina (así se ve la forma moldeada), sus vértices en puntos chicos y lo elegido
//   en `accent`: el vértice en círculo con contorno, la arista con trazo de 3,5 px, la cara con relleno al 38 % y borde. Los colores salen de los tokens.
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  Euler,
  MathUtils,
  Vector3,
  type Scene,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Vec3 } from '../contratos/comunes';
import type { IdCara, IdVertice, MallaPieza } from '../contratos/malla';
import { idArista, leerIdArista, MM_POR_M } from '../contratos/malla';
import type { ClaseSubelemento, IdSubelemento, SeleccionSubelemento } from '../contratos/seleccion';
import type { PiezaColocada } from '../contratos/vehiculo';

/** Ancho del trazo de una arista elegida, en px (`Seleccion.md` v4). */
export const ANCHO_ARISTA_ELEGIDA_PX = 3.5;
/** Opacidad del relleno de una cara elegida (`Seleccion.md` v4: 38 %). */
export const OPACIDAD_CARA_ELEGIDA = 0.38;
/** Diámetro en pantalla del círculo de un vértice elegido y de los demás vértices, en px (la lámina de BL-P9 usa r 4,4). */
export const DIAMETRO_VERTICE_ELEGIDO_PX = 12;
export const DIAMETRO_VERTICE_PX = 6;
/** Un vértice gana si el toque cae a menos de este radio; una arista, a menos de esta fracción del radio (el resto es de la cara). */
export const FRACCION_RADIO_ARISTA = 0.6;

/** La malla de una pieza en el marco del vehículo (m): sus vértices por id y sus caras. */
export interface MallaEnVehiculo {
  vertices: Map<IdVertice, Vec3>;
  caras: { id: IdCara; v: IdVertice[] }[];
}

/** Pasa la malla de una pieza al marco del vehículo (m): su X local reflejada si está `espejada`, girada y corrida a su posición. Pura. */
export function mallaEnVehiculo(p: Pick<PiezaColocada, 'malla' | 'posicion' | 'rotacion' | 'espejada'>): MallaEnVehiculo | null {
  if (!p.malla) return null;
  const q = new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(p.rotacion[0]), MathUtils.degToRad(p.rotacion[1]), MathUtils.degToRad(p.rotacion[2]), 'XYZ'));
  const pos = new Vector3(...p.posicion);
  const sx = p.espejada ? -1 : 1;
  const vertices = new Map<IdVertice, Vec3>();
  for (const v of p.malla.vertices) {
    const w = new Vector3((sx * v.p[0]) / MM_POR_M, v.p[1] / MM_POR_M, v.p[2] / MM_POR_M).applyQuaternion(q).add(pos);
    vertices.set(v.id, [w.x, w.y, w.z]);
  }
  return { vertices, caras: p.malla.caras.map((c) => ({ id: c.id, v: [...c.v] })) };
}

const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** La normal de una cara (Newell, sin normalizar) en el marco del vehículo. Una pieza espejada da vuelta el orden: se corrige con `sx`. */
function normalNewell(ps: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/** ¿Cae el punto dentro del polígono de la pantalla? (par-impar). */
function dentro(x: number, y: number, pol: { x: number; y: number }[]): boolean {
  let si = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) si = !si;
  }
  return si;
}

/** Distancia en px de un punto a un segmento de la pantalla. */
function distanciaASegmento(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

/** Lo que hay bajo el dedo o el ratón: un subelemento de una clase y su id. */
export interface SubelementoBajo {
  clase: ClaseSubelemento;
  id: IdSubelemento;
}

/**
 * Qué vértice, arista o cara de la malla hay bajo el punto (x, y) de la pantalla. Solo cuentan las caras que miran a la cámara (y los vértices y aristas de
 * esas caras), así no se elige lo de atrás a través de la pieza. Con `clase`, solo esa clase (el vértice o la arista más cercanos dentro de `radioPx`, o la
 * cara que contiene el punto); con null, la más cercana al toque: un vértice dentro del radio, si no una arista dentro de `FRACCION_RADIO_ARISTA` del radio,
 * si no la cara. `rayo`: el de la cámara por ese punto (`rayoPantalla`), para saber qué mira a la cámara y qué cara está delante. Pura.
 */
export function subelementoBajo(
  m: MallaEnVehiculo,
  aPantalla: (p: Vec3) => { x: number; y: number },
  rayo: { origen: Vec3; dir: Vec3 },
  x: number,
  y: number,
  clase: ClaseSubelemento | null,
  radioPx: number,
  espejada = false,
): SubelementoBajo | null {
  const pant = new Map<IdVertice, { x: number; y: number }>();
  for (const [id, p] of m.vertices) pant.set(id, aPantalla(p));
  const haciaCamara: Vec3 = [-rayo.dir[0], -rayo.dir[1], -rayo.dir[2]];
  const frente = m.caras.filter((c) => {
    const n = normalNewell(c.v.map((i) => m.vertices.get(i)!));
    return (espejada ? -1 : 1) * punto(n, haciaCamara) > 1e-12;
  });
  // La cara tocada más cercana por el rayo.
  let cara: { id: IdCara; t: number } | null = null;
  for (const c of frente) {
    const pol = c.v.map((i) => pant.get(i)!);
    if (!dentro(x, y, pol)) continue;
    const ps = c.v.map((i) => m.vertices.get(i)!);
    const n = normalNewell(ps);
    const den = punto(n, rayo.dir);
    const t = Math.abs(den) < 1e-12 ? Infinity : punto(n, resta(ps[0]!, rayo.origen)) / den;
    if (!cara || t < cara.t) cara = { id: c.id, t };
  }
  const buscarVertice = (radio: number): SubelementoBajo | null => {
    let mejor: { id: IdVertice; d: number } | null = null;
    const vistos = new Set<IdVertice>();
    for (const c of frente) for (const i of c.v) vistos.add(i);
    for (const i of vistos) {
      const s = pant.get(i)!;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= radio && (!mejor || d < mejor.d)) mejor = { id: i, d };
    }
    return mejor ? { clase: 'vertice', id: mejor.id } : null;
  };
  const buscarArista = (radio: number): SubelementoBajo | null => {
    let mejor: { id: string; d: number } | null = null;
    for (const c of frente)
      for (let k = 0; k < c.v.length; k++) {
        const a = c.v[k]!;
        const b = c.v[(k + 1) % c.v.length]!;
        const d = distanciaASegmento(x, y, pant.get(a)!, pant.get(b)!);
        if (d <= radio && (!mejor || d < mejor.d)) mejor = { id: idArista(a, b), d };
      }
    return mejor ? { clase: 'arista', id: mejor.id as IdSubelemento } : null;
  };
  const deCara = (): SubelementoBajo | null => (cara ? { clase: 'cara', id: cara.id } : null);
  if (clase === 'vertice') return buscarVertice(radioPx);
  if (clase === 'arista') return buscarArista(radioPx * FRACCION_RADIO_ARISTA);
  if (clase === 'cara') return deCara();
  return buscarVertice(radioPx) ?? buscarArista(radioPx * FRACCION_RADIO_ARISTA) ?? deCara();
}

/** Los segmentos de las aristas (pares de puntos, m) de toda la malla, sin repetir. Pura. */
export function segmentosDeMalla(m: MallaEnVehiculo): number[] {
  const vistas = new Set<string>();
  const out: number[] = [];
  for (const c of m.caras)
    for (let k = 0; k < c.v.length; k++) {
      const a = c.v[k]!;
      const b = c.v[(k + 1) % c.v.length]!;
      const id = idArista(a, b);
      if (vistas.has(id)) continue;
      vistas.add(id);
      out.push(...m.vertices.get(a)!, ...m.vertices.get(b)!);
    }
  return out;
}

/** Lo que se dibuja de lo elegido: los puntos de los vértices, los segmentos de las aristas (y de los bordes de las caras) y los triángulos de las caras. Pura. */
export function dibujoDeElegidos(m: MallaEnVehiculo, s: Pick<SeleccionSubelemento, 'clase' | 'ids'> | null): { vertices: number[]; aristas: number[]; caras: number[] } {
  const r = { vertices: [] as number[], aristas: [] as number[], caras: [] as number[] };
  if (!s) return r;
  for (const id of s.ids) {
    if (s.clase === 'vertice') {
      const p = m.vertices.get(id as IdVertice);
      if (p) r.vertices.push(...p);
    } else if (s.clase === 'arista') {
      const ab = leerIdArista(String(id));
      const a = ab && m.vertices.get(ab[0]);
      const b = ab && m.vertices.get(ab[1]);
      if (a && b) r.aristas.push(...a, ...b);
    } else {
      const c = m.caras.find((x) => x.id === id);
      if (!c) continue;
      const ps = c.v.map((i) => m.vertices.get(i)!);
      for (let k = 1; k + 1 < ps.length; k++) r.caras.push(...ps[0]!, ...ps[k]!, ...ps[k + 1]!);
      for (let k = 0; k < ps.length; k++) r.aristas.push(...ps[k]!, ...ps[(k + 1) % ps.length]!);
    }
  }
  return r;
}

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/** Un círculo relleno con contorno, para los vértices (puntos de tamaño fijo en pantalla). */
function texturaCirculo(relleno: string, contorno: string): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fillStyle = relleno;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = contorno;
  g.stroke();
  return new CanvasTexture(c);
}

/**
 * La capa de subelementos en la escena del taller. `mostrar(pieza, sub)` con la pieza (con su malla, como está ahora o como quedaría en el arrastre) y lo
 * elegido; `mostrar(null)` la esconde. Se dibuja encima de la pieza (sin prueba de profundidad), con el orden de dibujo del gizmo.
 */
export class CapaSubelementos {
  readonly grupo = new Group();
  private firma = '';
  private readonly colores: { accent: Color; borde: Color; ink: Color };
  private readonly texElegido: CanvasTexture | null;
  private readonly texVertice: CanvasTexture | null;

  constructor(escena: Scene) {
    this.grupo.name = 'subelementos';
    this.grupo.renderOrder = 40;
    this.grupo.visible = false;
    const accent = token('--accent', '#f2b705');
    const borde = token('--accent-edge', '#8f6800');
    const ink = token('--ink', '#1a2026');
    this.colores = { accent: new Color(accent), borde: new Color(borde), ink: new Color(ink) };
    this.texElegido = texturaCirculo(accent, ink);
    this.texVertice = texturaCirculo(borde, borde);
    escena.add(this.grupo);
  }

  /** ¿Se ve la capa? (para las pruebas). */
  get visible(): boolean {
    return this.grupo.visible;
  }

  /** Cuántos vértices, aristas y caras elegidos dibuja (para las pruebas). */
  cuenta = { vertices: 0, aristas: 0, caras: 0 };

  private ultima: { p: unknown; s: unknown } = { p: undefined, s: undefined };

  mostrar(p: Pick<PiezaColocada, 'malla' | 'posicion' | 'rotacion' | 'espejada'> | null, s: SeleccionSubelemento | null): void {
    // Cada cuadro: con los mismos objetos no hay nada que mirar (el grafo no se cambia en sitio).
    if (this.ultima.p === p && this.ultima.s === s) return;
    this.ultima = { p, s };
    const firma = p ? JSON.stringify([p.malla?.vertices, p.malla?.caras, p.posicion, p.rotacion, p.espejada ?? false, s]) : '';
    if (firma === this.firma) return;
    this.firma = firma;
    this.limpiar();
    const m = p ? mallaEnVehiculo(p) : null;
    this.grupo.visible = !!m;
    this.cuenta = { vertices: 0, aristas: 0, caras: 0 };
    if (!m) return;
    // Toda la malla: aristas finas y vértices chicos (la forma moldeada se ve aunque la pieza se dibuje con su forma de catálogo).
    const geoA = new BufferGeometry();
    geoA.setAttribute('position', new Float32BufferAttribute(segmentosDeMalla(m), 3));
    const aristas = new LineSegments(geoA, new LineBasicMaterial({ color: this.colores.ink, transparent: true, opacity: 0.7, depthTest: false }));
    aristas.renderOrder = 40;
    this.grupo.add(aristas);
    const todos: number[] = [];
    for (const v of m.vertices.values()) todos.push(...v);
    this.grupo.add(this.puntos(todos, DIAMETRO_VERTICE_PX, this.texVertice, this.colores.borde, 41));
    const d = dibujoDeElegidos(m, s);
    this.cuenta = { vertices: d.vertices.length / 3, aristas: d.aristas.length / 6, caras: s?.clase === 'cara' ? s.ids.length : 0 };
    if (d.caras.length) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(d.caras, 3));
      const cara = new Mesh(geo, new MeshBasicMaterial({ color: this.colores.accent, transparent: true, opacity: OPACIDAD_CARA_ELEGIDA, side: DoubleSide, depthTest: false, depthWrite: false }));
      cara.renderOrder = 42;
      this.grupo.add(cara);
    }
    if (d.aristas.length) {
      const geo = new LineSegmentsGeometry();
      geo.setPositions(d.aristas);
      const mat = new LineMaterial({ color: this.colores.accent.getHex(), linewidth: ANCHO_ARISTA_ELEGIDA_PX, worldUnits: false, depthTest: false, transparent: true });
      const l = new LineSegments2(geo, mat);
      l.renderOrder = 43;
      this.grupo.add(l);
    }
    if (d.vertices.length) this.grupo.add(this.puntos(d.vertices, DIAMETRO_VERTICE_ELEGIDO_PX, this.texElegido, this.colores.accent, 44));
  }

  private puntos(pos: number[], tamanoPx: number, tex: CanvasTexture | null, color: Color, orden: number): Points {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    const mat = new PointsMaterial({ size: tamanoPx * (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1), sizeAttenuation: false, depthTest: false, transparent: true, ...(tex ? { map: tex, alphaTest: 0.2 } : { color }) });
    const pts = new Points(geo, mat);
    pts.renderOrder = orden;
    return pts;
  }

  private limpiar(): void {
    for (const o of [...this.grupo.children]) {
      this.grupo.remove(o);
      const x = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
      x.geometry?.dispose();
      x.material?.dispose();
    }
  }

  quitar(): void {
    this.limpiar();
    this.grupo.removeFromParent();
    this.texElegido?.dispose();
    this.texVertice?.dispose();
  }
}

export type { MallaPieza };
