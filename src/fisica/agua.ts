// Nodo `agua-flotacion` (D-114, D-123): empuje, arrastre y amortiguación del agua sobre cada pieza, por 8 puntos de muestreo.
// Puro: sin Rapier y sin `simulacion.ts`. Entra la pose y la velocidad de cada pieza, el agua del mundo, el oleaje y el tiempo; salen fuerzas y pares por pieza,
// listos para que el cierre (BL-T13-CIERRE-A) los sume a cada cuerpo con `addForce` / `addTorque` (o punto por punto con `addForceAtPoint`).
import type { Vec3 } from '../contratos/comunes';
import type { Oleaje } from '../contratos/clima';
import { componentesOla, OLEAJE_CALMA } from '../contratos/clima';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { ElementoMundo } from '../contratos/mundo';
import { densidadFluido, dentroDeAguaXZ } from '../contratos/mundo';
import type { PiezaColocada } from '../contratos/vehiculo';
import { centroEnvolventeLocal, colliderEscalado, medidasLocales, volumenM3 } from '../vehiculo/geometria';

/** Gravedad por defecto, en m/s² (la de la franja del suelo). */
export const GRAVEDAD_AGUA_MS2 = 9.81;

/**
 * Coeficiente de arrastre de cada celda bajo el agua, sin unidad. Una caja que avanza de cara tiene Cd ≈ 1,05 (Hoerner, «Fluid-Dynamic Drag», cap. 3); se redondea a 1
 * porque las celdas de una misma pieza se tapan unas a otras.
 */
export const CD_AGUA = 1;

/**
 * Amortiguación lineal de lo sumergido, en 1/s: fuerza = − ρ · V sumergido · k · v relativa. Pequeña (estimada, sin fuente): solo para que el cabeceo lento se apague,
 * donde el arrastre cuadrático casi no actúa (va con v²).
 */
export const AMORTIGUACION_LINEAL_AGUA_S = 0.3;

/**
 * Amortiguación angular de lo sumergido, en 1/s: par = − k · ρ · V sumergido · r² · ω, con r² el radio de giro de la caja encogida. Estimada y calibrada con la prueba
 * del barco escorado (D-118: de 20° a menos de 2° en 10 s); sin ella una pieza sola gira en el agua casi sin freno.
 */
export const AMORTIGUACION_ANGULAR_AGUA_S = 1.5;

/** Un cuaternión como el de Rapier (x, y, z, w), unitario. */
export interface Cuat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/**
 * Lo que el agua necesita de una pieza, en su marco local: la caja que la envuelve (`centroLocal` y `medidas`, en m) y su volumen real en m³.
 * Los 8 puntos son los centros de los octantes de esa caja encogida por igual hasta tener el volumen real: cada uno lleva un octavo del volumen.
 */
export interface MuestreoPieza {
  centroLocal: Vec3;
  medidas: Vec3;
  volumenM3: number;
}

/** El muestreo de una pieza del grafo (caja del collider con su escala, centro de la malla y volumen real: malla, forma esculpida o paramétrica). Sin volumen: null. */
export function muestreoDePieza(def: DefinicionPieza, p: PiezaColocada): MuestreoPieza | null {
  const volumen = volumenM3(def, p);
  if (!(volumen > 0) || !Number.isFinite(volumen)) return null;
  const m = medidasLocales(colliderEscalado(def, p));
  if (!(m[0] > 0 && m[1] > 0 && m[2] > 0)) return null;
  return { centroLocal: centroEnvolventeLocal(p), medidas: [m[0], m[1], m[2]], volumenM3: volumen };
}

/** El factor que encoge la caja para que su volumen sea el real (≤ 1 si la pieza llena menos que su caja). Puro. */
export function factorEncogido(m: MuestreoPieza): number {
  const caja = m.medidas[0] * m.medidas[1] * m.medidas[2];
  return Math.cbrt(m.volumenM3 / caja);
}

/** Los 8 puntos de muestreo en el marco local de la pieza, en m: centros de los octantes de la caja encogida. Orden: índice = (+x ? 4 : 0) + (+y ? 2 : 0) + (+z ? 1 : 0). */
export function puntosLocales(m: MuestreoPieza): Vec3[] {
  const s = factorEncogido(m);
  const [hx, hy, hz] = [(m.medidas[0] * s) / 4, (m.medidas[1] * s) / 4, (m.medidas[2] * s) / 4];
  const [cx, cy, cz] = m.centroLocal;
  const r: Vec3[] = [];
  for (let i = 0; i < 8; i++) r.push([cx + (i & 4 ? hx : -hx), cy + (i & 2 ? hy : -hy), cz + (i & 1 ? hz : -hz)]);
  return r;
}

/** Una pieza en el agua, en el marco del mundo. */
export interface PiezaEnAgua {
  uid: string;
  muestreo: MuestreoPieza;
  /** El origen de la pieza en el mundo, en m (donde queda su `posicion` local [0, 0, 0]). */
  posicion: Vec3;
  rotacion: Cuat;
  /** La velocidad del cuerpo que la lleva, en m/s, medida en `centroCuerpo` (Rapier: `linvel` en el centro de masa). */
  velocidadLineal: Vec3;
  /** En rad/s, en el marco del mundo (Rapier: `angvel`). */
  velocidadAngular: Vec3;
  /** El punto donde se mide `velocidadLineal` y sobre el que sale `par`; ausente, `posicion`. */
  centroCuerpo?: Vec3;
}

/** Una fuerza sobre un punto de muestreo, en el marco del mundo. */
export interface FuerzaPunto {
  posicion: Vec3;
  /** En N: empuje + arrastre de ese punto. */
  fuerza: Vec3;
  /** De 0 a 1: cuánto de su celda está bajo la superficie. */
  fraccion: number;
}

/** Lo que el agua hace sobre una pieza en un paso. */
export interface FuerzasAguaPieza {
  uid: string;
  /** Solo los puntos con algo bajo el agua. */
  puntos: FuerzaPunto[];
  /** En N: suma de las fuerzas de los puntos. */
  fuerza: Vec3;
  /** En N·m, sobre `centroCuerpo`: el de las fuerzas de los puntos más la amortiguación angular. Sumado a `fuerza` equivale a aplicar cada punto. */
  par: Vec3;
  /** De 0 a 1: la parte del volumen bajo la superficie. */
  fraccionSumergida: number;
  volumenSumergidoM3: number;
  /** La densidad del agua donde está (la del primer `agua` que la tiene encima), o null si ningún punto cae en agua. */
  densidadFluidoKgM3: number | null;
}

/** El mundo del agua para un paso: los elementos `agua`, el oleaje de la sesión y el tiempo de la prueba. */
export interface MundoAgua {
  aguas: readonly ElementoMundo[];
  /** Ausente: calma. Solo mueve la superficie de las aguas `conOleaje`. */
  oleaje?: Oleaje;
  /** s desde que empezó la prueba (la misma `t` que el sombreador). */
  tiempoS: number;
  gravedadMs2?: number;
}

/** Superficie de un agua precalculada para un paso: las tres ondas en arreglos planos, sin crear objetos por punto. */
interface AguaPaso {
  e: ElementoMundo;
  nivel: number;
  fondo: number;
  densidad: number;
  ondas: Float64Array | null; // [amp, k·dirX, k·dirZ, ω·t − fase, amp·ω] × 3
}

function prepararAguas(m: MundoAgua): AguaPaso[] {
  const r: AguaPaso[] = [];
  const o = m.oleaje ?? OLEAJE_CALMA;
  for (const e of m.aguas) {
    if (e.tipo !== 'agua' || !e.agua) continue;
    let ondas: Float64Array | null = null;
    if (e.agua.conOleaje && o.alturaM !== 0) {
      const cs = componentesOla(o);
      ondas = new Float64Array(cs.length * 5);
      cs.forEach((c, i) => {
        ondas![i * 5] = c.amplitudM;
        ondas![i * 5 + 1] = c.numeroOndaRadM * c.dirX;
        ondas![i * 5 + 2] = c.numeroOndaRadM * c.dirZ;
        ondas![i * 5 + 3] = c.omegaRadS * m.tiempoS - c.faseRad;
        ondas![i * 5 + 4] = c.amplitudM * c.omegaRadS;
      });
    }
    r.push({ e, nivel: e.agua.nivelM, fondo: e.posicion[1] - e.medidas[1] / 2, densidad: densidadFluido(e), ondas });
  }
  return r;
}

/** Altura y velocidad vertical de la superficie en (x, z): la misma suma que `alturaOla` / `velocidadVerticalOla` de `clima.ts`. */
function superficieEn(a: AguaPaso, x: number, z: number, salida: { y: number; vy: number }): void {
  if (!a.ondas) {
    salida.y = a.nivel;
    salida.vy = 0;
    return;
  }
  let h = 0;
  let v = 0;
  const w = a.ondas;
  for (let i = 0; i < w.length; i += 5) {
    const fase = w[i + 1]! * x + w[i + 2]! * z - w[i + 3]!;
    h += w[i]! * Math.sin(fase);
    v -= w[i + 4]! * Math.cos(fase);
  }
  salida.y = a.nivel + h;
  salida.vy = v;
}

function aguaEn(aguas: AguaPaso[], x: number, y: number, z: number): AguaPaso | null {
  for (const a of aguas) if (y >= a.fondo && dentroDeAguaXZ(a.e, x, z)) return a;
  return null;
}

function rotar(q: Cuat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v[2] - q.z * v[1]);
  const ty = 2 * (q.z * v[0] - q.x * v[2]);
  const tz = 2 * (q.x * v[1] - q.y * v[0]);
  return [v[0] + q.w * tx + (q.y * tz - q.z * ty), v[1] + q.w * ty + (q.z * tx - q.x * tz), v[2] + q.w * tz + (q.x * ty - q.y * tx)];
}

/**
 * Las fuerzas del agua sobre cada pieza en un paso (D-114, D-123). Por punto de muestreo:
 * - empuje = ρ · g · (V / 8) · fracción, hacia arriba; la fracción es lineal en la altura de su celda (sin saltos al cruzar la superficie);
 * - arrastre = − fracción · (½ ρ Cd A |v| + ρ (V / 8) k) · v, con v la velocidad del punto menos la del agua (la vertical de la ola) y A = (V / 8)^(2/3);
 * más, por pieza, la amortiguación angular de lo sumergido (`AMORTIGUACION_ANGULAR_AGUA_S`). Una pieza fuera de toda agua sale con todo en 0.
 * Pura; no guarda nada entre pasos.
 */
export function fuerzasAgua(piezas: readonly PiezaEnAgua[], mundo: MundoAgua): FuerzasAguaPieza[] {
  const aguas = prepararAguas(mundo);
  const g = mundo.gravedadMs2 ?? GRAVEDAD_AGUA_MS2;
  const sup = { y: 0, vy: 0 };
  const salida: FuerzasAguaPieza[] = [];
  for (const p of piezas) {
    const m = p.muestreo;
    const s = factorEncogido(m);
    const hx = (m.medidas[0] * s) / 4;
    const hy = (m.medidas[1] * s) / 4;
    const hz = (m.medidas[2] * s) / 4;
    const vCelda = m.volumenM3 / 8;
    const aCelda = Math.cbrt(vCelda) ** 2;
    const q = p.rotacion;
    // Ejes locales en el mundo, escalados a media celda (hx, hy, hz son ya un cuarto de la caja: el centro del octante).
    const ex = rotar(q, [1, 0, 0]);
    const ey = rotar(q, [0, 1, 0]);
    const ez = rotar(q, [0, 0, 1]);
    // Alto en Y del mundo de una celda (cada celda mide 2·hx × 2·hy × 2·hz): para la fracción lineal.
    const altoCelda = 2 * (Math.abs(ex[1]) * hx + Math.abs(ey[1]) * hy + Math.abs(ez[1]) * hz);
    const c = rotar(q, m.centroLocal);
    const cx = p.posicion[0] + c[0];
    const cy = p.posicion[1] + c[1];
    const cz = p.posicion[2] + c[2];
    const ref = p.centroCuerpo ?? p.posicion;
    const w = p.velocidadAngular;
    const puntos: FuerzaPunto[] = [];
    let fx = 0, fy = 0, fz = 0, tx = 0, ty = 0, tz = 0;
    let sumergido = 0;
    let densidad: number | null = null;
    for (let i = 0; i < 8; i++) {
      const sx = i & 4 ? hx : -hx;
      const sy = i & 2 ? hy : -hy;
      const sz = i & 1 ? hz : -hz;
      const px = cx + ex[0] * sx + ey[0] * sy + ez[0] * sz;
      const py = cy + ex[1] * sx + ey[1] * sy + ez[1] * sz;
      const pz = cz + ex[2] * sx + ey[2] * sy + ez[2] * sz;
      const a = aguaEn(aguas, px, py, pz);
      if (!a) continue;
      superficieEn(a, px, pz, sup);
      const fr = Math.min(1, Math.max(0, (sup.y - py) / altoCelda + 0.5));
      if (densidad === null) densidad = a.densidad;
      if (fr <= 0) continue;
      const rho = a.densidad;
      // Velocidad del punto: la del cuerpo en `ref` más ω × r.
      const rx = px - ref[0], ry = py - ref[1], rz = pz - ref[2];
      const vx = p.velocidadLineal[0] + (w[1] * rz - w[2] * ry);
      const vy = p.velocidadLineal[1] + (w[2] * rx - w[0] * rz) - sup.vy;
      const vz = p.velocidadLineal[2] + (w[0] * ry - w[1] * rx);
      const rapidez = Math.hypot(vx, vy, vz);
      const k = fr * (0.5 * rho * CD_AGUA * aCelda * rapidez + rho * vCelda * AMORTIGUACION_LINEAL_AGUA_S);
      const empuje = rho * g * vCelda * fr;
      const f: Vec3 = [-k * vx, empuje - k * vy, -k * vz];
      fx += f[0]; fy += f[1]; fz += f[2];
      tx += ry * f[2] - rz * f[1];
      ty += rz * f[0] - rx * f[2];
      tz += rx * f[1] - ry * f[0];
      sumergido += fr;
      puntos.push({ posicion: [px, py, pz], fuerza: f, fraccion: fr });
    }
    const fraccion = sumergido / 8;
    if (fraccion > 0 && densidad !== null) {
      const r2 = ((2 * hx) ** 2 + (2 * hy) ** 2 + (2 * hz) ** 2) / 3; // (lx² + ly² + lz²) / 12 de la caja encogida (l = 4·h)
      const kAng = AMORTIGUACION_ANGULAR_AGUA_S * densidad * m.volumenM3 * fraccion * r2;
      tx -= kAng * w[0];
      ty -= kAng * w[1];
      tz -= kAng * w[2];
    }
    salida.push({
      uid: p.uid,
      puntos,
      fuerza: [fx, fy, fz],
      par: [tx, ty, tz],
      fraccionSumergida: fraccion,
      volumenSumergidoM3: m.volumenM3 * fraccion,
      densidadFluidoKgM3: densidad,
    });
  }
  return salida;
}

/**
 * La densidad del medio en un punto del mundo, en kg/m³: la del agua si está bajo su superficie (con la ola), si no la del aire que se pase.
 * Para que aletas y cohete lean «aire o agua» (una aleta sumergida es un timón). Pura.
 */
export function densidadMedioEn(punto: Vec3, mundo: MundoAgua, densidadAireKgM3: number): number {
  const aguas = prepararAguas(mundo);
  const a = aguaEn(aguas, punto[0], punto[1], punto[2]);
  if (!a) return densidadAireKgM3;
  const sup = { y: 0, vy: 0 };
  superficieEn(a, punto[0], punto[2], sup);
  return punto[1] < sup.y ? a.densidad : densidadAireKgM3;
}
