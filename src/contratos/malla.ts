// Contrato del nodo `malla-editable` (D-95, D-100, D-101) y firmas de `operaciones-malla` (D-97), `caja-control` (D-99) y `pinceles-esculpido` (D-100).
// F11, BL-T11-CONTRATOS. Solo tipos, constantes y funciones puras: las operaciones, los convexos y la interfaz los escriben MALLA, CSG, OPS y los nodos de deformar.
//
// Una pieza pasa a malla solo cuando se le aplica una operación de F11 (con aviso; deshacer la devuelve). La malla vive en `PiezaColocada.malla` (campo
// opcional: un plano de F10 o de antes carga igual) y viaja en el plano. Vértices en milímetros enteros, en el marco de la pieza (X a la izquierda, Y arriba,
// Z adelante, centro de la pieza en 0): las booleanas son exactas y repetibles y todo queda «al milímetro».
import type { DefinicionPieza } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { PiezaColocada } from './vehiculo';

// — Unidades y límites —

/** Milímetros por metro: la malla guarda mm enteros; la pose de la pieza (`PiezaColocada.posicion`) sigue en m. */
export const MM_POR_M = 1000;

/** Versión de la forma de `MallaPieza`. Sube solo si cambia el significado de un campo; los campos nuevos se suman opcionales. */
export const VERSION_MALLA = 1;

/** Ninguna coordenada de un vértice pasa de ±100 m (100 000 mm) en el marco de la pieza: un número más grande es un plano roto, no una pieza. */
export const COORDENADA_MAX_MM = 100_000;

/** Cuánto puede salirse un vértice del plano de su cara (mm) y la cara seguir siendo plana: al redondear al mm, una cara inclinada se desvía hasta √3/2 mm. */
export const TOLERANCIA_PLANA_MM = 1;

/** Volumen mínimo de una malla válida, en mm³: menos es «volumen cero» (una lámina, todo en un plano). */
export const VOLUMEN_MIN_MM3 = 1;

/** Lado de la celda de la grilla espacial por defecto, en mm (la busca del pincel, D-100). */
export const CELDA_GRILLA_MALLA_MM = 50;

// — La malla —

/** Id estable de un vértice dentro de su malla: entero ≥ 0, nunca se reusa (las operaciones toman los nuevos desde `siguienteId`). */
export type IdVertice = number;
/** Id estable de una cara dentro de su malla: entero ≥ 0, del mismo contador que los vértices. */
export type IdCara = number;
/** Id de una arista: los ids de sus dos vértices, el menor primero, con guion («3-12»). Estable mientras lo sean sus vértices (`idArista`). */
export type IdArista = `${number}-${number}`;

/** Un punto en milímetros enteros, en el marco de la pieza. */
export type VerticeMm = [number, number, number];

export interface VerticeMalla {
  id: IdVertice;
  /** Posición en mm enteros, marco de la pieza. */
  p: VerticeMm;
}

/**
 * Una cara: polígono plano (convexo o no, sin agujeros) dado por los ids de sus vértices, en orden antihorario visto desde fuera de la pieza (la normal sale
 * por la regla de la mano derecha). Tres o más vértices, sin repetir.
 */
export interface CaraMalla {
  id: IdCara;
  v: IdVertice[];
}

/**
 * La forma de una pieza modelada al milímetro (D-95): una malla cerrada de caras planas. Masa y volumen salen de ella con la densidad del material de la pieza
 * (`volumenMallaM3`, `masaMallaKg`); la física, de sus convexos. Cabe en el plano como `PiezaColocada.malla`.
 */
export interface MallaPieza {
  version: typeof VERSION_MALLA;
  vertices: VerticeMalla[];
  caras: CaraMalla[];
  /** El próximo id libre (mayor que todos los de vértices y caras). Las operaciones lo suben; así un id quitado no vuelve con otro significado (D-101). */
  siguienteId: number;
  /**
   * Descomposición en convexos para la física (`ColliderDesc.convexDecomposition` de Rapier, VHACD, RD-58), calculada en el taller al soltar y guardada con
   * la pieza: cada convexo es una nube de puntos en mm enteros, marco de la pieza. Ausente: aún no se calcularon y quien la arma la pide.
   */
  convexos?: VerticeMm[][];
  /**
   * Los convexos pasaban el tope (`PA-21`): el panel dice «choque aproximado». Con un solo convexo, choca con su envoltura (el casco); con varios, conserva
   * el hueco de su último vaciado o giro y no cuenta algún dibujo hecho después (F23, BL-T23-ARREGLOS). Solo vale `true`.
   */
  choqueAproximado?: true;
}

/** Una arista de la malla: sus dos vértices (`a` < `b`) y las caras que la comparten (dos en una malla cerrada). */
export interface AristaMalla {
  id: IdArista;
  a: IdVertice;
  b: IdVertice;
  caras: IdCara[];
}

/** El id de la arista entre dos vértices, el menor primero. Pura. */
export function idArista(a: IdVertice, b: IdVertice): IdArista {
  return (a < b ? `${a}-${b}` : `${b}-${a}`) as IdArista;
}

const ARISTA = /^(\d+)-(\d+)$/;

/** Los dos vértices de un id de arista (`a` < `b`), o null si el texto no es un id de arista. Pura. */
export function leerIdArista(id: string): [IdVertice, IdVertice] | null {
  const m = ARISTA.exec(id);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return Number.isSafeInteger(a) && Number.isSafeInteger(b) && a < b ? [a, b] : null;
}

// — Forma y validación —

const esEnteroNoNeg = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const esMm = (x: unknown): x is VerticeMm =>
  Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= COORDENADA_MAX_MM);

/**
 * ¿Tiene `x` la forma de una `MallaPieza`? Barato (lo usa la lectura del plano): versión, vértices en mm enteros dentro de `COORDENADA_MAX_MM`, ids enteros
 * únicos entre vértices y caras, caras de 3 o más vértices que existen y no se repiten, `siguienteId` mayor que todos, convexos de 4 o más puntos en mm.
 * No mira si es cerrada, plana o sin cruces: eso es `validarMalla`. Pura.
 */
export function mallaBienFormada(x: unknown): x is MallaPieza {
  if (!x || typeof x !== 'object') return false;
  const m = x as Partial<MallaPieza>;
  if (m.version !== VERSION_MALLA || !Array.isArray(m.vertices) || !Array.isArray(m.caras) || !esEnteroNoNeg(m.siguienteId)) return false;
  const ids = new Set<number>();
  const verts = new Set<number>();
  for (const v of m.vertices) {
    if (!v || typeof v !== 'object' || !esEnteroNoNeg(v.id) || !esMm(v.p) || ids.has(v.id)) return false;
    ids.add(v.id);
    verts.add(v.id);
  }
  for (const c of m.caras) {
    if (!c || typeof c !== 'object' || !esEnteroNoNeg(c.id) || ids.has(c.id) || !Array.isArray(c.v) || c.v.length < 3) return false;
    if (!c.v.every((i) => esEnteroNoNeg(i) && verts.has(i)) || new Set(c.v).size !== c.v.length) return false;
    ids.add(c.id);
  }
  for (const i of ids) if (i >= m.siguienteId) return false;
  if (m.convexos !== undefined && !(Array.isArray(m.convexos) && m.convexos.every((c) => Array.isArray(c) && c.length >= 4 && c.every(esMm)))) return false;
  if (m.choqueAproximado !== undefined && (m.choqueAproximado as unknown) !== true) return false;
  return true;
}

/**
 * Por qué una malla no vale (criterio 12 de F11, `malla-editable` § Fallos): `forma` (no es una malla o tiene vértices sueltos), `tope` (más triángulos que
 * el tope pedido, `PA-21`), `abierta` (una arista con una sola cara: un agujero), `noVariedad` (una arista con tres o más caras, o dos caras vecinas con
 * sentidos opuestos), `noPlana` (una cara que no está en un plano o sin área), `partida` (dos o más trozos sueltos), `volumenCero`, `invertida` (las caras
 * miran hacia adentro) y `cruzada` (una arista atraviesa una cara que no es suya).
 */
export type ProblemaMalla = 'forma' | 'tope' | 'abierta' | 'noVariedad' | 'noPlana' | 'partida' | 'volumenCero' | 'invertida' | 'cruzada';

export type ResultadoValidacion = { ok: true; volumenMm3: number; triangulos: number } | { ok: false; problema: ProblemaMalla; motivo: string };

/** Los motivos legibles de cada problema (lo que dice el aviso; la pieza queda como estaba). `tope` y `partida` llevan su cifra en `validarMalla`. */
export const MOTIVOS_MALLA: Record<ProblemaMalla, string> = {
  forma: 'la forma no es una malla de caras válida',
  tope: 'tiene más triángulos de los que aguanta una pieza',
  abierta: 'la malla quedó abierta: le falta una cara',
  noVariedad: 'una arista quedó compartida por más de dos caras o con caras al revés',
  noPlana: 'una cara quedó torcida o sin área',
  partida: 'la pieza quedó partida en trozos sueltos',
  volumenCero: 'la pieza quedó sin volumen',
  invertida: 'las caras quedaron mirando hacia adentro',
  cruzada: 'la malla se cruza consigo misma',
};

/**
 * BL-T11-NUCLEO2: el motivo de `partida` cuando uno de los trozos es una cavidad cerrada (sus caras miran hacia adentro: un hueco ciego que no toca ninguna
 * cara de la pieza). El problema sigue siendo `partida`; solo cambia lo que dice el aviso.
 */
export const MOTIVO_HUECO_ENCERRADO = 'el hueco quedaría encerrado dentro de la pieza';

/** El motivo de una booleana que deja la pieza en dos trozos (criterio 13). */
export const MOTIVO_PARTE_EN_DOS = 'la resta parte la pieza en dos';

const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** La normal de Newell de un polígono (largo = 2 × área). Vale para polígonos no convexos. */
function newell(ps: readonly Vec3[]): Vec3 {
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

/** Posiciones de los vértices por id. */
function posiciones(m: Pick<MallaPieza, 'vertices'>): Map<IdVertice, Vec3> {
  return new Map(m.vertices.map((v) => [v.id, v.p]));
}

/** Los triángulos que da la malla al dibujarla o a la física: Σ (lados − 2) por cara. Pura. */
export function triangulosDeMalla(m: Pick<MallaPieza, 'caras'>): number {
  return m.caras.reduce((s, c) => s + c.v.length - 2, 0);
}

/**
 * Volumen encerrado, en mm³ (teorema de la divergencia con la normal de Newell de cada cara: no necesita triangular). Positivo si las caras miran hacia
 * afuera. Pura.
 */
export function volumenMallaMm3(m: Pick<MallaPieza, 'vertices' | 'caras'>): number {
  const pos = posiciones(m);
  let v6 = 0;
  for (const c of m.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    v6 += punto(ps[0]!, newell(ps));
  }
  return v6 / 6;
}

/**
 * BL-T11-NUCLEO2: el centroide del volumen encerrado (centro de masa con densidad pareja), en mm del marco de la pieza: suma de los tetraedros desde el
 * origen con cada cara en abanico (con signo, así sirve para caras no convexas). null si la malla no encierra volumen. Pura.
 */
export function centroideMallaMm(m: Pick<MallaPieza, 'vertices' | 'caras'>): Vec3 | null {
  const pos = posiciones(m);
  let v6 = 0;
  const c: Vec3 = [0, 0, 0];
  for (const cara of m.caras) {
    const a = pos.get(cara.v[0]!)!;
    for (let k = 1; k < cara.v.length - 1; k++) {
      const b = pos.get(cara.v[k]!)!;
      const d = pos.get(cara.v[k + 1]!)!;
      const vol = punto(a, [b[1] * d[2] - b[2] * d[1], b[2] * d[0] - b[0] * d[2], b[0] * d[1] - b[1] * d[0]]);
      v6 += vol;
      for (let e = 0; e < 3; e++) c[e] = c[e]! + (vol * (a[e]! + b[e]! + d[e]!)) / 4;
    }
  }
  if (Math.abs(v6) < 1e-9) return null;
  return [c[0] / v6, c[1] / v6, c[2] / v6];
}

/** Volumen en m³. Pura. */
export function volumenMallaM3(m: Pick<MallaPieza, 'vertices' | 'caras'>): number {
  return volumenMallaMm3(m) / MM_POR_M ** 3;
}

/** Masa en kg con la densidad del material de la pieza (kg/m³). Sube con el volumen y con la densidad. Pura. */
export function masaMallaKg(m: Pick<MallaPieza, 'vertices' | 'caras'>, densidadKgM3: number): number {
  return Math.abs(volumenMallaM3(m)) * densidadKgM3;
}

/** La caja alineada de la malla en mm, marco de la pieza (la usa la caja de control, D-99). null si no tiene vértices. Pura. */
export function cajaDeMalla(m: Pick<MallaPieza, 'vertices'>): { min: VerticeMm; max: VerticeMm } | null {
  if (m.vertices.length === 0) return null;
  const min: VerticeMm = [Infinity, Infinity, Infinity];
  const max: VerticeMm = [-Infinity, -Infinity, -Infinity];
  for (const { p } of m.vertices) for (let i = 0; i < 3; i++) (min[i] = Math.min(min[i]!, p[i]!), max[i] = Math.max(max[i]!, p[i]!));
  return { min, max };
}

/** Todas las aristas de la malla, ordenadas por id, con las caras que las comparten. Pura. */
export function aristasDeMalla(m: Pick<MallaPieza, 'caras'>): AristaMalla[] {
  const porId = new Map<IdArista, AristaMalla>();
  for (const c of m.caras) {
    for (let i = 0; i < c.v.length; i++) {
      const a = c.v[i]!;
      const b = c.v[(i + 1) % c.v.length]!;
      const id = idArista(a, b);
      let ar = porId.get(id);
      if (!ar) porId.set(id, (ar = { id, a: Math.min(a, b), b: Math.max(a, b), caras: [] }));
      ar.caras.push(c.id);
    }
  }
  return [...porId.values()].sort((x, y) => x.a - y.a || x.b - y.b);
}

/**
 * Valida una malla (criterio 12): forma, tope de triángulos (si se pide, `PA-21`), cerrada y variedad (cada arista con exactamente dos caras que la recorren
 * en sentidos opuestos), caras planas dentro de `TOLERANCIA_PLANA_MM` y con área, un solo trozo, volumen de al menos `VOLUMEN_MIN_MM3` mirando hacia afuera
 * y sin cruces (ninguna arista atraviesa una cara que no la toca; dos caras coplanares que se solapan no se detectan). Devuelve el primer problema, en ese
 * orden, con su motivo legible; con `ok`, el volumen y los triángulos. Costo: casi lineal; los cruces se buscan con una grilla espacial de cajas (BL-T11-T3-CIERRE). Pura.
 */
export function validarMalla(x: unknown, opciones: { topeTriangulos?: number } = {}): ResultadoValidacion {
  const falla = (problema: ProblemaMalla, motivo = MOTIVOS_MALLA[problema]): ResultadoValidacion => ({ ok: false, problema, motivo });
  if (!mallaBienFormada(x)) return falla('forma');
  const m = x;
  const usados = new Set(m.caras.flatMap((c) => c.v));
  if (m.vertices.some((v) => !usados.has(v.id))) return falla('forma', 'la malla tiene vértices sueltos, fuera de toda cara');
  const triangulos = triangulosDeMalla(m);
  if (opciones.topeTriangulos !== undefined && triangulos > opciones.topeTriangulos) {
    return falla('tope', `${MOTIVOS_MALLA.tope}: ${triangulos} triángulos, el tope es ${opciones.topeTriangulos}`);
  }

  // Cerrada y variedad: cada arista dirigida una sola vez y su inversa también una sola vez. BL-VR-46: con el lugar de cada vértice en vez de su id, la arista cabe en un número y no hay
  // que armar textos. Si hay varias mal, se dice la primera por id, como en `aristasDeMalla`.
  const nv = m.vertices.length;
  const lugar = new Map<IdVertice, number>();
  m.vertices.forEach((v, i) => lugar.set(v.id, i));
  const lados = m.caras.map((c) => c.v.map((i) => lugar.get(i)!));
  const aristas = new Map<number, { a: number; b: number; ida: number; vuelta: number }>();
  for (const l of lados)
    for (let i = 0; i < l.length; i++) {
      const p = l[i]!;
      const q = l[i + 1 === l.length ? 0 : i + 1]!;
      const alDerecho = m.vertices[p]!.id < m.vertices[q]!.id;
      const [x, y] = alDerecho ? [p, q] : [q, p];
      const k = x * nv + y;
      let ar = aristas.get(k);
      if (!ar) aristas.set(k, (ar = { a: x, b: y, ida: 0, vuelta: 0 }));
      if (alDerecho) ar.ida++;
      else ar.vuelta++;
    }
  let mala: { a: number; b: number; ida: number; vuelta: number } | null = null;
  const id = (i: number) => m.vertices[i]!.id;
  for (const ar of aristas.values()) {
    if (ar.ida === 1 && ar.vuelta === 1) continue;
    if (!mala || (id(ar.a) - id(mala.a) || id(ar.b) - id(mala.b)) < 0) mala = ar;
  }
  if (mala) return falla(mala.ida + mala.vuelta === 1 ? 'abierta' : 'noVariedad');

  // Caras planas y con área.
  const pos = posiciones(m);
  const planos = new Map<IdCara, { n: Vec3; d: number; ps: Vec3[] }>();
  for (const c of m.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    const nw = newell(ps);
    const largo = Math.hypot(...nw);
    if (largo < 1e-9) return falla('noPlana');
    const n: Vec3 = [nw[0] / largo, nw[1] / largo, nw[2] / largo];
    const centro: Vec3 = [0, 0, 0];
    for (const p of ps) for (let k = 0; k < 3; k++) centro[k]! += p[k]!;
    for (let k = 0; k < 3; k++) centro[k]! /= ps.length;
    const d = punto(n, centro);
    if (ps.some((p) => Math.abs(punto(n, p) - d) > TOLERANCIA_PLANA_MM)) return falla('noPlana');
    planos.set(c.id, { n, d, ps });
  }

  // Un solo trozo: caras unidas por vértices compartidos.
  const padre = new Map<number, number>();
  const raiz = (i: number): number => {
    let r = i;
    while (padre.get(r) !== r) r = padre.get(r)!;
    padre.set(i, r);
    return r;
  };
  for (const v of m.vertices) padre.set(v.id, v.id);
  for (const c of m.caras) for (const i of c.v) padre.set(raiz(i), raiz(c.v[0]!));
  const trozos = new Set(m.vertices.map((v) => raiz(v.id))).size;
  if (trozos > 1) {
    // BL-T11-NUCLEO2: un trozo con volumen negativo es una cavidad cerrada (sus caras miran hacia adentro), no un trozo suelto.
    const porTrozo = new Map<number, number>();
    for (const c of m.caras) {
      const ps = c.v.map((i) => pos.get(i)!);
      const r = raiz(c.v[0]!);
      porTrozo.set(r, (porTrozo.get(r) ?? 0) + punto(ps[0]!, newell(ps)));
    }
    if ([...porTrozo.values()].some((v6) => v6 < 0)) return falla('partida', MOTIVO_HUECO_ENCERRADO);
    return falla('partida', `${MOTIVOS_MALLA.partida} (${trozos})`);
  }

  const volumenMm3 = volumenMallaMm3(m);
  if (Math.abs(volumenMm3) < VOLUMEN_MIN_MM3) return falla('volumenCero');
  if (volumenMm3 < 0) return falla('invertida');

  // Cruces: una arista que atraviesa (estrictamente) una cara que no contiene ninguno de sus extremos. BL-T11-T3-CIERRE: los pares arista × cara salen de
  // una grilla espacial de cajas (`algunParPorGrilla`): solo se prueban los que comparten una celda, que son todos los que tienen las cajas solapadas (lo mismo
  // que el descarte por caja de antes, sin recorrer aristas × caras).
  const cajasCara: [Vec3, Vec3][] = [];
  const planoDe = m.caras.map((c) => {
    const pl = planos.get(c.id)!;
    cajasCara.push(cajaDePuntos(pl.ps));
    return pl;
  });
  const listaAristas = [...aristas.values()];
  const cajasArista = listaAristas.map((ar) => cajaDePuntos([m.vertices[ar.a]!.p, m.vertices[ar.b]!.p]));
  const cruza = (ia: number, ic: number): boolean => {
    const ar = listaAristas[ia]!;
    const pl = planoDe[ic]!;
    const p0 = m.vertices[ar.a]!.p;
    const p1 = m.vertices[ar.b]!.p;
    const d0 = punto(pl.n, p0) - pl.d;
    const d1 = punto(pl.n, p1) - pl.d;
    if (!(d0 * d1 < 0) || lados[ic]!.includes(ar.a) || lados[ic]!.includes(ar.b)) return false;
    const t = d0 / (d0 - d1);
    const q: Vec3 = [p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]), p0[2] + t * (p1[2] - p0[2])];
    return dentroDePoligono(q, pl.ps, pl.n);
  };
  // Una cara plana en X, Y o Z solo la atraviesa una arista que avanza en ese eje: las que van dentro del mismo plano (casi todas las de una cara partida por dibujos) no se miran con ella.
  for (let eje = 0; eje < 4; eje++) {
    const caras = cajasCara.flatMap(([lo, hi], i) => ((eje < 3 ? lo[eje] === hi[eje] && !planaAntes(lo, hi, eje) : !planaAntes(lo, hi, 3)) ? [i] : []));
    const cruzan = cajasArista.flatMap(([lo, hi], i) => (eje === 3 || lo[eje] !== hi[eje] ? [i] : []));
    if (algunParPorGrilla(cruzan.map((i) => cajasArista[i]!), caras.map((i) => cajasCara[i]!), (i, j) => cruza(cruzan[i]!, caras[j]!))) return falla('cruzada');
  }
  return { ok: true, volumenMm3, triangulos };
}

/** ¿Es plana la caja en un eje anterior a `eje`? Una cara con área lo es en uno como mucho; así cada una va a un solo grupo. */
const planaAntes = (lo: Vec3, hi: Vec3, eje: number): boolean => (eje > 0 && lo[0] === hi[0]) || (eje > 1 && lo[1] === hi[1]) || (eje > 2 && lo[2] === hi[2]);

/** La caja alineada de unos puntos: [mínimo, máximo]. */
function cajaDePuntos(ps: readonly Vec3[]): [Vec3, Vec3] {
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of ps) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, p[k]!), hi[k] = Math.max(hi[k]!, p[k]!));
  return [lo, hi];
}

/**
 * ¿Cumple `prueba` algún par (i de `a`, j de `b`) cuyas cajas se solapan o se tocan? Los busca, sin repetir, con una grilla espacial uniforme (celdas cúbicas del tamaño medio de las
 * cajas de `b`, nunca menos de 1 mm): cada caja se anota en las celdas que cubre y solo se emparejan las que comparten celda. Dos cajas que se solapan (aunque sea en un borde) siempre
 * comparten una celda, así que no se pierde ningún par del descarte por caja. Costo ~ lineal en las cajas cuando son de tamaño parecido (una malla subdividida); una caja muy larga cubre
 * más celdas, con un tope de celdas por caja: por encima, va a una lista que se prueba contra todo. BL-VR-46: celdas numeradas desde la esquina de `b` y sin guardar los pares.
 */
function algunParPorGrilla(a: readonly [Vec3, Vec3][], b: readonly [Vec3, Vec3][], prueba: (i: number, j: number) => boolean): boolean {
  if (a.length === 0 || b.length === 0) return false;
  let suma = 0;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const [lo, hi] of b) {
    suma += Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    for (let k = 0; k < 3; k++) (min[k] = Math.min(min[k]!, lo[k]!)), (max[k] = Math.max(max[k]!, hi[k]!));
  }
  const celda = Math.max(1, suma / b.length);
  const MAX_CELDAS = 512;
  const de = (x: number, k: number) => Math.floor((x - min[k]!) / celda);
  const [nx, ny, nz] = [de(max[0], 0) + 1, de(max[1], 1) + 1, de(max[2], 2) + 1];
  const grilla = new Map<number, number[]>();
  const grandesB: number[] = [];
  b.forEach(([lo, hi], j) => {
    const [x0, y0, z0, x1, y1, z1] = [de(lo[0], 0), de(lo[1], 1), de(lo[2], 2), de(hi[0], 0), de(hi[1], 1), de(hi[2], 2)];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > MAX_CELDAS) return void grandesB.push(j);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const k = x + nx * (y + ny * z);
          const l = grilla.get(k);
          if (l) l.push(j);
          else grilla.set(k, [j]);
        }
  });
  /** La última `i` que probó cada `j`: así un par que comparte varias celdas se mira una vez. */
  const visto = new Int32Array(b.length).fill(-1);
  const cajas = new Float64Array(6 * b.length);
  b.forEach(([lo, hi], j) => (cajas.set(lo, 6 * j), cajas.set(hi, 6 * j + 3)));
  for (let i = 0; i < a.length; i++) {
    const [lo, hi] = a[i]!;
    const probar = (j: number): boolean => {
      if (visto[j] === i) return false;
      visto[j] = i;
      const o = 6 * j;
      if (hi[0] < cajas[o]! || lo[0] > cajas[o + 3]! || hi[1] < cajas[o + 1]! || lo[1] > cajas[o + 4]! || hi[2] < cajas[o + 2]! || lo[2] > cajas[o + 5]!) return false;
      return prueba(i, j);
    };
    // Fuera de la caja de `b` no hay nada anotado.
    const [x0, y0, z0] = [Math.max(0, de(lo[0], 0)), Math.max(0, de(lo[1], 1)), Math.max(0, de(lo[2], 2))];
    const [x1, y1, z1] = [Math.min(nx - 1, de(hi[0], 0)), Math.min(ny - 1, de(hi[1], 1)), Math.min(nz - 1, de(hi[2], 2))];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > MAX_CELDAS) {
      for (let j = 0; j < b.length; j++) if (probar(j)) return true;
      continue;
    }
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const l = grilla.get(x + nx * (y + ny * z));
          if (l) for (const j of l) if (probar(j)) return true;
        }
    for (const j of grandesB) if (probar(j)) return true;
  }
  return false;
}

/** ¿Está `q` (en el plano del polígono) estrictamente dentro de él? Proyecta al plano del eje dominante de la normal y cuenta cruces. */
function dentroDePoligono(q: Vec3, ps: readonly Vec3[], n: Vec3): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  let dentro = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i]!;
    const b = ps[j]!;
    if (a[w]! > q[w]! !== b[w]! > q[w]! && q[u]! < ((b[u]! - a[u]!) * (q[w]! - a[w]!)) / (b[w]! - a[w]!) + a[u]!) dentro = !dentro;
  }
  return dentro;
}

/** ¿Tiene la pieza su forma como malla (F11)? Pura. */
export function tieneMalla(p: Pick<PiezaColocada, 'malla'>): boolean {
  return p.malla !== undefined;
}

/** La normal unitaria de una cara (hacia afuera), o null si la cara no existe o no tiene área. Pura. */
export function normalDeCara(m: Pick<MallaPieza, 'vertices' | 'caras'>, cara: IdCara): Vec3 | null {
  const c = m.caras.find((x) => x.id === cara);
  if (!c) return null;
  const pos = posiciones(m);
  const n = newell(c.v.map((i) => pos.get(i)!));
  const l = Math.hypot(...n);
  return l < 1e-9 ? null : [n[0] / l || 0, n[1] / l || 0, n[2] / l || 0];
}

/**
 * El nombre legible de una cara para la placa (BL-P9 `Seleccion.md` v4: «Cara de arriba · Bloque»), por hacia dónde mira en el marco de la pieza: arriba, abajo,
 * adelante (+Z), atrás, izquierda (+X), derecha; «Cara» si no mira a ninguno con claridad (más de ~25° de todos). Pura.
 */
export function nombreDeCara(m: Pick<MallaPieza, 'vertices' | 'caras'>, cara: IdCara): string {
  const n = normalDeCara(m, cara);
  if (!n) return 'Cara';
  const nombres: [number, string, string][] = [
    [0, 'Cara izquierda', 'Cara derecha'],
    [1, 'Cara de arriba', 'Cara de abajo'],
    [2, 'Cara de adelante', 'Cara de atrás'],
  ];
  for (const [eje, mas, menos] of nombres) if (Math.abs(n[eje]!) >= 0.9) return n[eje]! > 0 ? mas : menos;
  return 'Cara';
}

// — Lo que leen la selección y las deformaciones (hallazgo 1 de BL-ARQ11: D-100, D-101) —

/** Vecindad de la malla: quién toca a quién. Listas ordenadas por id. */
export interface VecindadMalla {
  /** Los vértices unidos a cada vértice por una arista (suavizar promedia estos, D-100). */
  vecinosDeVertice: ReadonlyMap<IdVertice, readonly IdVertice[]>;
  /** Las caras que tocan cada vértice (para su normal y para la selección). */
  carasDeVertice: ReadonlyMap<IdVertice, readonly IdCara[]>;
  /** Las caras que comparten cada arista (dos en una malla cerrada; bucle de aristas y bisel). */
  carasDeArista: ReadonlyMap<IdArista, readonly IdCara[]>;
  /** Las aristas de cada cara, en el orden de sus vértices. */
  aristasDeCara: ReadonlyMap<IdCara, readonly IdArista[]>;
}

/** La vecindad de una malla. Pura. */
export function vecindadDeMalla(m: Pick<MallaPieza, 'vertices' | 'caras'>): VecindadMalla {
  const vecinos = new Map<IdVertice, Set<IdVertice>>(m.vertices.map((v) => [v.id, new Set()]));
  const carasV = new Map<IdVertice, Set<IdCara>>(m.vertices.map((v) => [v.id, new Set()]));
  const carasA = new Map<IdArista, IdCara[]>();
  const aristasC = new Map<IdCara, IdArista[]>();
  for (const c of m.caras) {
    const lista: IdArista[] = [];
    for (let i = 0; i < c.v.length; i++) {
      const a = c.v[i]!;
      const b = c.v[(i + 1) % c.v.length]!;
      vecinos.get(a)?.add(b);
      vecinos.get(b)?.add(a);
      carasV.get(a)?.add(c.id);
      const id = idArista(a, b);
      lista.push(id);
      const cs = carasA.get(id) ?? [];
      cs.push(c.id);
      carasA.set(id, cs);
    }
    aristasC.set(c.id, lista);
  }
  const ordenado = <K, V extends number>(mp: Map<K, Set<V> | V[]>) => new Map([...mp].map(([k, s]) => [k, [...s].sort((x, y) => x - y)] as const));
  return { vecinosDeVertice: ordenado(vecinos), carasDeVertice: ordenado(carasV), carasDeArista: ordenado(carasA), aristasDeCara: aristasC };
}

/** Grilla espacial de vértices: busca los que caen dentro de un radio sin recorrer toda la malla (D-100). */
export interface GrillaEspacial {
  celdaMm: number;
  /** Ids de los vértices a `radioMm` o menos de `centroMm` (decimales valen), ordenados por id. */
  buscar(centroMm: Vec3, radioMm: number): IdVertice[];
}

/**
 * La grilla espacial de unos vértices (los de la malla, o los de la copia de trabajo del pincel, en decimales). Celdas cúbicas de `celdaMm` (por defecto
 * `CELDA_GRILLA_MALLA_MM`). Es una foto: si los vértices se mueven, se arma otra. Pura (no guarda referencias a la entrada).
 */
export function grillaEspacial(m: { vertices: readonly { id: IdVertice; p: Vec3 }[] }, celdaMm: number = CELDA_GRILLA_MALLA_MM): GrillaEspacial {
  const celda = celdaMm > 0 && Number.isFinite(celdaMm) ? celdaMm : CELDA_GRILLA_MALLA_MM;
  const clave = (i: number, j: number, k: number) => `${i},${j},${k}`;
  const celdas = new Map<string, { id: IdVertice; p: Vec3 }[]>();
  for (const v of m.vertices) {
    const p: Vec3 = [v.p[0], v.p[1], v.p[2]];
    const k = clave(Math.floor(p[0] / celda), Math.floor(p[1] / celda), Math.floor(p[2] / celda));
    const l = celdas.get(k) ?? [];
    l.push({ id: v.id, p });
    celdas.set(k, l);
  }
  return {
    celdaMm: celda,
    buscar(c, r) {
      if (!(r >= 0)) return [];
      const r2 = r * r;
      const out: IdVertice[] = [];
      const lo = c.map((x) => Math.floor((x - r) / celda));
      const hi = c.map((x) => Math.floor((x + r) / celda));
      for (let i = lo[0]!; i <= hi[0]!; i++)
        for (let j = lo[1]!; j <= hi[1]!; j++)
          for (let k = lo[2]!; k <= hi[2]!; k++)
            for (const v of celdas.get(clave(i, j, k)) ?? []) {
              const d = resta(v.p, c);
              if (punto(d, d) <= r2) out.push(v.id);
            }
      return out.sort((a, b) => a - b);
    },
  };
}

/** Redondea una posición en mm decimales al milímetro entero (al soltar el pincel, al aplicar la caja). `-0` sale `0`. Pura. */
export function redondearMm(p: Vec3): VerticeMm {
  return [Math.round(p[0]) || 0, Math.round(p[1]) || 0, Math.round(p[2]) || 0];
}

// — Resultado de cualquier operación —

/**
 * Lo que devuelve toda operación de F11 (booleana, extruir, poligonal, caja, pincel, pasar a malla): la malla nueva o el motivo legible por el que no se aplica
 * (la pieza queda como estaba). `nuevas`: ids creados que la selección puede tomar (la cara de arriba de un extruido). `avisos`: lo que se dice aunque se
 * aplique («choque aproximado», «pasó a malla»).
 */
export type ResultadoOperacion =
  | {
      ok: true;
      malla: MallaPieza;
      nuevas?: { vertices?: IdVertice[]; caras?: IdCara[] };
      avisos?: string[];
      /** La pieza pasó a malla con esta operación (BL-P9 `Malla.md` 1: el aviso sale una vez; deshacer este paso la devuelve de fábrica). Solo `true`. */
      pasoAMalla?: true;
    }
  | { ok: false; motivo: string; problema?: ProblemaMalla; codigo?: CodigoNoAplica };

/**
 * Por qué no se aplica una operación, como código para la vista previa (BL-P9 `Malla.md`: la hoja apaga Aplicar y dice el motivo): `parte-en-dos`
 * (`MOTIVO_PARTE_EN_DOS`), `atravesaria` (`MOTIVO_ATRAVESARIA`, D-97), `no-cabe` (pasa el tope de triángulos de `PA-21`, con la cifra en el motivo; el bisel lo usa también cuando el ancho no cabe en la
 * arista, aviso MO4 de BL-P9),
 * `malla-abierta`, `se-cruza` (la herramienta de Combinar no toca la pieza o la cruza mal) y `caras-cruzadas` (el resultado se cruza consigo mismo).
 */
export type CodigoNoAplica = 'parte-en-dos' | 'atravesaria' | 'no-cabe' | 'malla-abierta' | 'se-cruza' | 'caras-cruzadas';

/** El código de vista previa que corresponde a un problema de `validarMalla`, o null si no tiene uno propio. Pura. */
export function codigoDeProblema(p: ProblemaMalla): CodigoNoAplica | null {
  switch (p) {
    case 'partida':
      return 'parte-en-dos';
    case 'tope':
      return 'no-cabe';
    case 'abierta':
      return 'malla-abierta';
    case 'cruzada':
      return 'caras-cruzadas';
    default:
      return null;
  }
}

/** Cómo choca la pieza (BL-P9 `Malla.md` «Cifras y choque»): con sus convexos, con el casco convexo (por encima del tope) o sin dato (aún sin convexos). */
export type ChoqueMalla = 'exacto' | 'aproximado' | 'sin-dato';

/** El choque que dicen los convexos guardados de la malla. Pura. */
export function choqueDeMalla(m: Pick<MallaPieza, 'convexos' | 'choqueAproximado'>): ChoqueMalla {
  if (m.choqueAproximado) return 'aproximado';
  return m.convexos && m.convexos.length > 0 ? 'exacto' : 'sin-dato';
}

/**
 * Las cifras de una pieza con malla para la pestaña Malla y la hoja (criterio 18; quien las muestra las pasa a `Cifra` con unidad y qué las sube o baja).
 * `masaKg` y `volumenM3` son null si la malla no es válida, con `motivoSinDato` (nunca 0, RD-10). `piezasChoque`: cuántos convexos.
 */
export interface CifrasMalla {
  masaKg: number | null;
  volumenM3: number | null;
  triangulos: number;
  topeTriangulos: number | null;
  choque: ChoqueMalla;
  piezasChoque: number;
  motivoSinDato?: string;
}

/** Las cifras de una malla con la densidad de su pieza (kg/m³) y el tope de triángulos si ya se midió (`PA-21`). Valida la malla entera. Pura. */
export function cifrasDeMalla(m: MallaPieza, densidadKgM3: number, topeTriangulos: number | null = null): CifrasMalla {
  const v = validarMalla(m);
  const base = { triangulos: triangulosDeMalla(m), topeTriangulos, choque: choqueDeMalla(m), piezasChoque: m.convexos?.length ?? 0 };
  if (!v.ok) return { ...base, masaKg: null, volumenM3: null, motivoSinDato: v.motivo };
  const volumenM3 = v.volumenMm3 / MM_POR_M ** 3;
  return { ...base, masaKg: volumenM3 * densidadKgM3, volumenM3 };
}

/** La vista previa de una operación sin aplicarla (Combinar, Hueco, Extruir, Bisel, Caja, cada trazo): el resultado y las cifras de antes y de después. */
export interface VistaPreviaMalla {
  resultado: ResultadoOperacion;
  antes: CifrasMalla;
  /** Ausente si el resultado no se aplica. */
  despues?: CifrasMalla;
}

/** ¿Es un resultado de operación bien armado (con `ok`, malla bien formada; sin él, motivo no vacío)? Pura. */
export function resultadoOperacionBienFormado(x: unknown): x is ResultadoOperacion {
  if (!x || typeof x !== 'object') return false;
  const r = x as { ok?: unknown; malla?: unknown; motivo?: unknown };
  if (r.ok === true) return mallaBienFormada(r.malla);
  return r.ok === false && typeof r.motivo === 'string' && r.motivo.trim().length > 0;
}

// — Firmas de las familias (solo tipos: las implementan MALLA, CSG, OPS y los nodos de deformar) —

/** Pasar una pieza paramétrica o esculpida a malla (una vez, con aviso; deshacer la devuelve). Una pieza que funciona (rueda, motor…) no pasa: motivo. */
export type ConvertirAMalla = (pieza: PiezaColocada, def: DefinicionPieza | undefined) => ResultadoOperacion;

/** Los convexos para la física (VHACD, RD-58), con el tope de `PA-21`: si se pasa, el casco convexo y `aproximado: true`. */
export type CalcularConvexos = (malla: MallaPieza, topeConvexos: number) => { convexos: VerticeMm[][]; aproximado: boolean };

/** Booleanas sobre el CSG propio (`csg.ts`, D-95): unir, restar e intersecar. */
export type TipoBooleana = 'unir' | 'restar' | 'intersecar';
export const TIPOS_BOOLEANA = ['unir', 'restar', 'intersecar'] as const satisfies readonly TipoBooleana[];
/** `otra` ya en el marco de la base (mm enteros): quien llama la lleva desde su pose. Si el resultado queda en dos trozos, `MOTIVO_PARTE_EN_DOS`. */
export interface PedidoBooleana {
  tipo: TipoBooleana;
  otra: MallaPieza;
}
export type OperacionBooleana = (base: MallaPieza, pedido: PedidoBooleana) => ResultadoOperacion;

/** El motivo de un hueco ciego que llegaría a la cara de enfrente (o dejaría menos de 1 mm), D-97. */
export const MOTIVO_ATRAVESARIA = 'atravesaría la pieza: elige Atravesar';
/** Lo mínimo que un hueco ciego deja hasta la cara de enfrente, en mm (D-97). */
export const PARED_MIN_HUECO_MM = 1;

/**
 * Extruir (D-97): las caras elegidas salen por su normal `distanciaMm` (entero ≠ 0). Negativo = hueco (*pocket*): sin atravesar; si llegaría a la cara de
 * enfrente, `MOTIVO_ATRAVESARIA`. `atravesar: true` (solo con distancia negativa) resta el prisma de la cara (CSG) y vale el fallo de las booleanas.
 */
export interface PedidoExtruir {
  caras: IdCara[];
  distanciaMm: number;
  atravesar?: true;
  /**
   * BL-T11-NUCLEO2 (de BL-T11-OPS-A, BL-P9 `Malla.md` 8–9): «Margen» en mm, encoge la cara antes de extruirla (*inset*). Sin él: 0 hacia afuera y
   * `MARGEN_HUECO_POR_DEFECTO_MM` de `operaciones/extruir.ts` en el hueco.
   */
  margenMm?: number;
}
export type OperacionExtruir = (malla: MallaPieza, pedido: PedidoExtruir) => ResultadoOperacion;

/** Barrer: las caras elegidas siguen un trazo (2 o más puntos en mm, marco de la pieza, el primero sobre la cara). */
export interface PedidoBarrer {
  caras: IdCara[];
  trazoMm: VerticeMm[];
}
export type OperacionBarrer = (malla: MallaPieza, pedido: PedidoBarrer) => ResultadoOperacion;

/** Biselar (`segmentos` = 1) o redondear (`segmentos` ≥ 2) las aristas elegidas, con el ancho en mm. */
export interface PedidoBiselar {
  aristas: IdArista[];
  anchoMm: number;
  segmentos: number;
}
export type OperacionBiselar = (malla: MallaPieza, pedido: PedidoBiselar) => ResultadoOperacion;

/** El bucle de aristas que pasa por una arista (cruzando caras de cuatro lados), para elegirlo entero. Solo lee. */
export type BucleDeAristas = (malla: MallaPieza, arista: IdArista) => IdArista[];

/** Subdividir las caras elegidas (todas si falta), hasta que ninguna arista pase de `aristaMaxMm` si se da («Afinar» del pincel, D-100). */
export interface PedidoSubdividir {
  caras?: IdCara[];
  aristaMaxMm?: number;
  /** BL-T11-NUCLEO2 (de BL-T11-OPS-B, BL-P9): cuántas veces se subdivide (1, 2 o 3; sin él, una). */
  veces?: number;
}
export type OperacionSubdividir = (malla: MallaPieza, pedido: PedidoSubdividir) => ResultadoOperacion;

/** Cuchilla libre: un trazo de dos o más puntos sobre la superficie (cada uno con su cara), que parte las caras por donde pasa. */
/**
 * Cortar un bucle (*loop cut*, BL-P9 `Malla.md` MO5; BL-T11-NUCLEO2 lo trae de BL-T11-OPS-B): `cortes` cortes paralelos a lo largo del anillo de caras de
 * cuatro lados que cruza la arista. No cambia el volumen.
 */
export interface PedidoCortarBucle {
  arista: IdArista;
  /** Cuántos cortes (1 por defecto); con más de uno, repartidos parejos. */
  cortes?: number;
  /** Dónde va el corte con uno solo, en % de la arista desde su vértice de id menor (1–99; 50 por defecto). */
  dondePct?: number;
}
export type OperacionCortarBucle = (malla: MallaPieza, pedido: PedidoCortarBucle) => ResultadoOperacion;

export interface PedidoCuchilla {
  puntos: { cara: IdCara; pMm: Vec3 }[];
  /**
   * BL-T11-NUCLEO2 (pedido de BL-T11-OPS-B, BL-P9 `Malla.md` 9 «Atravesar»): el corte pasa de lado a lado de la pieza siguiendo la dirección de la vista
   * (vector del marco de la pieza, de la cámara hacia la pieza), no solo por las caras de enfrente. Sin él, solo las caras por donde pasa el trazo.
   */
  atravesar?: { direccion: Vec3 };
}
export type OperacionCuchilla = (malla: MallaPieza, pedido: PedidoCuchilla) => ResultadoOperacion;

/** Dibujar una cara nueva entre vértices que ya existen (tres o más, en orden). */
export interface PedidoCaraNueva {
  vertices: IdVertice[];
}
export type OperacionCaraNueva = (malla: MallaPieza, pedido: PedidoCaraNueva) => ResultadoOperacion;

/** La vista exacta en que se dibuja el boceto (las de `BOTONES_VISTA`). */
export type VistaBoceto = 'frente' | 'atras' | 'izquierda' | 'derecha' | 'arriba' | 'abajo';
/** Boceto en vista exacta: un contorno cerrado en mm sobre el plano de la vista (3 o más puntos) que se extruye o corta `profundidadMm` (entero > 0). */
export interface PedidoBoceto {
  vista: VistaBoceto;
  contornoMm: [number, number][];
  profundidadMm: number;
  modo: 'extruir' | 'cortar';
  /** BL-T11-NUCLEO2 (de BL-T11-OPS-A, BL-P9 `Malla.md` 9): solo al cortar, el corte pasa de lado a lado (la profundidad no cuenta). */
  atravesar?: true;
}
export type OperacionBoceto = (malla: MallaPieza, pedido: PedidoBoceto) => ResultadoOperacion;

// — Caja de control (lattice / FFD, D-99) —

export const PUNTOS_CAJA_MIN = 2;
export const PUNTOS_CAJA_MAX = 5;
export const PUNTOS_CAJA_POR_DEFECTO = 3;

/**
 * La caja de control alrededor de lo elegido (una pieza, lo unido o varias), en el marco del vehículo (m): `puntosPorEje` de 2 a 5 por eje (3 × 3 × 3 por
 * defecto) y la posición actual de cada punto, en decimales, índice `i + nx·(j + ny·k)` (X el más rápido, luego Y, luego Z; `indicePuntoCaja`). Vive solo
 * durante la edición (no va al plano): aplicar es un paso de deshacer; cancelar deja todo como estaba.
 */
export interface CajaControl {
  puntosPorEje: [number, number, number];
  minM: Vec3;
  maxM: Vec3;
  puntos: Vec3[];
}

/** El índice del punto (i, j, k) en `CajaControl.puntos`. Pura. */
export function indicePuntoCaja(i: number, j: number, k: number, n: CajaControl['puntosPorEje']): number {
  return i + n[0] * (j + n[1] * k);
}

/** La caja sin deformar: los puntos repartidos parejo entre `minM` y `maxM`. Puntos por eje fuera de 2–5 se acotan. Pura. */
export function cajaControlInicial(minM: Vec3, maxM: Vec3, puntosPorEje: [number, number, number] = [PUNTOS_CAJA_POR_DEFECTO, PUNTOS_CAJA_POR_DEFECTO, PUNTOS_CAJA_POR_DEFECTO]): CajaControl {
  const n = puntosPorEje.map((x) => Math.min(PUNTOS_CAJA_MAX, Math.max(PUNTOS_CAJA_MIN, Math.round(x)))) as [number, number, number];
  const puntos: Vec3[] = [];
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const t = [i / (n[0] - 1), j / (n[1] - 1), k / (n[2] - 1)];
        puntos.push([0, 1, 2].map((e) => minM[e]! + t[e]! * (maxM[e]! - minM[e]!)) as Vec3);
      }
  return { puntosPorEje: n, minM: [...minM], maxM: [...maxM], puntos };
}

/** ¿Está bien armada (puntos por eje 2–5, min < max en cada eje, tantos puntos finitos como la rejilla)? Pura. */
export function cajaControlBienFormada(x: unknown): x is CajaControl {
  if (!x || typeof x !== 'object') return false;
  const c = x as Partial<CajaControl>;
  const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!Array.isArray(c.puntosPorEje) || c.puntosPorEje.length !== 3) return false;
  if (!c.puntosPorEje.every((n) => Number.isInteger(n) && n >= PUNTOS_CAJA_MIN && n <= PUNTOS_CAJA_MAX)) return false;
  if (!vec(c.minM) || !vec(c.maxM) || ![0, 1, 2].every((e) => c.minM![e]! < c.maxM![e]!)) return false;
  const [nx, ny, nz] = c.puntosPorEje;
  return Array.isArray(c.puntos) && c.puntos.length === nx! * ny! * nz! && c.puntos.every(vec);
}

/** Una pieza dentro de la caja: su malla (si es deformable) y su pose. `funciona`: rueda, motor, actuador, batería: sigue al campo por su centro sin deformarse. */
export interface PiezaEnCaja {
  uid: Uid;
  malla?: MallaPieza;
  posicion: Vec3;
  rotacion: Vec3;
  funciona: boolean;
}

/** Aplicar la caja: mallas nuevas (redondeadas al mm) y centros movidos; las anclas de las uniones se mueven con el mismo campo. Si falla, dice qué pieza. */
export type ResultadoCaja =
  | { ok: true; piezas: { uid: Uid; malla?: MallaPieza; posicion: Vec3 }[]; avisos?: string[] }
  | { ok: false; motivo: string; pieza?: Uid };
export type DeformarConCaja = (caja: CajaControl, piezas: readonly PiezaEnCaja[]) => ResultadoCaja;

// — Pinceles de esculpido (D-100) —

export type TipoPincel = 'empujar' | 'tirar' | 'suavizar' | 'aplanar';
export const TIPOS_PINCEL = ['empujar', 'tirar', 'suavizar', 'aplanar'] as const satisfies readonly TipoPincel[];

/** El pincel elegido: tipo, radio en mm (> 0), fuerza de 0 a 1 y si se refleja en X = 0 (espejo encendido, D-92). Los rangos de radio los fija BL-P9. */
export interface AjustePincel {
  tipo: TipoPincel;
  radioMm: number;
  fuerza: number;
  espejo: boolean;
}

/** «Afinar» se ofrece si las aristas bajo el pincel pasan de esta fracción del radio (D-100). */
export const AFINAR_SI_ARISTA_SOBRE_RADIO = 1 / 2;
/** «Afinar» subdivide hasta aristas de esta fracción del radio (D-100). */
export const AFINAR_HASTA_ARISTA_SOBRE_RADIO = 1 / 3;

/** ¿Ofrece el pincel «Afinar»? Sí si la arista más larga bajo el pincel (mm) pasa de la mitad del radio. Pura. */
export function pincelPideAfinar(aristaMasLargaMm: number, radioMm: number): boolean {
  return radioMm > 0 && aristaMasLargaMm > radioMm * AFINAR_SI_ARISTA_SOBRE_RADIO;
}

/**
 * La copia de trabajo de un trazo (D-100): solo los vértices tocados, en mm decimales, y sus posiciones de antes (para deshacer el trazo). Sin física durante
 * el trazo. Vive solo mientras se traza.
 */
export interface CopiaTrazo {
  pieza: Uid;
  movidos: Map<IdVertice, Vec3>;
  antes: Map<IdVertice, VerticeMm>;
}

/** Un paso del trazo (un cuadro): el pincel sobre el punto de la superficie con su normal (marco de la pieza, mm), con la vecindad y la grilla de la malla. */
export type PasoPincel = (
  copia: CopiaTrazo,
  malla: MallaPieza,
  ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial },
  ajuste: AjustePincel,
  sobre: { puntoMm: Vec3; normal: Vec3 },
) => CopiaTrazo;

/** Soltar el trazo: redondea al mm, valida (con caras cruzadas, el trazo se deshace con aviso) y pide los convexos una vez. */
export type TerminarTrazo = (malla: MallaPieza, copia: CopiaTrazo) => ResultadoOperacion;
