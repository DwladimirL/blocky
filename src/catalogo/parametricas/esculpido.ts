// Contrato `esculpido-piezas` (D-29): para una pieza con forma esculpida da su malla, colliders convexos aproximados
// (o una envolvente con aviso), volumen en m³, masa en kg y los puntos de unión que siguen en su cara.
// La forma sale de una forma base con parámetros (la caja con su escala y su ahusado, D-21): sus ocho esquinas son puntos de
// control que se mueven, se pueden sumar puntos sobre una arista, y se le restan huecos de caja o cilindro (CSG simple).
// Puro: se prueba en Node, sin WebGL.
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import type { DefinicionPieza, PuntoUnion } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { Esculpido, Hueco, ParametrosForma, PuntoControl } from '../../contratos/vehiculo';
import { MAX_CORTES, MAX_HUECOS, MAX_PUNTOS_CONTROL } from '../../contratos/vehiculo';
import type { Poligono } from './csg';
import { poligono, restar, solidoCaja, solidoCilindro, solidoSemiespacio, triangulos, volumenPoligonos } from './csg';
import type { ColliderConvexo } from './forma';
import { medidasForma, parametrosEfectivos, verticesTronco } from './forma';
import type { P2 } from './triangular';
import { triangularCara } from './triangular';

/**
 * ¿La física arma ya los colliders convexos de las piezas esculpidas? Mientras sea `false`, el choque usa la caja que envuelve a la pieza
 * y el panel lo dice. Cuando `src/fisica/` use `convexosDePieza` (src/vehiculo/colliders-esculpidos.ts), se pasa a `true`.
 */
export const FISICA_USA_CONVEXOS_ESCULPIDOS = true;

/** Más colliders convexos que esto es mucho para un teléfono: se usa la envolvente (un solo convexo) y se avisa. */
export const TOPE_CONVEXOS = 12;

/** Paso de la grilla de los puntos de control, en m: un cuarto de la celda de 0,5 m. */
export const PASO_PUNTO_M = 0.125;
/** Paso del modo libre, en m. */
export const PASO_LIBRE_M = 0.01;

const EPS_VOLUMEN = 1e-7;

// ——— Topología: la caja base y los puntos sumados sobre sus aristas ———

/** Las seis caras de la caja base: el id de su punto de unión y el ciclo de esquinas (índices de `verticesTronco`), con el frente hacia afuera. */
const CICLOS_BASE: { id: string; ciclo: number[] }[] = [
  { id: 'x+', ciclo: [2, 3, 7, 6] },
  { id: 'x-', ciclo: [0, 1, 5, 4] },
  { id: 'y+', ciclo: [4, 5, 7, 6] },
  { id: 'y-', ciclo: [0, 1, 3, 2] },
  { id: 'z+', ciclo: [1, 3, 7, 5] },
  { id: 'z-', ciclo: [0, 2, 6, 4] },
];

const NORMAL_BASE: Record<string, Vec3> = { 'x+': [1, 0, 0], 'x-': [-1, 0, 0], 'y+': [0, 1, 0], 'y-': [0, -1, 0], 'z+': [0, 0, 1], 'z-': [0, 0, -1] };

const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const suma = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const por = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const largo = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const media = (ps: Vec3[]): Vec3 => por(ps.reduce(suma, [0, 0, 0] as Vec3), 1 / ps.length);
const redondear = (v: number, d = 1e4) => Math.round(v * d) / d;

/** Normal de Newell (frente hacia afuera si el ciclo va antihorario visto desde afuera). Sin normalizar. */
function newell(ps: Vec3[]): Vec3 {
  let n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) n = suma(n, cruz(ps[i]!, ps[(i + 1) % ps.length]!));
  return por(n, 0.5);
}

/** Ciclos de las caras base orientados hacia afuera (se comprueba sobre el cubo unidad una sola vez). */
const CARAS_BASE = (() => {
  const cubo = verticesTronco([1, 1, 1], 0);
  return CICLOS_BASE.map(({ id, ciclo }) => {
    const n = newell(ciclo.map((i) => cubo[i]!));
    const c = dot(n, NORMAL_BASE[id]!) >= 0 ? ciclo : [...ciclo].reverse();
    return { id, ciclo: c.map((i) => `v${i}`) };
  });
})();

export const IDS_CARAS = CARAS_BASE.map((c) => c.id);
const IDS_CARAS_BASE = new Set(IDS_CARAS);

export interface CaraEsculpida {
  /** Id del punto de unión de la caja base que vive en esta cara (`x+`, `x-`, `y+`, `y-`, `z+`, `z-`). */
  id: string;
  /** Ids de los puntos de control de su borde, en orden antihorario visto desde afuera. */
  ids: string[];
}

export interface Topologia {
  caras: CaraEsculpida[];
  /** Aristas únicas (pares de ids), con las subdivisiones de los puntos sumados. */
  aristas: [string, string][];
  /** Ids de puntos sumados cuya arista no existe (archivo roto): se ignoran. */
  huerfanos: string[];
  /** BL-MOD: puntos libres dentro de cada cara (id de cara → ids, en el orden en que se sumaron). */
  interiores: Record<string, string[]>;
}

/** Reconstruye las caras: las de la caja base con cada punto sumado insertado en su arista, en el orden en que se sumaron. */
export function topologiaDe(e: Esculpido): Topologia {
  const caras: CaraEsculpida[] = CARAS_BASE.map((c) => ({ id: c.id, ids: [...c.ciclo] }));
  const huerfanos: string[] = [];
  const interiores: Record<string, string[]> = {};
  for (const p of e.puntos) {
    if (p.cara !== undefined) {
      if (p.arista || !IDS_CARAS_BASE.has(p.cara)) huerfanos.push(p.id);
      else (interiores[p.cara] ??= []).push(p.id);
      continue;
    }
    if (!p.arista) continue;
    const [a, b] = p.arista;
    let puesto = false;
    for (const cara of caras) {
      const n = cara.ids.length;
      for (let i = 0; i < n; i++) {
        const x = cara.ids[i]!;
        const y = cara.ids[(i + 1) % n]!;
        if ((x === a && y === b) || (x === b && y === a)) {
          cara.ids.splice(i + 1, 0, p.id);
          puesto = true;
          break;
        }
      }
    }
    if (!puesto) huerfanos.push(p.id);
  }
  const vistas = new Set<string>();
  const aristas: [string, string][] = [];
  for (const cara of caras) {
    for (let i = 0; i < cara.ids.length; i++) {
      const x = cara.ids[i]!;
      const y = cara.ids[(i + 1) % cara.ids.length]!;
      const k = x < y ? `${x}|${y}` : `${y}|${x}`;
      if (!vistas.has(k)) (vistas.add(k), aristas.push([x, y]));
    }
  }
  return { caras, aristas, huerfanos, interiores };
}

// ——— De la forma paramétrica a la esculpida ———

/** La forma esculpida de partida de una pieza: sus ocho esquinas, con la escala y el ahusado ya aplicados (horneados). Sin huecos. */
export function esculpidoInicial(def: DefinicionPieza, parametros?: ParametrosForma): Esculpido {
  const par = parametrosEfectivos(def, parametros);
  const v = verticesTronco(medidasForma(def, par), par.ahusado);
  return { puntos: v.map((p, i) => ({ id: `v${i}`, posicion: [redondear(p[0]), redondear(p[1]), redondear(p[2])] as Vec3 })), huecos: [] };
}

/** Los parámetros de una pieza esculpida: la densidad se queda; la escala y el ahusado ya están en los puntos. */
export function parametrosHorneados(def: DefinicionPieza, parametros?: ParametrosForma): ParametrosForma {
  const par = parametrosEfectivos(def, parametros);
  return { escala: [1, 1, 1], ahusado: 0, densidadKgM3: par.densidadKgM3 };
}

// ——— Huecos ———

/** Límites de las medidas de un hueco, en m. */
export const LIMITES_HUECO = { medida: [0.02, 4] as [number, number], radio: [0.02, 2] as [number, number], posicion: [-2.5, 2.5] as [number, number] };

export function huecoPorDefecto(tipo: 'caja' | 'cilindro' | 'corte', id: string, envolvente: Vec3, eje: 'x' | 'y' | 'z' = 'z'): Hueco {
  const i = eje === 'x' ? 0 : eje === 'y' ? 1 : 2;
  // BL-MOD: un corte plano de arriba que quita la cuarta parte de la altura (después se inclina y se corre).
  if (tipo === 'corte') return { id, tipo, posicion: [0, redondear(envolvente[1]! / 4, 1000), 0], normal: [0, 1, 0] };
  // Un poco más largo que la pieza para que la atraviese sin dejar una cara pegada a la otra.
  const pasa = redondear(envolvente[i]! + 0.04, 100);
  if (tipo === 'caja') {
    const m: Vec3 = [Math.min(0.2, envolvente[0]! * 0.4), Math.min(0.2, envolvente[1]! * 0.4), Math.min(0.2, envolvente[2]! * 0.4)];
    m[i] = pasa;
    return { id, tipo, posicion: [0, 0, 0], medidas: m.map((x) => redondear(x, 100)) as Vec3 };
  }
  const lado = Math.min(envolvente[0]!, envolvente[1]!, envolvente[2]!);
  return { id, tipo, posicion: [0, 0, 0], radio: redondear(Math.min(0.08, lado * 0.25), 1000), largo: pasa, eje };
}

/** ¿Está el punto dentro del hueco? `margen` > 0 agranda el hueco. */
export function enHueco(h: Hueco, p: Vec3, margen = 0): boolean {
  const d = resta(p, h.posicion);
  if (h.tipo === 'corte') return dot(d, h.normal) >= -margen;
  if (h.tipo === 'caja') return Math.abs(d[0]) <= h.medidas[0] / 2 + margen && Math.abs(d[1]) <= h.medidas[1] / 2 + margen && Math.abs(d[2]) <= h.medidas[2] / 2 + margen;
  const i = h.eje === 'x' ? 0 : h.eje === 'y' ? 1 : 2;
  const a = (i + 1) % 3;
  const b = (i + 2) % 3;
  return Math.abs(d[i]!) <= h.largo / 2 + margen && Math.hypot(d[a]!, d[b]!) <= h.radio + margen;
}

function solidoHueco(h: Hueco): Poligono[] {
  if (h.tipo === 'corte') return solidoSemiespacio(h.posicion, h.normal);
  return h.tipo === 'caja' ? solidoCaja(h.posicion, h.medidas) : solidoCilindro(h.posicion, h.radio, h.largo, h.eje);
}

/** La caja que usa el collider para un hueco: la del hueco de caja, o la de igual área que el cilindro (un cuadrado de lado r·√π). */
function cajaDeHueco(h: Exclude<Hueco, { tipo: 'corte' }>): { min: Vec3; max: Vec3 } {
  if (h.tipo === 'caja') return { min: resta(h.posicion, por(h.medidas, 0.5)), max: suma(h.posicion, por(h.medidas, 0.5)) };
  const lado = h.radio * Math.sqrt(Math.PI);
  const m: Vec3 = [lado, lado, lado];
  m[h.eje === 'x' ? 0 : h.eje === 'y' ? 1 : 2] = h.largo;
  return { min: resta(h.posicion, por(m, 0.5)), max: suma(h.posicion, por(m, 0.5)) };
}

// ——— Colliders convexos ———

export interface ResultadoColliders {
  modo: 'convexos' | 'envolvente';
  convexos: ColliderConvexo[];
  /** true si el choque no sigue exactamente la forma (huecos, o una forma que no es convexa, o la envolvente). */
  aproximado: boolean;
  /** Una línea para el panel, o null si el choque sigue la forma tal cual. */
  aviso: string | null;
}

/** Recorta un convexo (dado por sus vértices) con el semiespacio `coord[eje] ≤ valor` (o `≥`). Con los cruces de todas las parejas el casco no cambia. */
function recortarConvexo(v: Vec3[], eje: 0 | 1 | 2, valor: number, lado: 'menor' | 'mayor'): Vec3[] {
  const dentro = (p: Vec3) => (lado === 'menor' ? p[eje]! <= valor + 1e-9 : p[eje]! >= valor - 1e-9);
  const r: Vec3[] = v.filter(dentro);
  for (let i = 0; i < v.length; i++) {
    for (let j = i + 1; j < v.length; j++) {
      const a = v[i]!;
      const b = v[j]!;
      if (dentro(a) === dentro(b)) continue;
      const t = (valor - a[eje]!) / (b[eje]! - a[eje]!);
      if (t > 0 && t < 1) r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return soloCasco(depurar(r));
}

/** BL-MOD: recorta un convexo con el semiespacio n · p ≤ w (lo que queda adentro de un corte plano). */
function recortarPlano(v: Vec3[], n: Vec3, w: number): Vec3[] {
  const dentro = (p: Vec3) => dot(n, p) <= w + 1e-9;
  const r: Vec3[] = v.filter(dentro);
  for (let i = 0; i < v.length; i++) {
    for (let j = i + 1; j < v.length; j++) {
      const a = v[i]!;
      const b = v[j]!;
      if (dentro(a) === dentro(b)) continue;
      const t = (w - dot(n, a)) / (dot(n, b) - dot(n, a));
      if (t > 0 && t < 1) r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return soloCasco(depurar(r));
}

/** Los vértices del casco convexo de unos puntos (los que quedan por dentro no cuentan). Si el casco no se puede armar, los mismos puntos. */
function soloCasco(v: Vec3[]): Vec3[] {
  if (v.length < 5) return v;
  try {
    const casco = new ConvexHull().setFromPoints(v.map((p) => new Vector3(p[0], p[1], p[2])));
    const r: Vec3[] = [];
    for (const f of casco.faces) {
      let a = f.edge;
      do {
        const p = a.head().point;
        r.push([p.x, p.y, p.z]);
        a = a.next;
      } while (a !== f.edge);
    }
    return depurar(r);
  } catch {
    return v;
  }
}

function depurar(v: Vec3[]): Vec3[] {
  const vistos = new Set<string>();
  const r: Vec3[] = [];
  for (const p of v) {
    const k = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`;
    if (!vistos.has(k)) (vistos.add(k), r.push(p));
  }
  return r;
}

/** ¿Tiene grosor? Una pieza con una medida de menos de 1 mm (o menos de cuatro vértices) no hace falta como collider. */
function conGrosor(v: Vec3[]): boolean {
  if (v.length < 4) return false;
  for (let e = 0; e < 3; e++) {
    let min = Infinity;
    let max = -Infinity;
    for (const p of v) (min = Math.min(min, p[e]!), (max = Math.max(max, p[e]!)));
    if (max - min < 1e-3) return false;
  }
  return true;
}

/** Resta de un hueco (caja alineada) a un convexo: hasta seis convexos que lo reparten sin solaparse. */
function restarCaja(v: Vec3[], caja: { min: Vec3; max: Vec3 }): Vec3[][] {
  const r: Vec3[][] = [];
  let resto = v;
  for (const e of [0, 1, 2] as const) {
    const fuera1 = recortarConvexo(resto, e, caja.min[e]!, 'menor');
    const fuera2 = recortarConvexo(resto, e, caja.max[e]!, 'mayor');
    if (conGrosor(fuera1)) r.push(fuera1);
    if (conGrosor(fuera2)) r.push(fuera2);
    resto = recortarConvexo(recortarConvexo(resto, e, caja.min[e]!, 'mayor'), e, caja.max[e]!, 'menor');
    if (!conGrosor(resto)) return r;
  }
  return r;
}

// ——— Pieza esculpida ———

export interface PiezaEsculpida {
  /** false si la forma no se puede aceptar (cara invertida, hueco que parte la pieza…): `motivo` dice por qué. */
  valido: boolean;
  motivo?: string;
  topologia: Topologia;
  /** Todos los puntos de la superficie (puntos de control y centros de cara), en m. */
  puntos: Vec3[];
  /** Triángulos de la malla final (con los huecos restados), en el marco local de la pieza, frente hacia afuera. */
  triangulos: [Vec3, Vec3, Vec3][];
  volumenM3: number;
  /** Centro de masa de la forma (con los huecos restados), en m, en el marco local de la pieza: lo que usan la física y las cifras de stats. */
  centroideM: Vec3;
  /** Medidas de la caja centrada en el origen que envuelve a la pieza (la que usan la física y la colocación). */
  envolvente: Vec3;
  /** Puntos de unión en la cara que siguen (los de una cara perdida por un hueco no están). */
  puntosUnion: PuntoUnion[];
  /** Ids de puntos de unión que se pierden porque un hueco se come su cara. */
  perdidos: string[];
  /** Cuánto queda libre de huecos de cada cara (0 a 1), por id de cara. */
  carasLibres: Record<string, number>;
  /** BL-MOD: los triángulos de cada cara sin los huecos (marco local, frente hacia afuera): para tocar la superficie y apoyar a las vecinas. */
  trisCara: Record<string, [Vec3, Vec3, Vec3][]>;
  /** La malla como geometría de three (normales planas, para el toon shading). */
  malla(): BufferGeometry;
  colliders(): ResultadoColliders;
}

const CACHE = new Map<string, PiezaEsculpida>();

/**
 * Centro de masa de un sólido cerrado con el frente hacia afuera (teorema de la divergencia): Σ Vᵢ·(a+b+c)/4 ÷ Σ Vᵢ, con Vᵢ = a·(b×c)/6.
 * Con huecos restados es el de la forma que queda. Sin volumen, el origen.
 */
export function centroideDeTriangulos(tris: readonly [Vec3, Vec3, Vec3][]): Vec3 {
  let v = 0;
  let c: Vec3 = [0, 0, 0];
  for (const [a, b, d] of tris) {
    const vi = dot(a, cruz(b, d)) / 6;
    v += vi;
    c = suma(c, por(suma(suma(a, b), d), vi / 4));
  }
  if (!(Math.abs(v) > 1e-12)) return [0, 0, 0];
  return [redondear(c[0] / v, 1e6), redondear(c[1] / v, 1e6), redondear(c[2] / v, 1e6)];
}

/** Un resultado inválido (sin malla): el motivo en una línea. */
function invalida(topologia: Topologia, motivo: string): PiezaEsculpida {
  const vacio = () => new BufferGeometry();
  return {
    valido: false,
    motivo,
    topologia,
    puntos: [],
    triangulos: [],
    volumenM3: 0,
    centroideM: [0, 0, 0],
    envolvente: [0.5, 0.5, 0.5],
    puntosUnion: [],
    perdidos: [],
    carasLibres: {},
    trisCara: {},
    malla: vacio,
    colliders: () => ({ modo: 'envolvente', convexos: [], aproximado: true, aviso: motivo }),
  };
}

/** ¿Es el punto parte de la forma (sin huecos)? La forma es una estrella alrededor de K: la unión de los tetraedros (K, triángulo). */
function crearPruebaDentro(tris: [Vec3, Vec3, Vec3][], K: Vec3): (q: Vec3) => boolean {
  const t = tris.map(([a, b, c]) => {
    const e1 = resta(a, K);
    const e2 = resta(b, K);
    const e3 = resta(c, K);
    return { c23: cruz(e2, e3), c31: cruz(e3, e1), c12: cruz(e1, e2), v6: dot(e1, cruz(e2, e3)) };
  });
  return (q) => {
    const d = resta(q, K);
    for (const x of t) {
      const l1 = dot(d, x.c23) / x.v6;
      const l2 = dot(d, x.c31) / x.v6;
      const l3 = dot(d, x.c12) / x.v6;
      if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9 && l1 + l2 + l3 <= 1 + 1e-9) return true;
    }
    return false;
  };
}

/** Cuántos pedazos separados deja el hueco: se muestrea la pieza en una rejilla y se cuentan las regiones conectadas. */
function pedazos(puntos: Vec3[], dentro: (q: Vec3) => boolean, huecos: Hueco[]): number {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of puntos) for (let e = 0; e < 3; e++) (min[e] = Math.min(min[e]!, p[e]!), (max[e] = Math.max(max[e]!, p[e]!)));
  const ext = resta(max, min);
  const h = Math.max(ext[0], ext[1], ext[2]) / 24;
  const n = ext.map((x) => Math.max(1, Math.ceil(x / h))) as Vec3;
  const total = n[0] * n[1] * n[2];
  const lleno = new Uint8Array(total);
  const idx = (i: number, j: number, k: number) => (i * n[1] + j) * n[2] + k;
  let ocupadas = 0;
  for (let i = 0; i < n[0]; i++)
    for (let j = 0; j < n[1]; j++)
      for (let k = 0; k < n[2]; k++) {
        const q: Vec3 = [min[0] + (i + 0.5) * h, min[1] + (j + 0.5) * h, min[2] + (k + 0.5) * h];
        if (dentro(q) && !huecos.some((x) => enHueco(x, q))) (lleno[idx(i, j, k)] = 1, ocupadas++);
      }
  const visto = new Uint8Array(total);
  const tamanos: number[] = [];
  const cola: number[] = [];
  for (let s = 0; s < total; s++) {
    if (!lleno[s] || visto[s]) continue;
    let cuenta = 0;
    visto[s] = 1;
    cola.push(s);
    while (cola.length) {
      const c = cola.pop()!;
      cuenta++;
      const k = c % n[2];
      const j = Math.floor(c / n[2]) % n[1];
      const i = Math.floor(c / (n[2] * n[1]));
      for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
        const a = i + di;
        const b = j + dj;
        const d = k + dk;
        if (a < 0 || b < 0 || d < 0 || a >= n[0] || b >= n[1] || d >= n[2]) continue;
        const v = idx(a, b, d);
        if (lleno[v] && !visto[v]) (visto[v] = 1, cola.push(v));
      }
    }
    tamanos.push(cuenta);
  }
  const minimo = Math.max(3, Math.round(ocupadas * 0.03));
  return tamanos.filter((t) => t >= minimo).length;
}

/** Puntos de muestra de una cara (de sus triángulos; sin puntos libres, el abanico desde su centro): 16 por triángulo. */
function muestrasDeCara(trisCara: [Vec3, Vec3, Vec3][]): Vec3[] {
  const m = 4;
  const r: Vec3[] = [];
  for (const [c, a, b] of trisCara) {
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m - i; j++) {
        for (const [u, v] of [[(i + 1 / 3) / m, (j + 1 / 3) / m], ...(i + j < m - 1 ? [[(i + 2 / 3) / m, (j + 2 / 3) / m]] : [])] as [number, number][]) {
          r.push(suma(suma(por(c, 1 - u - v), por(a, u)), por(b, v)));
        }
      }
  }
  return r;
}

/** Triangula una cara con puntos libres: se proyecta a su plano (normal de Newell) y se triangula en 2D. Los triángulos salen hacia afuera. */
function trianguladaConLibres(borde: Vec3[], libres: Vec3[]): { tris: [Vec3, Vec3, Vec3][] } | { error: 'borde' | 'fuera'; indice: number } {
  const n0 = newell(borde);
  const ln = largo(n0);
  if (ln < 1e-12) return { error: 'borde', indice: -1 };
  const n = por(n0, 1 / ln);
  const ayuda: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u0 = cruz(ayuda, n);
  const u = por(u0, 1 / largo(u0));
  const v = cruz(n, u);
  const todos = [...borde, ...libres];
  const pts: P2[] = todos.map((p) => [dot(p, u), dot(p, v)]);
  const r = triangularCara(pts, borde.map((_, i) => i), libres.map((_, i) => borde.length + i));
  if ('error' in r) return r.error === 'fuera' ? { error: 'fuera', indice: r.punto - borde.length } : { error: 'borde', indice: -1 };
  return { tris: r.tris.map(([a, b, c]) => [todos[a]!, todos[b]!, todos[c]!]) };
}

/** Dónde corta la recta que pasa por `c` con dirección `n` a unos triángulos (el corte más cercano a `c`); null si no los corta. */
export function cortarCara(c: Vec3, n: Vec3, tris: readonly [Vec3, Vec3, Vec3][]): Vec3 | null {
  let mejor: number | null = null;
  for (const t of tris) {
    const s = rayoTriangulo(c, n, t, true);
    if (s !== null && (mejor === null || Math.abs(s) < Math.abs(mejor))) mejor = s;
  }
  return mejor === null ? null : suma(c, por(n, mejor));
}

/** Möller–Trumbore: el parámetro s del corte de origen + s·dir con el triángulo, o null. Con `doble`, también hacia atrás (s < 0). */
export function rayoTriangulo(origen: Vec3, dir: Vec3, [a, b, c]: readonly [Vec3, Vec3, Vec3], doble = false): number | null {
  const e1 = resta(b, a);
  const e2 = resta(c, a);
  const p = cruz(dir, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const t = resta(origen, a);
  const uu = dot(t, p) * inv;
  if (uu < -1e-7 || uu > 1 + 1e-7) return null;
  const q = cruz(t, e1);
  const vv = dot(dir, q) * inv;
  if (vv < -1e-7 || uu + vv > 1 + 1e-7) return null;
  const s = dot(e2, q) * inv;
  return doble || s >= 0 ? s : null;
}

/** De cuánto queda libre de huecos una cara que se pierde (menos que esto, el punto de unión se retira). */
export const CARA_MINIMA_LIBRE = 0.15;

/**
 * Construye la forma esculpida: la malla (con los huecos restados), su volumen, su envolvente, los puntos de unión que siguen en su
 * cara y, si se piden, los colliders convexos. Si la forma no es válida, `valido` es false y `motivo` dice por qué (una cara que da vuelta,
 * un hueco que parte la pieza o se la come).
 */
export function construirEsculpido(def: DefinicionPieza, esculpido: Esculpido): PiezaEsculpida {
  const clave = `${def.id}|${JSON.stringify(esculpido)}`;
  const guardada = CACHE.get(clave);
  if (guardada) return guardada;
  const r = armar(def, esculpido);
  if (CACHE.size > 300) CACHE.clear();
  CACHE.set(clave, r);
  return r;
}

function armar(def: DefinicionPieza, e: Esculpido): PiezaEsculpida {
  const topo = topologiaDe(e);
  if (e.puntos.length > MAX_PUNTOS_CONTROL) return invalida(topo, `tiene más de ${MAX_PUNTOS_CONTROL} puntos de control`);
  if (e.huecos.filter((h) => h.tipo !== 'corte').length > MAX_HUECOS) return invalida(topo, `tiene más de ${MAX_HUECOS} huecos`);
  if (e.huecos.filter((h) => h.tipo === 'corte').length > MAX_CORTES) return invalida(topo, `tiene más de ${MAX_CORTES} cortes`);
  if (topo.huerfanos.length) return invalida(topo, `el punto ${topo.huerfanos[0]} no está sobre una arista`);
  const pos = new Map(e.puntos.map((p) => [p.id, p.posicion]));
  if (e.puntos.some((p) => !p.posicion.every((x) => Number.isFinite(x)))) return invalida(topo, 'un punto tiene una posición que no es un número');

  // Caras y triángulos: abanico desde el centro de cada cara; una cara con puntos libres adentro (BL-MOD) se triangula con ellos.
  const centros: Record<string, Vec3> = {};
  const bordes: Record<string, Vec3[]> = {};
  const trisCara: Record<string, [Vec3, Vec3, Vec3][]> = {};
  const apoyos: Record<string, Vec3> = {};
  const tris: [Vec3, Vec3, Vec3][] = [];
  const caraDeTri: string[] = [];
  for (const cara of topo.caras) {
    const borde = cara.ids.map((id) => pos.get(id)!);
    const c = media(borde);
    centros[cara.id] = c;
    bordes[cara.id] = borde;
    const libres = topo.interiores[cara.id] ?? [];
    let propios: [Vec3, Vec3, Vec3][];
    if (!libres.length) {
      propios = borde.map((b, i) => [c, b, borde[(i + 1) % borde.length]!] as [Vec3, Vec3, Vec3]);
      apoyos[cara.id] = c;
    } else {
      const r = trianguladaConLibres(borde, libres.map((id) => pos.get(id)!));
      if ('error' in r) {
        const id = r.error === 'fuera' ? libres[r.indice] : undefined;
        return invalida(topo, id ? `el punto ${id} se salió de la cara ${nombreCara(cara.id)}: llévalo de vuelta hacia el centro de esa cara` : `la cara ${nombreCara(cara.id)} se dobló sobre sí misma: mueve menos sus esquinas`);
      }
      propios = r.tris;
      apoyos[cara.id] = cortarCara(c, newell(borde), propios) ?? c;
    }
    trisCara[cara.id] = propios;
    for (const t of propios) (tris.push(t), caraDeTri.push(cara.id));
  }
  const puntosControl = e.puntos.map((p) => p.posicion);
  // La forma tiene que ser una estrella: un punto K desde el que se ven todas las caras por afuera. Se prueban el promedio de los puntos y el
  // centro de la pieza; si ninguno sirve, alguna cara da vuelta (los tetraedros K–triángulo tendrían volumen negativo).
  const candidatos: Vec3[] = [media(puntosControl), [0, 0, 0], media(Object.values(centros))];
  let K = candidatos[0]!;
  let fallaEn = -1;
  for (const c of candidatos) {
    fallaEn = tris.findIndex(([a, b, d]) => dot(resta(a, c), cruz(resta(b, c), resta(d, c))) / 6 < EPS_VOLUMEN);
    if (fallaEn < 0) {
      K = c;
      break;
    }
  }
  if (fallaEn >= 0) return invalida(topo, `un punto da vuelta la cara ${nombreCara(caraDeTri[fallaEn])}: muévelo menos o hacia otro lado`);

  const todosPuntos = [...puntosControl, ...Object.values(centros)];
  const envolvente: Vec3 = [0, 1, 2].map((e2) => redondear(2 * Math.max(...puntosControl.map((p) => Math.abs(p[e2]!))), 1e4)) as Vec3;

  // Malla con los huecos restados.
  let poligonos: Poligono[] = tris.map((t) => poligono([...t])).filter((p): p is Poligono => p !== null);
  const volumenSolido = volumenPoligonos(poligonos);
  let volumen = volumenSolido;
  let triangulosFinales: [Vec3, Vec3, Vec3][] = tris;
  const dentro = crearPruebaDentro(tris, K);
  if (e.huecos.length) {
    for (const h of e.huecos) poligonos = restar(poligonos, solidoHueco(h));
    volumen = volumenPoligonos(poligonos);
    triangulosFinales = triangulos(poligonos);
    if (!(volumen > Math.max(1e-6, volumenSolido * 0.01))) return invalida(topo, 'los huecos se comen casi toda la pieza');
    const partes = pedazos(todosPuntos, dentro, e.huecos);
    if (partes === 0) return invalida(topo, 'los huecos se comen casi toda la pieza');
    if (partes > 1) return invalida(topo, 'ese hueco parte la pieza en dos: hazlo más chico o muévelo');
  }

  // Puntos de unión: siguen en su cara; una cara que un hueco se come deja de ofrecer su punto.
  const carasLibres: Record<string, number> = {};
  const reubicado = new Map<string, Vec3>();
  for (const cara of topo.caras) {
    const muestras = muestrasDeCara(trisCara[cara.id]!);
    const libres = muestras.filter((q) => !e.huecos.some((h) => enHueco(h, q, 1e-4)));
    carasLibres[cara.id] = muestras.length ? libres.length / muestras.length : 1;
    const c = apoyos[cara.id]!;
    if (e.huecos.some((h) => enHueco(h, c, 1e-4)) && libres.length) {
      // El centro quedó en el hueco: el punto se corre al lugar libre más cercano de la misma cara.
      reubicado.set(cara.id, libres.reduce((mejor, q) => (largo(resta(q, c)) < largo(resta(mejor, c)) ? q : mejor), libres[0]!));
    }
  }
  const puntosUnion: PuntoUnion[] = [];
  const perdidos: string[] = [];
  for (const pu of def.puntosUnion) {
    if (!(pu.id in centros)) {
      puntosUnion.push({ ...pu, posicion: [...pu.posicion], normal: [...pu.normal] });
      continue;
    }
    if ((carasLibres[pu.id] ?? 1) < CARA_MINIMA_LIBRE) {
      perdidos.push(pu.id);
      continue;
    }
    const n = newell(bordes[pu.id]!);
    const l = largo(n) || 1;
    const p = reubicado.get(pu.id) ?? apoyos[pu.id]!;
    puntosUnion.push({ ...pu, posicion: [redondear(p[0]), redondear(p[1]), redondear(p[2])], normal: [redondear(n[0] / l, 1e5), redondear(n[1] / l, 1e5), redondear(n[2] / l, 1e5)] });
  }

  let memoColliders: ResultadoColliders | null = null;
  let memoMalla: BufferGeometry | null = null;
  return {
    valido: true,
    topologia: topo,
    puntos: todosPuntos,
    triangulos: triangulosFinales,
    volumenM3: volumen,
    centroideM: centroideDeTriangulos(triangulosFinales),
    envolvente,
    puntosUnion,
    perdidos,
    carasLibres,
    trisCara,
    malla: () => {
      if (!memoMalla) {
        const g = new BufferGeometry();
        const v: number[] = [];
        for (const t of triangulosFinales) for (const p of t) v.push(p[0], p[1], p[2]);
        g.setAttribute('position', new Float32BufferAttribute(v, 3));
        // Sin índice: cada triángulo lleva su propia normal (caras planas para el toon shading).
        g.computeVertexNormals();
        memoMalla = g;
      }
      return memoMalla.clone();
    },
    colliders: () => (memoColliders ??= calcularColliders(e, topo, todosPuntos, trisCara, K)),
  };
}

function nombreCara(id: string | undefined): string {
  return id === 'x+' ? 'de la derecha (+X)' : id === 'x-' ? 'de la izquierda (−X)' : id === 'y+' ? 'de arriba (+Y)' : id === 'y-' ? 'de abajo (−Y)' : id === 'z+' ? 'de adelante (+Z)' : id === 'z-' ? 'de atrás (−Z)' : '';
}

function esConvexa(tris: [Vec3, Vec3, Vec3][], puntos: Vec3[]): boolean {
  for (const [a, b, c] of tris) {
    const n = cruz(resta(b, a), resta(c, a));
    const l = largo(n);
    if (l < 1e-12) continue;
    const u = por(n, 1 / l);
    const w = dot(u, a);
    if (puntos.some((p) => dot(u, p) > w + 1e-6)) return false;
  }
  return true;
}

function calcularColliders(e: Esculpido, topo: Topologia, puntos: Vec3[], trisCara: Record<string, [Vec3, Vec3, Vec3][]>, K: Vec3): ResultadoColliders {
  const envolvente = (aviso: string): ResultadoColliders => ({ modo: 'envolvente', convexos: [{ vertices: soloCasco(depurar(puntos)) }], aproximado: true, aviso });
  // Convexos de la forma sin huecos: uno solo si la forma es convexa; si no, una pirámide por cara desde el centro de la forma.
  const tris = topo.caras.flatMap((c) => trisCara[c.id]!);
  const convexa = esConvexa(tris, puntos);
  let partes: Vec3[][] = convexa ? [soloCasco(depurar(puntos))] : topo.caras.map((c) => soloCasco(depurar([K, ...trisCara[c.id]!.flat()])));
  for (const h of e.huecos) {
    if (h.tipo === 'corte') {
      // Un corte plano deja de cada convexo solo el lado de adentro: no suma formas.
      const w = dot(h.normal, h.posicion);
      partes = partes.map((p) => recortarPlano(p, h.normal, w)).filter(conGrosor);
      continue;
    }
    const caja = cajaDeHueco(h);
    partes = partes.flatMap((p) => restarCaja(p, caja));
    if (partes.length > TOPE_CONVEXOS) return envolvente(`El choque es aproximado: la forma necesitaría ${partes.length} formas convexas (más de ${TOPE_CONVEXOS}) y se usa una sola que la envuelve; los huecos no se notan al chocar.`);
  }
  if (partes.length > TOPE_CONVEXOS) return envolvente(`El choque es aproximado: la forma necesitaría ${partes.length} formas convexas (más de ${TOPE_CONVEXOS}) y se usa una sola que la envuelve.`);
  const aproximado = e.huecos.some((h) => h.tipo !== 'corte') || !convexa;
  return {
    modo: 'convexos',
    convexos: partes.map((vertices) => ({ vertices })),
    aproximado,
    aviso: aproximado ? `El choque es aproximado: ${partes.length} forma(s) convexa(s) siguen la pieza${e.huecos.some((h) => h.tipo === 'cilindro') ? ' (el hueco redondo se toma como cuadrado de igual área)' : ''}.` : null,
  };
}

/** Lo que el panel dice del choque, según lo que de verdad hace hoy la física. */
export function textoChoque(c: ResultadoColliders): string | null {
  if (!FISICA_USA_CONVEXOS_ESCULPIDOS) return 'El choque es aproximado: por ahora la física usa la caja que envuelve a la pieza, sin los huecos ni los puntos movidos.';
  return c.aviso;
}

// ——— Cambios de la forma ———

/** Un punto movido: devuelve el esculpido nuevo (no cambia el original). */
export function conPuntoMovido(e: Esculpido, id: string, posicion: Vec3): Esculpido {
  return { ...e, puntos: e.puntos.map((p) => (p.id === id ? { ...p, posicion: [redondear(posicion[0]), redondear(posicion[1]), redondear(posicion[2])] as Vec3 } : p)) };
}

export function idNuevo(ids: string[], prefijo: string): string {
  let n = 1;
  while (ids.includes(`${prefijo}${n}`)) n++;
  return `${prefijo}${n}`;
}

/** Suma un punto en el medio de una arista (par de ids de `topologiaDe(e).aristas`). null si la arista no existe o ya hay demasiados puntos. */
export function conPuntoSumado(e: Esculpido, arista: [string, string], posicion?: Vec3): { esculpido: Esculpido; id: string } | null {
  if (e.puntos.length >= MAX_PUNTOS_CONTROL) return null;
  const a = e.puntos.find((p) => p.id === arista[0]);
  const b = e.puntos.find((p) => p.id === arista[1]);
  if (!a || !b) return null;
  const topo = topologiaDe(e);
  if (!topo.aristas.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id))) return null;
  const id = idNuevo(e.puntos.map((p) => p.id), 'p');
  const punto: PuntoControl = { id, posicion: (posicion ?? media([a.posicion, b.posicion])).map((x) => redondear(x)) as Vec3, arista: [a.id, b.id] };
  return { esculpido: { ...e, puntos: [...e.puntos, punto] }, id };
}

/** BL-MOD: suma un punto libre dentro de una cara (`x+`…`z-`), en la posición dada (marco local). null si la cara no existe o ya hay demasiados puntos. */
export function conPuntoEnCara(e: Esculpido, cara: string, posicion: Vec3): { esculpido: Esculpido; id: string } | null {
  if (e.puntos.length >= MAX_PUNTOS_CONTROL || !IDS_CARAS_BASE.has(cara)) return null;
  const id = idNuevo(e.puntos.map((p) => p.id), 'p');
  const punto: PuntoControl = { id, posicion: posicion.map((x) => redondear(x)) as Vec3, cara };
  return { esculpido: { ...e, puntos: [...e.puntos, punto] }, id };
}

/** Quita un punto sumado (los de las esquinas no se quitan). Los puntos sumados después sobre sus aristas se quitan con él. */
export function sinPunto(e: Esculpido, id: string): Esculpido | null {
  if (/^v[0-7]$/.test(id) || !e.puntos.some((p) => p.id === id)) return null;
  const fuera = new Set([id]);
  let crecio = true;
  while (crecio) {
    crecio = false;
    for (const p of e.puntos) if (!fuera.has(p.id) && p.arista && (fuera.has(p.arista[0]) || fuera.has(p.arista[1]))) (fuera.add(p.id), (crecio = true));
  }
  return { ...e, puntos: e.puntos.filter((p) => !fuera.has(p.id)) };
}
