// Nodo `encaje-superficie` (F10, D-90; contrato visual `EncajeSuperficie.md` v1): surface snapping sobre la malla real.
// Raycast (Möller–Trumbore) sobre los triángulos de cada pieza —la forma esculpida o cortada, no su caja— para saber qué cara está bajo el
// dedo, el ratón o el teclado; la pieza nueva se apoya en ese punto, orientada por la normal de la cara, y queda unida en ese punto libre
// (`PUNTO_LIBRE` con `Union.ancla`). También mide el contacto cara con cara para `unionesPorContacto` (grupos, boceto, ensambles).
// Puro: no toca la escena ni el modelo; se prueba en Node.
import { Quaternion, Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { SuperficieBajoPuntero } from '../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import { triangularMalla } from '../catalogo/malla/nucleo/triangular';
import { solidoCilindro, triangulos } from '../catalogo/parametricas/csg';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, esculpidaDe, gradosDe, normalizarGrados, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import type { Candidata, ExtrasPieza } from './candidata';
import { candidataEnPunto, conQueChoca, controlesDe, puntosLibres, puntosUnionCon, tipoUnionPara } from './candidata';

/** Cómo se apoya la pieza que se coloca o se pega: en la superficie real (D-90) o en la grilla y los puntos fijos (F9, `EncajeSuperficie.md` ES1). */
export type ModoEncaje = 'superficie' | 'grilla';

/** Cerca de un punto fijo libre de la misma cara (a menos de esto, en m), el encaje usa ese punto del catálogo: el imán de los puntos fijos (G3 de `Gizmo.md`). */
export const IMAN_PUNTO_FIJO_M = 0.08;
/** Lo que se desliza el punto por la cara con cada flecha, en m (`EncajeSuperficie.md` ES5). */
export const PASO_DESLIZAR_M = 0.125;
/** Margen para decir que un punto está sobre una cara (contacto), en m: el de `unionesPorContacto`. */
export const CONTACTO_CARA_M = 0.02;

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;

/** Un triángulo de la malla de una pieza en el marco del vehículo, con su normal hacia afuera (unitaria). */
export interface TrianguloVehiculo {
  a: Vector3;
  b: Vector3;
  c: Vector3;
  normal: Vector3;
}

/** La malla de una pieza en el marco del vehículo. `aproximada`: no es la forma dibujada sino su caja (una pieza ahusada o una esfera). */
export interface MallaPieza {
  uid: Uid;
  tris: TrianguloVehiculo[];
  aproximada: boolean;
}

/** Los triángulos de la caja centrada en el origen de medidas `m` (marco local), frente hacia afuera. */
function trisCaja(m: Vec3): [Vec3, Vec3, Vec3][] {
  const [x, y, z] = [m[0] / 2, m[1] / 2, m[2] / 2];
  const v = (sx: number, sy: number, sz: number): Vec3 => [sx * x, sy * y, sz * z];
  // Cada cara: cuatro esquinas antihorarias vistas desde afuera.
  const caras: Vec3[][] = [
    [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)],
    [v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1)],
    [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)],
    [v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1)],
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)],
    [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)],
  ];
  return caras.flatMap((q) => [[q[0]!, q[1]!, q[2]!] as [Vec3, Vec3, Vec3], [q[0]!, q[2]!, q[3]!] as [Vec3, Vec3, Vec3]]);
}

/**
 * La malla real de una pieza en el marco del vehículo: los triángulos de su malla moldeada o de su forma esculpida (con los huecos y cortes restados), o los de su caja o su
 * cilindro (una rueda) si no está esculpida. Una forma que no es caja ni cilindro (esfera, ahusado) va con su caja y `aproximada`.
 */
export function mallaDePieza(d: DefinicionPieza, p: PiezaColocada): MallaPieza {
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  let locales: [Vec3, Vec3, Vec3][];
  let aproximada = false;
  const esculpida = p.malla ? null : esculpidaDe(d, p);
  const c = colliderEscalado(d, p);
  // F16 (D-139): la malla moldeada manda sobre las demás formas, como en el dibujo y en la física.
  if (p.malla) {
    const { posiciones: x, indices } = triangularMalla(p.malla, { enMetros: true });
    const en = (i: number): Vec3 => [x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!];
    locales = Array.from({ length: indices.length / 3 }, (_, k) => [en(indices[k * 3]!), en(indices[k * 3 + 1]!), en(indices[k * 3 + 2]!)]);
  } else if (esculpida) locales = esculpida.triangulos;
  else if (c.tipo === 'cilindro') locales = triangulos(solidoCilindro([0, 0, 0], c.radio, c.alto, c.eje));
  else if (c.tipo === 'caja') {
    locales = trisCaja(c.medidas);
    // Una caja ahusada se dibuja como tronco: la caja la envuelve.
    aproximada = !!p.parametros?.ahusado;
  } else {
    locales = trisCaja([c.radio * 2, c.radio * 2, c.radio * 2]);
    aproximada = true;
  }
  // F10 (D-92): una pieza `espejada` refleja su X local; el triángulo reflejado queda al revés y se le cambia el orden para que siga mirando hacia afuera.
  if (p.espejada) locales = locales.map(([a, b, cc]) => [[-a[0], a[1], a[2]], [-cc[0], cc[1], cc[2]], [-b[0], b[1], b[2]]]);
  const tris: TrianguloVehiculo[] = [];
  for (const [a, b, cc] of locales) {
    const A = new Vector3(...a).applyQuaternion(q).add(o);
    const B = new Vector3(...b).applyQuaternion(q).add(o);
    const C = new Vector3(...cc).applyQuaternion(q).add(o);
    const n = new Vector3().subVectors(B, A).cross(new Vector3().subVectors(C, A));
    if (n.lengthSq() < 1e-14) continue;
    tris.push({ a: A, b: B, c: C, normal: n.normalize() });
  }
  return { uid: p.uid, tris, aproximada };
}

// Vectores de trabajo de `cortar` (se reusan: el raycast recorre miles de triángulos por movimiento y no debe crear objetos en cada uno).
const E1 = new Vector3();
const E2 = new Vector3();
const PV = new Vector3();
const S0 = new Vector3();
const QV = new Vector3();

/** Möller–Trumbore: la distancia s ≥ 0 del corte del rayo con el triángulo, o null. */
function cortar(origen: Vector3, dir: Vector3, t: TrianguloVehiculo): number | null {
  const e1 = E1.subVectors(t.b, t.a);
  const e2 = E2.subVectors(t.c, t.a);
  const p = PV.crossVectors(dir, e2);
  const det = e1.dot(p);
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const s0 = S0.subVectors(origen, t.a);
  const u = s0.dot(p) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return null;
  const qv = QV.crossVectors(s0, e1);
  const v = dir.dot(qv) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return null;
  const s = e2.dot(qv) * inv;
  return s >= 0 ? s : null;
}

/** La malla de una pieza con su esfera envolvente (centro y radio, marco del vehículo), para descartar la pieza entera antes de mirar sus triángulos. */
interface MallaConEsfera {
  clave: string;
  /** La malla moldeada con que se calculó: se compara el objeto, porque escribirla entera en la clave costaría más que rehacerla. */
  moldeada: PiezaColocada['malla'];
  def: DefinicionPieza;
  malla: MallaPieza;
  centro: Vector3;
  radio: number;
}

/**
 * BL-T11-DEUDA (criterio 5 de F11): la malla de cada pieza se recuerda mientras no cambie la pieza (misma definición, pose, parámetros y escultura), y
 * con ella su esfera envolvente. Así el raycast del encaje no rehace la forma esculpida en cada movimiento y salta las piezas que el rayo no roza.
 * La clave es la de la pieza; una pieza nueva (otro objeto) entra sola, y la de un objeto que ya no está la suelta el recolector (WeakMap).
 */
const MALLAS = new WeakMap<PiezaColocada, MallaConEsfera>();

function claveMalla(p: PiezaColocada): string {
  return JSON.stringify([p.tipo, p.posicion, p.rotacion, p.parametros ?? null, p.esculpido ?? null, p.espejada ?? false]);
}

/** La malla de la pieza y su esfera, de la memoria si la pieza no cambió. */
export function mallaConEsfera(d: DefinicionPieza, p: PiezaColocada): MallaConEsfera {
  const clave = claveMalla(p);
  const previa = MALLAS.get(p);
  if (previa && previa.def === d && previa.moldeada === p.malla && previa.clave === clave) return previa;
  const malla = mallaDePieza(d, p);
  const centro = new Vector3();
  let radio = 0;
  if (malla.tris.length) {
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const t of malla.tris) for (const v of [t.a, t.b, t.c]) (min.min(v), max.max(v));
    centro.addVectors(min, max).multiplyScalar(0.5);
    for (const t of malla.tris) for (const v of [t.a, t.b, t.c]) radio = Math.max(radio, centro.distanceToSquared(v));
    radio = Math.sqrt(radio) + 1e-6;
  }
  const r: MallaConEsfera = { clave, moldeada: p.malla, def: d, malla, centro, radio };
  MALLAS.set(p, r);
  return r;
}

/** ¿Pasa el rayo (dir unitaria) a menos de `radio` del centro, por delante del origen (o con el origen dentro)? */
function rayoRozaEsfera(o: Vector3, dir: Vector3, centro: Vector3, radio: number): boolean {
  const ox = centro.x - o.x;
  const oy = centro.y - o.y;
  const oz = centro.z - o.z;
  const dist2 = ox * ox + oy * oy + oz * oz;
  const r2 = radio * radio;
  if (dist2 <= r2) return true;
  const t = ox * dir.x + oy * dir.y + oz * dir.z;
  if (t < 0) return false;
  return dist2 - t * t <= r2;
}

export interface RayoVehiculo {
  origen: Vec3;
  dir: Vec3;
}

/**
 * La superficie real bajo un rayo (el de `rayoPantalla` de `render-escena`): la pieza más cercana que corta, el punto y la normal de la cara tocada
 * (hacia afuera, unitaria), en el marco del vehículo. null si el rayo no toca ninguna pieza. Las piezas de `ignorar` no cuentan (la que se mueve).
 */
export function superficieBajoRayo(grafo: GrafoVehiculo, def: BuscarDef, rayo: RayoVehiculo, ignorar: ReadonlySet<Uid> = new Set()): SuperficieBajoPuntero | null {
  const o = new Vector3(...rayo.origen);
  const dir = new Vector3(...rayo.dir);
  if (dir.lengthSq() < 1e-12) return null;
  dir.normalize();
  let mejor: { s: number; pieza: Uid; normal: Vector3; aproximada: boolean } | null = null;
  for (const p of grafo.piezas) {
    if (ignorar.has(p.uid)) continue;
    const d = def(p.tipo);
    if (!d) continue;
    // BL-T11-DEUDA (criterio 5): primero la esfera envolvente (de memoria); solo si el rayo la roza, y antes de lo más cercano ya hallado, los triángulos.
    const me = mallaConEsfera(d, p);
    if (!rayoRozaEsfera(o, dir, me.centro, me.radio)) continue;
    if (mejor && me.centro.distanceTo(o) - me.radio > mejor.s) continue;
    const m = me.malla;
    for (const t of m.tris) {
      // Solo las caras que miran al rayo (frente hacia afuera): se toca la cara de afuera, no la de atrás.
      if (t.normal.dot(dir) >= 0) continue;
      const s = cortar(o, dir, t);
      if (s !== null && (!mejor || s < mejor.s)) mejor = { s, pieza: p.uid, normal: t.normal, aproximada: m.aproximada };
    }
  }
  if (!mejor) return null;
  const punto = o.addScaledVector(dir, mejor.s);
  return { pieza: mejor.pieza, punto: v3(punto).map(r4) as Vec3, normal: v3(mejor.normal).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3, aproximada: mejor.aproximada };
}

/** La consulta del contrato (`ConsultarSuperficie`) sobre una función que da el rayo de un punto de la pantalla. */
export function consultaSuperficie(rayoPantalla: (x: number, y: number) => RayoVehiculo, grafo: () => GrafoVehiculo, def: BuscarDef): (x: number, y: number) => SuperficieBajoPuntero | null {
  return (x, y) => superficieBajoRayo(grafo(), def, rayoPantalla(x, y));
}

/** ¿Cae la proyección del punto sobre el plano del triángulo dentro de él (con una tolerancia `margen` en m)? */
function dentroDelTriangulo(p: Vector3, t: TrianguloVehiculo, margen: number): boolean {
  for (const [x, y] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
    const borde = new Vector3().subVectors(y, x);
    const haciaDentro = new Vector3().crossVectors(t.normal, borde).normalize();
    if (new Vector3().subVectors(p, x).dot(haciaDentro) < -margen) return false;
  }
  return true;
}

/**
 * ¿Está el punto apoyado en una cara de la malla, con la normal `normal` de frente a ella (opuestas)? Devuelve la normal de esa cara, o null.
 * Mide sobre la malla real: una cara esculpida en rampa cuenta donde está, no donde estaría su caja.
 */
export function caraBajoPunto(malla: MallaPieza, p: Vector3, normal: Vector3, margen = CONTACTO_CARA_M): Vector3 | null {
  for (const t of malla.tris) {
    if (t.normal.dot(normal) > -0.9) continue;
    const dist = new Vector3().subVectors(p, t.a).dot(t.normal);
    if (Math.abs(dist) > margen) continue;
    if (dentroDelTriangulo(p, t, margen)) return t.normal.clone();
  }
  return null;
}

/** BL-VR-6: hueco o encimado máximo entre dos caras de frente para decir que se tocan aunque ningún punto del catálogo caiga en la otra, en m. */
export const CONTACTO_LIBRE_M = 0.04;
/** BL-VR-6: área mínima que dos caras de frente tienen que compartir para contar como contacto, en m² (2 × 2 cm). */
export const AREA_CONTACTO_MIN_M2 = 4e-4;

/** Lo que comparten dos mallas que se tocan cara con cara: el centro del área común (sobre la cara de `a`), el área y la normal de cada lado. */
export interface ContactoMallas {
  centro: Vector3;
  areaM2: number;
  normalA: Vector3;
  normalB: Vector3;
}

/** Recorta el polígono convexo `poli` (2D) con el semiplano a la izquierda de la arista p→q (Sutherland–Hodgman). */
function recortar(poli: [number, number][], p: [number, number], q: [number, number]): [number, number][] {
  const lado = (x: [number, number]) => (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]);
  const r: [number, number][] = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i]!;
    const b = poli[(i + 1) % poli.length]!;
    const la = lado(a);
    const lb = lado(b);
    if (la >= 0) r.push(a);
    if ((la >= 0) !== (lb >= 0)) {
      const t = la / (la - lb);
      r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return r;
}

/**
 * BL-VR-6: ¿se tocan dos mallas cara con cara? Busca triángulos de frente (normales opuestas, ±25°) que, mirados desde la cara de `a`, se cubren en al menos
 * `AREA_CONTACTO_MIN_M2` y cuya separación en esa parte común es de `CONTACTO_LIBRE_M` o menos (hueco o encimado). No depende de los puntos del catálogo:
 * vale para una cara esculpida torcida, una pieza corrida a medias sobre la otra o dos caras que quedaron a 3 cm. Devuelve el contacto más grande, o null. Pura.
 */
export function contactoEntreMallas(a: MallaPieza, b: MallaPieza, tol = CONTACTO_LIBRE_M): ContactoMallas | null {
  let mejor: ContactoMallas | null = null;
  const ref = new Vector3();
  for (const ta of a.tris) {
    // Base del plano de `ta`.
    const u = new Vector3().subVectors(ta.b, ta.a).normalize();
    const v = new Vector3().crossVectors(ta.normal, u);
    const a2 = (x: Vector3): [number, number] => {
      ref.subVectors(x, ta.a);
      return [ref.dot(u), ref.dot(v)];
    };
    const triA = [a2(ta.a), a2(ta.b), a2(ta.c)];
    for (const tb of b.tris) {
      const cos = ta.normal.dot(tb.normal);
      if (cos > -0.9) continue;
      // Descarte rápido: el plano de `tb` lejos del de `ta`.
      const ds = [tb.a, tb.b, tb.c].map((x) => new Vector3().subVectors(x, ta.a).dot(ta.normal));
      if (Math.min(...ds) > tol + 1e-9 || Math.max(...ds) < -tol - 1e-9) continue;
      let poli: [number, number][] = [a2(tb.a), a2(tb.b), a2(tb.c)];
      // `tb` mirado desde `ta` queda al revés: se ordena en sentido antihorario para recortar.
      const area2 = (pl: [number, number][]) => pl.reduce((s, p, i) => { const q = pl[(i + 1) % pl.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (area2(poli) < 0) poli.reverse();
      for (let i = 0; i < 3 && poli.length; i++) poli = recortar(poli, triA[i]!, triA[(i + 1) % 3]!);
      if (poli.length < 3) continue;
      const area = Math.abs(area2(poli)) / 2;
      if (area < AREA_CONTACTO_MIN_M2) continue;
      // Separación en la parte común: de cada vértice, sobre la normal de `ta`, hasta el plano de `tb`.
      let lejos = false;
      let cx = 0;
      let cy = 0;
      for (const [x, y] of poli) {
        const P = ta.a.clone().addScaledVector(u, x).addScaledVector(v, y);
        const s = -new Vector3().subVectors(P, tb.a).dot(tb.normal) / ta.normal.dot(tb.normal);
        if (Math.abs(s) > tol) lejos = true;
        cx += x;
        cy += y;
      }
      if (lejos) continue;
      if (!mejor || area > mejor.areaM2) {
        const centro = ta.a.clone().addScaledVector(u, cx / poli.length).addScaledVector(v, cy / poli.length);
        mejor = { centro, areaM2: area, normalA: ta.normal.clone(), normalB: tb.normal.clone() };
      }
    }
  }
  return mejor;
}

/** El punto fijo libre de la pieza tocada que queda en la misma cara y a menos de `IMAN_PUNTO_FIJO_M` del punto tocado, o null. */
export function puntoFijoCercano(grafo: GrafoVehiculo, def: BuscarDef, sup: SuperficieBajoPuntero, radio = IMAN_PUNTO_FIJO_M): PuntoEnVehiculo | null {
  const p = new Vector3(...sup.punto);
  const n = new Vector3(...sup.normal);
  let mejor: PuntoEnVehiculo | null = null;
  for (const x of puntosLibres(grafo, def)) {
    if (x.pieza !== sup.pieza || x.normal.dot(n) < 0.99) continue;
    const dd = x.posicion.distanceTo(p);
    if (dd <= radio && (!mejor || dd < mejor.posicion.distanceTo(p))) mejor = x;
  }
  return mejor;
}

/** Texto corto de la pieza para avisos: su nombre propio o el del catálogo. */
function nombreDe(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): string {
  const p = grafo.piezas.find((x) => x.uid === uid);
  return p?.nombre ?? (p ? (def(p.tipo)?.nombre ?? p.tipo) : uid);
}

/** Datos del encaje que la vista previa muestra (además de la candidata). */
export interface InfoEncaje {
  superficie: SuperficieBajoPuntero;
  /** true: la pieza quedó en un punto libre; false: el imán la llevó a un punto fijo del catálogo. */
  libre: boolean;
  /** Cuánto se inclina la pieza con la cara, en grados desde la vertical (0 en una cara de arriba plana). */
  inclinacionGrados: number;
  /** La pieza tocada está esculpida (o cortada). */
  esculpida: boolean;
}

export type CandidataEncaje = Candidata & { encaje?: InfoEncaje };

/**
 * La candidata apoyada en un punto libre de la superficie (D-90): su punto del catálogo que la une (`y-`, la cara de abajo, en una pieza fija; `eje` en
 * una rueda) mira de frente a la cara (normales opuestas) y coincide con el punto tocado; `giroGrados` la gira sobre la normal. Queda unida a la pieza
 * tocada por una unión en `PUNTO_LIBRE` con `ancla` en ese punto y la `normal` de la cara (fija; bisagra para una rueda, con su `eje` por la normal).
 * Las demás caras que queden apoyadas cara con cara también se unen (`unionesPorContacto`, que pasa por la malla).
 */
export function candidataEnSuperficie(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, sup: SuperficieBajoPuntero, giroGrados = 0, extras?: ExtrasPieza): CandidataEncaje | null {
  const d = def(tipo);
  const objetivo = grafo.piezas.find((x) => x.uid === sup.pieza);
  const dObj = objetivo && def(objetivo.tipo);
  if (!d || !objetivo || !dObj) return null;
  const tipoUnion = tipoUnionPara(d.categoria);
  const propios = puntosUnionCon(d, tipo, extras).filter((x) => x.tipos.includes(tipoUnion));
  if (!propios.length) return null;
  const n = new Vector3(...sup.normal).normalize();
  // La cara de abajo: el punto cuya normal local mira más hacia −Y. BL-T12-ARREGLOS (BL-F12-VIVO 8): la Cinta, en cambio, se une por el punto que ya mira
  // contra la cara (sin girarla), así su lona sigue arriba también en una cara de costado (antes quedaba de pie, con la lona vertical).
  const mio = d.cinta
    ? [...propios].sort((a, b) => new Vector3(...a.normal).dot(n) - new Vector3(...b.normal).dot(n))[0]!
    : [...propios].sort((a, b) => a.normal[1] - b.normal[1])[0]!;
  const nMio = new Vector3(...mio.normal).normalize();
  const alinear = new Quaternion().setFromUnitVectors(nMio, n.clone().negate());
  const q = alinear.multiply(new Quaternion().setFromAxisAngle(nMio, (giroGrados * Math.PI) / 180));
  const rotacion = gradosDe(q, 0.001).map((x) => normalizarGrados(Math.round(x * 1000) / 1000)) as Vec3;
  const qs = cuaternionDe(rotacion);
  const ancla = new Vector3(...sup.punto);
  const pos = ancla.clone().sub(new Vector3(...mio.posicion).applyQuaternion(qs));
  const uid = nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1));
  const pieza: PiezaColocada = { ...structuredClone(extras ?? {}), uid, tipo, posicion: v3(pos).map(r4) as Vec3, rotacion, enGrilla: false };
  const esculpida = !!esculpidaDe(dObj, objetivo);
  const encaje: InfoEncaje = { superficie: sup, libre: true, inclinacionGrados: Math.round((Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI * 10) / 10, esculpida };
  const base = { pieza, uniones: [] as Union[], controles: [] as Candidata['controles'], objetivo: { pieza: sup.pieza, punto: PUNTO_LIBRE }, encaje };
  const catObj = dObj.categoria;
  if (catObj === 'rueda' || catObj === 'rueda-tren') return { ...base, valida: false, motivo: 'no se apoya sobre una rueda: elige otra cara' };
  if (tipoUnion === 'bisagra' && catObj !== 'estructura') return { ...base, valida: false, motivo: 'una rueda va sobre una pieza de estructura' };
  // La pieza tocada no cuenta para el choque si está esculpida o moldeada: su caja no es su forma y la pieza se apoya en su cara real, por fuera.
  const otra = conQueChoca(grafo, def, pieza, esculpida || objetivo.malla ? new Set([sup.pieza]) : new Set());
  if (otra) return { ...base, valida: false, motivo: `no cabe aquí: chocaría con ${nombreDe(grafo, def, otra)}. Muévela por la cara o gírala` };
  const principal: Union = {
    uid: nuevoUid(grafo, 'u'),
    tipo: tipoUnion,
    a: { pieza: sup.pieza, punto: PUNTO_LIBRE, normal: v3(n).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3 },
    b: { pieza: uid, punto: mio.id },
    ancla: v3(ancla).map(r4) as Vec3,
  };
  if (tipoUnion === 'bisagra') principal.eje = principal.a.normal!;
  return { ...base, uniones: [principal], controles: controlesDe(pieza, d.categoria), valida: true };
}

/**
 * Encaje a la superficie con el imán de los puntos fijos: cerca de un punto fijo libre de la cara tocada (`IMAN_PUNTO_FIJO_M`) usa ese punto (como F9,
 * `candidataEnPunto`); si no, el punto libre (`candidataEnSuperficie`). Así un bloque sobre la cara de otro bloque cae en su centro, y en una cara
 * esculpida o lejos de los puntos queda donde se toca.
 */
export function encajar(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, sup: SuperficieBajoPuntero, giroGrados = 0, extras?: ExtrasPieza): CandidataEncaje | null {
  const fijo = puntoFijoCercano(grafo, def, sup);
  const p = grafo.piezas.find((x) => x.uid === sup.pieza);
  const dp = p && def(p.tipo);
  const esculpida = !!(p && dp && esculpidaDe(dp, p));
  if (fijo && !esculpida) {
    // Una cara de fábrica: como F9, alineada en los ejes de la pieza (giros de 15°).
    const c = candidataEnPunto(grafo, def, tipo, fijo, giroGrados, extras);
    if (c && c.valida) {
      const n = new Vector3(...sup.normal);
      return { ...c, encaje: { superficie: sup, libre: false, inclinacionGrados: Math.round((Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI * 10) / 10, esculpida } };
    }
  }
  if (fijo && esculpida && fijo.tipos.length) {
    // Una cara esculpida con su punto fijo cerca: la pieza va a ese punto, orientada por la normal de la cara, y se une por el punto del catálogo.
    const enFijo: SuperficieBajoPuntero = { ...sup, punto: v3(fijo.posicion).map(r4) as Vec3 };
    const c = candidataEnSuperficie(grafo, def, tipo, enFijo, giroGrados, extras);
    const u = c?.uniones[0];
    if (c && c.valida && u && fijo.tipos.includes(u.tipo)) {
      const principal: Union = { uid: u.uid, tipo: u.tipo, a: { pieza: sup.pieza, punto: fijo.id }, b: u.b };
      return { ...c, uniones: [principal, ...c.uniones.slice(1)], objetivo: { pieza: sup.pieza, punto: fijo.id }, encaje: { ...c.encaje!, libre: false } };
    }
  }
  return candidataEnSuperficie(grafo, def, tipo, sup, giroGrados, extras);
}

/**
 * BL-T11-DEUDA (`EncajeSuperficie.md` ES5): la superficie de un punto de unión libre (el que eligen [ y ] con el teclado), para que el fantasma se apoye ahí
 * con el encaje y las flechas lo deslicen por esa cara. Pura.
 */
export function superficieDePunto(p: PuntoEnVehiculo): SuperficieBajoPuntero {
  const r = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
  return { pieza: p.pieza, punto: [r(p.posicion.x), r(p.posicion.y), r(p.posicion.z)], normal: [r(p.normal.x), r(p.normal.y), r(p.normal.z)], aproximada: false };
}

/**
 * Desliza el punto por la cara (teclado, `EncajeSuperficie.md` ES5): lo corre `pasoM` en la dirección `dir` (marco del vehículo) proyectada sobre el plano
 * de la cara y vuelve a buscar la superficie justo encima, de frente; si al correrlo se sale de la pieza, null (se queda donde estaba).
 */
export function deslizarSobreCara(grafo: GrafoVehiculo, def: BuscarDef, sup: SuperficieBajoPuntero, dir: Vec3, pasoM = PASO_DESLIZAR_M): SuperficieBajoPuntero | null {
  const n = new Vector3(...sup.normal).normalize();
  const t = new Vector3(...dir);
  t.addScaledVector(n, -t.dot(n));
  if (t.lengthSq() < 1e-10) return null;
  t.normalize();
  const p = new Vector3(...sup.punto).addScaledVector(t, pasoM);
  const desde = p.clone().addScaledVector(n, 0.3);
  const s = superficieBajoRayo({ ...grafo, piezas: grafo.piezas.filter((x) => x.uid === sup.pieza) }, def, { origen: v3(desde), dir: v3(n.clone().negate()) });
  return s;
}
