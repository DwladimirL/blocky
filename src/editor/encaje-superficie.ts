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
import { solidoCilindro, triangulos } from '../catalogo/parametricas/csg';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, esculpidaDe, gradosDe, normalizarGrados, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import type { Candidata, ExtrasPieza } from './candidata';
import { candidataEnPunto, cajaParaChoque, chocaConAlguna, controlesDe, puntosLibres, puntosUnionCon, tipoUnionPara } from './candidata';
import { cajasOrientadasSolapan } from '../vehiculo/geometria';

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
 * La malla real de una pieza en el marco del vehículo: los triángulos de su forma esculpida (con los huecos y cortes restados), o los de su caja o su
 * cilindro (una rueda) si no está esculpida. Una forma que no es caja ni cilindro (esfera, ahusado) va con su caja y `aproximada`.
 */
export function mallaDePieza(d: DefinicionPieza, p: PiezaColocada): MallaPieza {
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  let locales: [Vec3, Vec3, Vec3][];
  let aproximada = false;
  const esculpida = esculpidaDe(d, p);
  const c = colliderEscalado(d, p);
  if (esculpida) locales = esculpida.triangulos;
  else if (c.tipo === 'cilindro') locales = triangulos(solidoCilindro([0, 0, 0], c.radio, c.alto, c.eje));
  else if (c.tipo === 'caja') {
    locales = trisCaja(c.medidas);
    // Una caja ahusada se dibuja como tronco: la caja la envuelve.
    aproximada = !!p.parametros?.ahusado;
  } else {
    locales = trisCaja([c.radio * 2, c.radio * 2, c.radio * 2]);
    aproximada = true;
  }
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

/** Möller–Trumbore: la distancia s ≥ 0 del corte del rayo con el triángulo, o null. */
function cortar(origen: Vector3, dir: Vector3, t: TrianguloVehiculo): number | null {
  const e1 = new Vector3().subVectors(t.b, t.a);
  const e2 = new Vector3().subVectors(t.c, t.a);
  const p = new Vector3().crossVectors(dir, e2);
  const det = e1.dot(p);
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const s0 = new Vector3().subVectors(origen, t.a);
  const u = s0.dot(p) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return null;
  const qv = new Vector3().crossVectors(s0, e1);
  const v = dir.dot(qv) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return null;
  const s = e2.dot(qv) * inv;
  return s >= 0 ? s : null;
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
    const m = mallaDePieza(d, p);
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

/** La primera pieza (fuera de `ignorar`) con la que choca la caja de `pieza`, o null. */
function conQueChoca(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, ignorar: ReadonlySet<Uid>): Uid | null {
  const d = def(pieza.tipo);
  if (!d || !chocaConAlguna(grafo, def, pieza, ignorar)) return null;
  const caja = cajaParaChoque(d, pieza);
  for (const otra of grafo.piezas) {
    if (otra.uid === pieza.uid || ignorar.has(otra.uid)) continue;
    const od = def(otra.tipo);
    if (od && cajasOrientadasSolapan(caja, cajaParaChoque(od, otra))) return otra.uid;
  }
  return null;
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
  // La cara de abajo: el punto cuya normal local mira más hacia −Y.
  const mio = [...propios].sort((a, b) => a.normal[1] - b.normal[1])[0]!;
  const n = new Vector3(...sup.normal).normalize();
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
  // La pieza tocada no cuenta para el choque si está esculpida: su caja no es su forma y la pieza se apoya en su cara real, por fuera.
  const otra = conQueChoca(grafo, def, pieza, esculpida ? new Set([sup.pieza]) : new Set());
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
