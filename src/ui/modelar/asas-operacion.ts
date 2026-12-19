// Modelar de F11 (BL-T11-ASAS): lo puro de las asas N y B (`Gizmo.md` v4, desvío 6 de BL-T11-ARREGLOS) y del cursor del Pincel con teclado (desvío 14,
// BL-P9 `Pinceles.md` PI7). Sin escena: el controlador (`controlador.ts`) da la pieza, la malla y cómo se ven los ejes, y aplica lo que sale de aquí.
import type { Vec3 } from '../../contratos/comunes';
import type { EjeEnPantalla, EjeGizmo, SeleccionSubelemento } from '../../contratos/seleccion';
import { PASO_ASA_OPERACION_MM, PASO_CURSOR_PINCEL_MM } from '../../contratos/seleccion';
import type { IdArista, IdCara, MallaPieza } from '../../contratos/malla';
import { leerIdArista, normalDeCara } from '../../contratos/malla';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { localAVehiculoMm } from '../../editor/malla/pinceles';
import { aristasDeObjetivo, carasDeObjetivo, type OpEnCurso } from './operaciones';

const MM_POR_M = 1000;
const sumar = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const restar = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const escalar = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const largo = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unitario = (a: Vec3): Vec3 | null => {
  const l = largo(a);
  return l < 1e-9 ? null : escalar(a, 1 / l);
};

// — Asas N y B —

/** El campo de la hoja que mueve cada asa, y el sentido: +1 si llevar el asa hacia afuera sube el campo (Extruir, Bisel), −1 si lo baja (Hueco). */
export interface AnclaAsa {
  id: 'asaN' | 'asaB';
  campo: 'largo' | 'hondo' | 'ancho';
  signo: 1 | -1;
  /** Dónde nace el asa (el pivote del gizmo), en m, marco del vehículo. */
  puntoM: Vec3;
  /** Hacia dónde apunta (unitario, marco del vehículo): la normal de la cara, o hacia afuera desde la arista del bisel. */
  direccion: Vec3;
}

function posiciones(m: Pick<MallaPieza, 'vertices'>): Map<number, Vec3> {
  return new Map(m.vertices.map((v) => [v.id, [v.p[0], v.p[1], v.p[2]] as Vec3]));
}

function centroCara(m: Pick<MallaPieza, 'vertices' | 'caras'>, pos: Map<number, Vec3>, id: IdCara): Vec3 | null {
  const c = m.caras.find((x) => x.id === id);
  if (!c || c.v.length === 0) return null;
  let s: Vec3 = [0, 0, 0];
  for (const v of c.v) s = sumar(s, pos.get(v) ?? [0, 0, 0]);
  return escalar(s, 1 / c.v.length);
}

/**
 * Dónde va el asa de la operación abierta y qué campo mueve: con Extruir o Hueco, `asaN` en el centro de las caras por su normal (el promedio, si son varias);
 * con Bisel, `asaB` en el medio de las aristas, hacia afuera (el promedio de las normales de las caras que las tocan). null con otra operación o sin objetivo
 * (los campos y las flechas siguen sirviendo). Pura.
 */
export function anclaAsa(o: OpEnCurso, p: Pick<PiezaColocada, 'posicion' | 'rotacion' | 'espejada'>, malla: MallaPieza, sub: SeleccionSubelemento | null): AnclaAsa | null {
  const pos = posiciones(malla);
  let centroMm: Vec3 | null = null;
  let normal: Vec3 | null = null;
  if (o.op === 'extruir' || o.op === 'hueco') {
    const caras = carasDeObjetivo(o, sub);
    let c: Vec3 = [0, 0, 0];
    let n: Vec3 = [0, 0, 0];
    let k = 0;
    for (const id of caras) {
      const cc = centroCara(malla, pos, id);
      const nn = normalDeCara(malla, id);
      if (!cc || !nn) continue;
      c = sumar(c, cc);
      n = sumar(n, nn);
      k++;
    }
    if (k === 0) return null;
    centroMm = escalar(c, 1 / k);
    normal = unitario(n);
  } else if (o.op === 'bisel') {
    const aristas = aristasDeObjetivo(o, malla, sub);
    let c: Vec3 = [0, 0, 0];
    let n: Vec3 = [0, 0, 0];
    let k = 0;
    for (const a of aristas) {
      const ab = leerIdArista(a as IdArista);
      if (!ab) continue;
      const [ia, ib] = ab;
      const pa = pos.get(ia);
      const pb = pos.get(ib);
      if (!pa || !pb) continue;
      c = sumar(c, escalar(sumar(pa, pb), 0.5));
      // Las caras que tienen esta arista (en cualquier sentido): su normal promedio apunta hacia afuera desde la arista.
      for (const f of malla.caras) {
        const i = f.v.indexOf(ia);
        if (i < 0) continue;
        const sig = f.v[(i + 1) % f.v.length];
        const ant = f.v[(i - 1 + f.v.length) % f.v.length];
        if (sig !== ib && ant !== ib) continue;
        const nn = normalDeCara(malla, f.id);
        if (nn) n = sumar(n, nn);
      }
      k++;
    }
    if (k === 0) return null;
    centroMm = escalar(c, 1 / k);
    normal = unitario(n);
  } else return null;
  if (!centroMm || !normal) return null;
  const puntoVeh = localAVehiculoMm(p, centroMm);
  const dirVeh = unitario(localAVehiculoMm(p, normal, true));
  if (!dirVeh) return null;
  return {
    id: o.op === 'bisel' ? 'asaB' : 'asaN',
    campo: o.op === 'extruir' ? 'largo' : o.op === 'hueco' ? 'hondo' : 'ancho',
    signo: o.op === 'hueco' ? -1 : 1,
    puntoM: escalar(puntoVeh, 1 / MM_POR_M),
    direccion: dirVeh,
  };
}

/** Cómo se ve en pantalla una dirección del vehículo (px por m, y hacia arriba), sumando cómo se ven los tres ejes (lineal cerca del pivote). Pura. */
export function direccionEnPantalla(direccion: Vec3, ejes: Record<EjeGizmo, EjeEnPantalla>): EjeEnPantalla {
  const k = ['x', 'y', 'z'] as const;
  let x = 0;
  let y = 0;
  let prof = 0;
  k.forEach((e, i) => {
    x += direccion[i]! * ejes[e].pantalla[0];
    y += direccion[i]! * ejes[e].pantalla[1];
    prof += direccion[i]! * ejes[e].profundidad;
  });
  return { pantalla: [x, y], profundidad: prof };
}

/**
 * Cuánto avanzó un arrastre del asa a lo largo de su dirección, en mm enteros de `PASO_ASA_OPERACION_MM`: la proyección del recorrido del puntero (px, y hacia
 * abajo) sobre la dirección en pantalla, dividida por los px que mide un metro. 0 si la dirección mira a la cámara. Pura.
 */
export function avanceAsaMm(direccion: Vec3, ejes: Record<EjeGizmo, EjeEnPantalla>, dxPx: number, dyPx: number): number {
  const d = direccionEnPantalla(direccion, ejes);
  const [ex, eyArriba] = d.pantalla;
  const ey = -eyArriba;
  const l2 = ex * ex + ey * ey;
  if (l2 < 1e-9) return 0;
  const m = (dxPx * ex + dyPx * ey) / l2;
  const mm = Math.round((m * MM_POR_M) / PASO_ASA_OPERACION_MM) * PASO_ASA_OPERACION_MM;
  return mm === 0 ? 0 : mm;
}

// — Cursor del Pincel con teclado —

/** El cursor del pincel sobre la superficie de la pieza: punto y normal en mm y unitaria, marco de la pieza. */
export interface CursorPincel {
  puntoMm: Vec3;
  normal: Vec3;
}

/** Los triángulos de la malla (abanico de cada cara), con la normal de su cara. */
function triangulos(m: Pick<MallaPieza, 'vertices' | 'caras'>): { a: Vec3; b: Vec3; c: Vec3; n: Vec3 }[] {
  const pos = posiciones(m);
  const r: { a: Vec3; b: Vec3; c: Vec3; n: Vec3 }[] = [];
  for (const f of m.caras) {
    const n = normalDeCara(m, f.id);
    if (!n || f.v.length < 3) continue;
    const a = pos.get(f.v[0]!)!;
    for (let i = 1; i + 1 < f.v.length; i++) r.push({ a, b: pos.get(f.v[i]!)!, c: pos.get(f.v[i + 1]!)!, n });
  }
  return r;
}

/** El punto más cercano a `p` de un triángulo (Ericson, «Real-Time Collision Detection», 5.1.5). */
function cercanoEnTriangulo(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = restar(b, a);
  const ac = restar(c, a);
  const ap = restar(p, a);
  const d1 = punto(ab, ap);
  const d2 = punto(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = restar(p, b);
  const d3 = punto(ab, bp);
  const d4 = punto(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return sumar(a, escalar(ab, d1 / (d1 - d3)));
  const cp = restar(p, c);
  const d5 = punto(ab, cp);
  const d6 = punto(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return sumar(a, escalar(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return sumar(b, escalar(restar(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return sumar(a, sumar(escalar(ab, vb * den), escalar(ac, vc * den)));
}

/** El punto de la superficie de la malla más cercano a `p` (mm, marco de la pieza), con la normal de su cara. null sin caras. Pura. */
export function puntoEnSuperficie(m: Pick<MallaPieza, 'vertices' | 'caras'>, p: Vec3): CursorPincel | null {
  let mejor: CursorPincel | null = null;
  let mejorD = Infinity;
  for (const t of triangulos(m)) {
    const q = cercanoEnTriangulo(p, t.a, t.b, t.c);
    const d = largo(restar(q, p));
    if (d < mejorD - 1e-9) {
      mejorD = d;
      mejor = { puntoMm: q, normal: t.n };
    }
  }
  return mejor;
}

/**
 * Dónde empieza el cursor: el centro de la cara que más mira hacia `haciaCamara` (marco de la pieza; sin él, hacia arriba), sobre la superficie. Pura.
 */
export function cursorInicial(m: Pick<MallaPieza, 'vertices' | 'caras'>, haciaCamara: Vec3 = [0, 1, 0]): CursorPincel | null {
  const pos = posiciones(m);
  let mejor: { c: Vec3; n: Vec3; s: number } | null = null;
  for (const f of m.caras) {
    const n = normalDeCara(m, f.id);
    const c = centroCara(m, pos, f.id);
    if (!n || !c) continue;
    const s = punto(n, haciaCamara);
    if (!mejor || s > mejor.s + 1e-9) mejor = { c, n, s };
  }
  return mejor ? (puntoEnSuperficie(m, mejor.c) ?? { puntoMm: mejor.c, normal: mejor.n }) : null;
}

/**
 * Una flecha lleva el cursor (`Pinceles.md` PI7): al vértice más cercano en esa dirección (dentro de 45° y a no más de `PASO_CURSOR_PINCEL_MM` × 1,5), o si no
 * hay, `PASO_CURSOR_PINCEL_MM` por el plano de la vista y de vuelta a la superficie. `direccion`: la de la flecha en el marco de la pieza (derecha o arriba de
 * la pantalla). Pura.
 */
export function moverCursorPincel(m: Pick<MallaPieza, 'vertices' | 'caras'>, cursor: CursorPincel, direccion: Vec3, pasoMm = PASO_CURSOR_PINCEL_MM): CursorPincel {
  // La dirección sobre la superficie: sin la parte que va por la normal (así la flecha no hunde el cursor ni lo levanta).
  const enPlano = unitario(restar(direccion, escalar(cursor.normal, punto(direccion, cursor.normal)))) ?? unitario(direccion);
  if (!enPlano) return cursor;
  let vertice: Vec3 | null = null;
  let mejorD = pasoMm * 1.5;
  for (const v of m.vertices) {
    const d = restar(v.p as Vec3, cursor.puntoMm);
    const l = largo(d);
    if (l < 0.5 || l > mejorD) continue;
    if (punto(d, enPlano) / l < Math.SQRT1_2) continue;
    mejorD = l;
    vertice = [v.p[0], v.p[1], v.p[2]];
  }
  const objetivo = vertice ?? sumar(cursor.puntoMm, escalar(enPlano, pasoMm));
  const s = puntoEnSuperficie(m, objetivo);
  if (!s) return cursor;
  // En un vértice, la normal es la de la cara que se cruzó; si el cursor no avanzó (borde de una cara que sigue en otra), se queda el objetivo.
  return s;
}

/** La dirección derecha y arriba de la pantalla sin cámara (Node, pruebas): la vista de ¾ del taller mira el vehículo de frente-izquierda. */
export const DIRECCIONES_VISTA_POR_DEFECTO: { derecha: Vec3; arriba: Vec3 } = { derecha: [-1, 0, 0], arriba: [0, 1, 0] };
