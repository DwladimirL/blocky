// Nodo `caja-control` (D-98, D-99, F11 · BL-T11-CAJA): deformación de forma libre (free-form deformation, FFD) con una rejilla de puntos de control y
// polinomios de Bernstein (Sederberg y Parry). La caja vive en el marco del vehículo (m); cada punto de una pieza pasa a ese marco, sigue al campo y vuelve
// al marco de la pieza.
// - Con la caja sin tocar, el campo es la identidad (los polinomios de Bernstein reproducen lo lineal): nada se mueve.
// - Fuera de la caja, el campo es el desplazamiento del punto más cercano del borde (continuo en el borde): lo de afuera se traslada sin estirarse.
// - Las piezas que funcionan (rueda, motor, actuador, batería) siguen al campo por su centro, sin deformarse (D-99).
// - Las anclas de las uniones se mueven con el mismo campo; su eje sigue al jacobiano del campo.
// - Aplicar redondea al milímetro y valida cada malla (`validarMalla` con el tope de `PA-21`); si una queda inválida, no se aplica nada y dice cuál y por qué.
// Puro (sin three ni Rapier): se prueba en Node. Los convexos se piden una vez al aplicar, en `src/editor/malla/caja.ts`.
import type { Uid, Vec3 } from '../../../contratos/comunes';
import type { CajaControl, DeformarConCaja, MallaPieza, PiezaEnCaja, ProblemaMalla, ResultadoCaja } from '../../../contratos/malla';
import { MM_POR_M, TOLERANCIA_PLANA_MM, cajaControlBienFormada, codigoDeProblema, indicePuntoCaja, redondearMm, validarMalla } from '../../../contratos/malla';
import type { Union } from '../../../contratos/vehiculo';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { triangularMalla } from '../nucleo/triangular';

/** El aviso de la caja cuando un punto pasó al otro lado de su vecino y la forma se cruza (`CajaControl.md` CC4). */
export const MOTIVO_CAJA_SE_CRUZA = 'No se puede: la forma se cruza consigo misma. El punto pasó al otro lado de su vecino. Vuelve el punto o usa más puntos.';
/** La lectura corta mientras se arrastra un punto plegado (`CajaControl.md` CC4). */
export const LECTURA_CAJA_SE_CRUZA = 'Se cruza: suelta y el punto vuelve';
/** La ayuda que dice que lo que funciona no se deforma (`CajaControl.md` 4). */
export const AYUDA_CAJA_FUNCIONA = 'Lo que funciona (rueda, motor, batería, actuador) se mueve sin deformarse.';

/** Una pieza en la caja; `espejada` (F10, D-92) refleja X en el marco de la pieza, como en `matrizPieza` y los convexos. */
export type PiezaEnCajaPose = PiezaEnCaja & { espejada?: true };

// — Bernstein —

/** Coeficientes binomiales hasta grado 4 (5 puntos por eje). */
const BINOMIOS: readonly (readonly number[])[] = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1]];

/** El polinomio de Bernstein B(i, n)(t) de grado `n` (n + 1 puntos). Pura. */
export function bernstein(n: number, i: number, t: number): number {
  return BINOMIOS[n]![i]! * t ** i * (1 - t) ** (n - i);
}

/** Los n pesos de Bernstein de un eje con n puntos en `t`, escritos en `out`. */
function pesos(n: number, t: number, out: Float64Array): void {
  const g = n - 1;
  const b = BINOMIOS[g]!;
  const u = 1 - t;
  for (let i = 0; i < n; i++) out[i] = b[i]! * t ** i * u ** (g - i);
}

// — El campo —

/**
 * El campo de una caja, listo para evaluar muchos puntos sin volver a armar nada: `desplazar(p, out)` escribe en `out` dónde queda el punto `p` (m, marco
 * del vehículo). Guarda el desplazamiento de cada punto de control respecto de la rejilla sin tocar: la parte lineal sale exacta y lo de afuera se traslada.
 */
export interface CampoCaja {
  readonly caja: CajaControl;
  /** ¿Se movió algún punto? Sin moverse, el campo es la identidad. */
  readonly movida: boolean;
  /** Dónde queda `p` (m). Escribe en `out` y lo devuelve; `out` puede ser `p`. */
  desplazar(p: Vec3, out?: Vec3): Vec3;
  /** El jacobiano del campo en `p` (3 × 3, por filas: ∂salida_f / ∂entrada_c), por diferencias centrales. */
  jacobiano(p: Vec3): number[];
}

/** El campo de una caja bien formada. Pura (copia lo que necesita de la caja). */
export function campoDeCaja(caja: CajaControl): CampoCaja {
  if (!cajaControlBienFormada(caja)) throw new Error('caja de control mal formada');
  const [nx, ny, nz] = caja.puntosPorEje;
  const min = [...caja.minM] as Vec3;
  const lado = [0, 1, 2].map((e) => caja.maxM[e]! - caja.minM[e]!) as Vec3;
  // Desplazamiento de cada punto respecto de su lugar en la rejilla sin tocar.
  const d = new Float64Array(nx * ny * nz * 3);
  let movida = false;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const idx = indicePuntoCaja(i, j, k, caja.puntosPorEje);
        const t = [i / (nx - 1), j / (ny - 1), k / (nz - 1)];
        const p = caja.puntos[idx]!;
        for (let e = 0; e < 3; e++) {
          const v = p[e]! - (min[e]! + t[e]! * lado[e]!);
          d[idx * 3 + e] = v;
          if (Math.abs(v) > 1e-12) movida = true;
        }
      }
  const wx = new Float64Array(nx);
  const wy = new Float64Array(ny);
  const wz = new Float64Array(nz);
  const acota = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const desplazar = (p: Vec3, out: Vec3 = [0, 0, 0]): Vec3 => {
    const x = p[0];
    const y = p[1];
    const z = p[2];
    if (!movida) return ((out[0] = x), (out[1] = y), (out[2] = z), out);
    pesos(nx, acota((x - min[0]) / lado[0]), wx);
    pesos(ny, acota((y - min[1]) / lado[1]), wy);
    pesos(nz, acota((z - min[2]) / lado[2]), wz);
    let dx = 0;
    let dy = 0;
    let dz = 0;
    let idx = 0;
    for (let k = 0; k < nz; k++) {
      const bk = wz[k]!;
      for (let j = 0; j < ny; j++) {
        const bjk = wy[j]! * bk;
        for (let i = 0; i < nx; i++, idx += 3) {
          const w = wx[i]! * bjk;
          dx += w * d[idx]!;
          dy += w * d[idx + 1]!;
          dz += w * d[idx + 2]!;
        }
      }
    }
    out[0] = x + dx;
    out[1] = y + dy;
    out[2] = z + dz;
    return out;
  };
  const h = Math.max(1e-6, Math.min(...lado) * 1e-4);
  const jacobiano = (p: Vec3): number[] => {
    const J = new Array<number>(9).fill(0);
    for (let c = 0; c < 3; c++) {
      const a = [...p] as Vec3;
      const b = [...p] as Vec3;
      a[c] = a[c]! + h;
      b[c] = b[c]! - h;
      const fa = desplazar(a, [0, 0, 0]);
      const fb = desplazar(b, [0, 0, 0]);
      for (let f = 0; f < 3; f++) J[f * 3 + c] = (fa[f]! - fb[f]!) / (2 * h);
    }
    return J;
  };
  return { caja: structuredClone(caja), movida, desplazar, jacobiano };
}

/**
 * ¿Se plegó la caja? Un punto pasó al otro lado de su vecino en alguno de los tres ejes (el tramo entre dos vecinos de la rejilla quedó mirando al revés del
 * eje): el campo da la vuelta y la forma se cruza (`CajaControl.md` CC4). Barato (n³ restas): sirve en cada cuadro del arrastre. Pura.
 */
export function cajaPlegada(caja: CajaControl): boolean {
  const n = caja.puntosPorEje;
  const P = caja.puntos;
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const a = P[indicePuntoCaja(i, j, k, n)]!;
        if (i + 1 < n[0] && P[indicePuntoCaja(i + 1, j, k, n)]![0] - a[0] <= 0) return true;
        if (j + 1 < n[1] && P[indicePuntoCaja(i, j + 1, k, n)]![1] - a[1] <= 0) return true;
        if (k + 1 < n[2] && P[indicePuntoCaja(i, j, k + 1, n)]![2] - a[2] <= 0) return true;
      }
  return false;
}

// — Pose de la pieza (Euler XYZ en grados, como `cuaternionDe` de `src/vehiculo/geometria.ts`) —

/** La matriz de giro (por filas) de unos ángulos de Euler XYZ en grados: R = Rx · Ry · Rz, el orden de three.js `'XYZ'`. Pura. */
export function matrizGiro(rotGrados: Vec3): number[] {
  const [a, b, c] = rotGrados.map((g) => (g * Math.PI) / 180) as Vec3;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [
    cb * cc, -cb * sc, sb,
    ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb,
    sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb,
  ];
}

/** Lleva un punto de la pieza (mm) al marco del vehículo (m). */
function aVehiculo(pMm: Vec3, R: number[], pos: Vec3, sx: number, out: Vec3): Vec3 {
  const x = (sx * pMm[0]) / MM_POR_M;
  const y = pMm[1] / MM_POR_M;
  const z = pMm[2] / MM_POR_M;
  out[0] = R[0]! * x + R[1]! * y + R[2]! * z + pos[0];
  out[1] = R[3]! * x + R[4]! * y + R[5]! * z + pos[1];
  out[2] = R[6]! * x + R[7]! * y + R[8]! * z + pos[2];
  return out;
}

/** Lleva un punto del vehículo (m) al marco de la pieza (mm, decimales): Rᵀ · (p − pos), y X reflejada si la pieza lo está. */
function aPieza(p: Vec3, R: number[], pos: Vec3, sx: number, out: Vec3): Vec3 {
  const x = p[0] - pos[0];
  const y = p[1] - pos[1];
  const z = p[2] - pos[2];
  out[0] = sx * (R[0]! * x + R[3]! * y + R[6]! * z) * MM_POR_M;
  out[1] = (R[1]! * x + R[4]! * y + R[7]! * z) * MM_POR_M;
  out[2] = (R[2]! * x + R[5]! * y + R[8]! * z) * MM_POR_M;
  return out;
}

/** Redondea una posición en m al milímetro (`-0` sale `0`). */
const alMm = (p: Vec3): Vec3 => p.map((x) => Math.round(x * MM_POR_M) / MM_POR_M || 0) as Vec3;

/**
 * Dónde quedan los vértices de una pieza con el campo, en mm decimales y en el marco de la pieza ya movida a `posicionNueva` (sin redondear: la vista previa).
 * Escribe en `out` (3 × vértices) si se da. Pura.
 */
export function verticesDeformados(campo: CampoCaja, pieza: PiezaEnCajaPose, posicionNueva: Vec3, out?: Float64Array): Float64Array {
  const m = pieza.malla!;
  const res = out && out.length >= m.vertices.length * 3 ? out : new Float64Array(m.vertices.length * 3);
  const R = matrizGiro(pieza.rotacion);
  const sx = pieza.espejada ? -1 : 1;
  const w: Vec3 = [0, 0, 0];
  const q: Vec3 = [0, 0, 0];
  for (let i = 0; i < m.vertices.length; i++) {
    const p = m.vertices[i]!.p;
    aVehiculo(p as unknown as Vec3, R, pieza.posicion, sx, w);
    campo.desplazar(w, w);
    aPieza(w, R, posicionNueva, sx, q);
    res[i * 3] = q[0];
    res[i * 3 + 1] = q[1];
    res[i * 3 + 2] = q[2];
  }
  return res;
}

/** Dónde queda el centro de la pieza (m, sin redondear). Pura. */
export function centroDeformado(campo: CampoCaja, pieza: Pick<PiezaEnCaja, 'posicion'>): Vec3 {
  return campo.desplazar([...pieza.posicion] as Vec3, [0, 0, 0]);
}

/** La malla con los vértices dados (mm decimales), redondeados al milímetro. No toca los ids ni las caras; quita los convexos (la forma cambió). Pura. */
export function mallaConVertices(m: MallaPieza, vs: Float64Array): MallaPieza {
  const { convexos: _c, choqueAproximado: _a, ...resto } = m;
  return {
    ...structuredClone(resto),
    vertices: m.vertices.map((v, i) => ({ id: v.id, p: redondearMm([vs[i * 3]!, vs[i * 3 + 1]!, vs[i * 3 + 2]!]) })),
  };
}

/** ¿Quedó la cara fuera de su plano (más de `TOLERANCIA_PLANA_MM`) o sin área? */
function caraTorcida(ps: readonly (readonly number[])[]): boolean {
  if (ps.length === 3) return false;
  const n: [number, number, number] = [0, 0, 0];
  const c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1]! - b[1]!) * (a[2]! + b[2]!);
    n[1] += (a[2]! - b[2]!) * (a[0]! + b[0]!);
    n[2] += (a[0]! - b[0]!) * (a[1]! + b[1]!);
    for (let e = 0; e < 3; e++) c[e] = c[e]! + a[e]! / ps.length;
  }
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  if (l < 1e-9) return true;
  const d = (n[0]! * c[0]! + n[1]! * c[1]! + n[2]! * c[2]!) / l;
  return ps.some((p) => Math.abs((n[0]! * p[0]! + n[1]! * p[1]! + n[2]! * p[2]!) / l - d) > TOLERANCIA_PLANA_MM);
}

/**
 * Las caras de más de tres vértices que la caja torció (fuera de su plano) se parten en triángulos: los de la cara de partida (plana, recorte de orejas de
 * `triangularMalla`), con los vértices ya movidos. El primer triángulo conserva el id de la cara; los demás toman ids nuevos desde `siguienteId`. Los
 * triángulos de la malla no cambian (Σ lados − 2), así que el tope de `PA-21` tampoco. Las caras que siguen planas quedan como estaban. Pura.
 */
export function partirCarasTorcidas(partida: MallaPieza, movida: MallaPieza): MallaPieza {
  const pos = new Map(movida.vertices.map((v) => [v.id, v.p]));
  const original = new Map(partida.vertices.map((v) => [v.id, v]));
  let siguienteId = movida.siguienteId;
  const caras: MallaPieza['caras'] = [];
  for (const c of movida.caras) {
    if (!caraTorcida(c.v.map((i) => pos.get(i)!))) {
      caras.push(c);
      continue;
    }
    const t = triangularMalla({ vertices: c.v.map((i) => original.get(i)!), caras: [c] });
    for (let k = 0; k < t.indices.length; k += 3) caras.push({ id: k === 0 ? c.id : siguienteId++, v: [c.v[t.indices[k]!]!, c.v[t.indices[k + 1]!]!, c.v[t.indices[k + 2]!]!] });
  }
  return { ...movida, caras, siguienteId };
}

/**
 * Aplica la caja (D-99): cada pieza con malla que no funciona se deforma (vértices al mm, caras torcidas partidas en triángulos, validada con `validarMalla` y el tope de `PA-21`); cada pieza sigue
 * al campo por su centro (al mm). Si una malla queda inválida, no se aplica nada: motivo con el nombre del problema y el uid de la pieza. Con la caja
 * plegada y una malla que se cruza o se da vuelta, el motivo es el de `CajaControl.md` CC4. Pura.
 */
export const deformarConCaja: DeformarConCaja = (caja, piezas) => deformarConCajaTope(caja, piezas);

/** `deformarConCaja` con el tope de triángulos que se pida (las pruebas lo bajan). Pura. */
export function deformarConCajaTope(caja: CajaControl, piezas: readonly PiezaEnCajaPose[], topeTriangulos: number = TOPE_TRIANGULOS_MALLA): ResultadoCaja {
  if (!cajaControlBienFormada(caja)) return { ok: false, motivo: 'la caja de control está mal armada' };
  const campo = campoDeCaja(caja);
  const plegada = cajaPlegada(caja);
  const salida: { uid: Uid; malla?: MallaPieza; posicion: Vec3 }[] = [];
  for (const p of piezas) {
    const posicion = alMm(centroDeformado(campo, p));
    if (!p.malla || p.funciona) {
      salida.push({ uid: p.uid, posicion });
      continue;
    }
    const malla = partirCarasTorcidas(p.malla, mallaConVertices(p.malla, verticesDeformados(campo, p, posicion)));
    const v = validarMalla(malla, { topeTriangulos });
    if (!v.ok) return { ok: false, motivo: motivoDeCaja(v.problema, v.motivo, plegada), pieza: p.uid };
    salida.push({ uid: p.uid, malla, posicion });
  }
  return { ok: true, piezas: salida };
}

/** El motivo legible de una malla inválida tras la caja: el de CC4 si la caja está plegada y la forma se cruza o se da vuelta. */
export function motivoDeCaja(problema: ProblemaMalla, motivo: string, plegada: boolean): string {
  if (plegada && (problema === 'cruzada' || problema === 'invertida' || problema === 'noVariedad')) return MOTIVO_CAJA_SE_CRUZA;
  return codigoDeProblema(problema) === 'no-cabe' ? motivo : `No se puede: ${motivo}.`;
}

// — Uniones —

/** El jacobiano por un vector, normalizado (el eje de una bisagra o corredera que sigue al campo). null si se anula. */
function porJacobiano(J: number[], v: Vec3): Vec3 | null {
  const r: Vec3 = [J[0]! * v[0] + J[1]! * v[1] + J[2]! * v[2], J[3]! * v[0] + J[4]! * v[1] + J[5]! * v[2], J[6]! * v[0] + J[7]! * v[1] + J[8]! * v[2]];
  const l = Math.hypot(...r);
  return l > 1e-12 ? [r[0] / l, r[1] / l, r[2] / l] : null;
}

/** La inversa transpuesta del jacobiano por una normal, normalizada (las normales se transforman así). null si el campo se pliega ahí. */
function normalPorJacobiano(J: number[], n: Vec3): Vec3 | null {
  const [a, b, c, d, e, f, g, h, i] = J as [number, number, number, number, number, number, number, number, number];
  // Cofactores = det · (J⁻¹)ᵀ; basta la dirección (con el signo del determinante).
  const C = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
  const det = a * C[0]! + b * C[1]! + c * C[2]!;
  if (!(Math.abs(det) > 1e-12)) return null;
  const s = Math.sign(det);
  return porJacobiano(C.map((x) => x * s), n);
}

/**
 * Las uniones con sus anclas movidas por el mismo campo (D-99): las que tocan alguna pieza de la caja y tienen `ancla`. El `eje` sigue al jacobiano del campo
 * en el ancla; la `normal` de un extremo libre, a su inversa transpuesta (si el campo se pliega ahí, se quita: quien la necesite la mide de nuevo). Las demás
 * uniones salen iguales (copias). Pura.
 */
export function unionesConCaja(caja: CajaControl, uniones: readonly Union[], enCaja: ReadonlySet<Uid>): Union[] {
  const campo = campoDeCaja(caja);
  return uniones.map((u0) => {
    const u = structuredClone(u0);
    if (!campo.movida || u.ancla === undefined || !(enCaja.has(u.a.pieza) || enCaja.has(u.b.pieza))) return u;
    const J = campo.jacobiano(u.ancla);
    u.ancla = alMm(campo.desplazar([...u.ancla] as Vec3, [0, 0, 0]));
    if (u.eje) {
      const e = porJacobiano(J, u.eje);
      if (e) u.eje = e;
    }
    for (const ex of [u.a, u.b]) {
      if (!ex.normal) continue;
      const n = normalPorJacobiano(J, ex.normal);
      if (n) ex.normal = n;
      else delete ex.normal;
    }
    return u;
  });
}
