// Nodo `operaciones-malla` (D-95, D-97, F11 · BL-T11-OPS-A): la familia de extruir — extruir hacia afuera, el hueco ciego (*pocket*, extruir hacia adentro),
// el hueco que atraviesa (resta del prisma de la cara) y barrer una cara por un trazo (criterio 14).
//
// Extruir es topológico (no pasa por el CSG): las caras elegidas se agrupan en regiones unidas por aristas; cada región toma vértices nuevos, movidos por su
// desplazamiento y redondeados al mm, y en cada arista de su borde nace una pared de cuatro lados. Las caras elegidas conservan su id (ahora son la tapa o
// el fondo, D-101) y los vértices de antes no se mueven. Con margen (*inset*), una cara se encoge primero hacia adentro: el anillo entre el borde de antes y
// el de adentro queda como caras de cuatro lados en su mismo plano (una cara no lleva agujeros) y lo que se extruye es la cara de adentro.
// El hueco mide su hondo contra la superficie de enfrente (rayos desde la boca y vértices dentro del prisma): si deja menos de `PARED_MIN_HUECO_MM`, no se
// aplica (`MOTIVO_ATRAVESARIA`, D-97); con `atravesar`, es la resta del prisma de la boca (CSG) y vale el fallo de las booleanas. Toda operación valida su
// resultado (`validarMalla`): una malla inválida no se aplica y dice por qué. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type {
  CaraMalla,
  IdCara,
  IdVertice,
  MallaPieza,
  OperacionBarrer,
  OperacionExtruir,
  PedidoBarrer,
  PedidoExtruir,
  ResultadoOperacion,
  VerticeMm,
} from '../../../contratos/malla';
import {
  COORDENADA_MAX_MM,
  MOTIVO_ATRAVESARIA,
  PARED_MIN_HUECO_MM,
  TOLERANCIA_PLANA_MM,
  cajaDeMalla,
  codigoDeProblema,
  validarMalla,
} from '../../../contratos/malla';
import { booleanaConSolido, normalPoligono, prismaPoligonos } from './booleanas';

/** El margen por defecto del hueco, en mm (BL-P9 `Malla.md` MH1: «Hondo 100 mm, Margen 100 mm»). Extruir hacia afuera no lleva margen por defecto. */
export const MARGEN_HUECO_POR_DEFECTO_MM = 100;

/**
 * El pedido de extruir con lo que la hoja suma al contrato (BL-P9 `Malla.md` 8–9): `margenMm` encoge la cara antes de extruirla (*inset*; por defecto 0
 * hacia afuera y `MARGEN_HUECO_POR_DEFECTO_MM` en el hueco). Es un `PedidoExtruir` válido: quien no lo da usa los valores por defecto.
 */
export interface PedidoExtruirConMargen extends PedidoExtruir {
  margenMm?: number;
}

export const MOTIVOS_EXTRUIR = {
  sinCaras: 'elige una cara para extruir',
  caraNoExiste: 'esa cara ya no está en la pieza',
  distancia: 'la medida tiene que ser un número entero de mm distinto de 0',
  muyLejos: 'la medida se sale del tamaño máximo de una pieza',
  atravesarHaciaAfuera: '«Atravesar» es solo para el hueco (medida hacia adentro)',
  margen: 'el margen tiene que ser un número entero de mm, 0 o más',
  margenVarias: 'con margen, elige caras que no se toquen',
  margenNoCabe: 'el margen no cabe en la cara: achícalo',
  huecoSinMargen: 'un hueco sin margen solo baja la cara: dale margen o usa Mover',
  trazoCorto: 'el trazo necesita al menos dos puntos',
  trazoLejos: 'el trazo tiene que empezar sobre la cara',
  trazoVuelve: 'cada tramo del trazo tiene que alejarse de la cara',
} as const;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return l < 1e-12 ? [0, 0, 0] : [a[0] / l, a[1] / l, a[2] / l];
};
const mm = (p: Vec3): VerticeMm => [Math.round(p[0]) || 0, Math.round(p[1]) || 0, Math.round(p[2]) || 0];
const esEntero = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);

type Ok = Extract<ResultadoOperacion, { ok: true }>;
const falla = (motivo: string, codigo?: Extract<ResultadoOperacion, { ok: false }>['codigo']): ResultadoOperacion => ({
  ok: false,
  motivo,
  ...(codigo ? { codigo } : {}),
});

/** Valida el resultado de una operación: inválido → el motivo con su código; válido → tal cual. */
export function validarResultado(r: Ok): ResultadoOperacion {
  const v = validarMalla(r.malla);
  if (v.ok) return r;
  const codigo = codigoDeProblema(v.problema);
  return { ok: false, motivo: v.motivo, problema: v.problema, ...(codigo ? { codigo } : {}) };
}

function posicionesDe(m: MallaPieza): Map<IdVertice, Vec3> {
  return new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
}

/** Las caras elegidas agrupadas en regiones unidas por aristas (en el orden en que se eligieron). */
export function regionesDeCaras(m: MallaPieza, ids: readonly IdCara[]): CaraMalla[][] {
  const caras = ids.map((id) => m.caras.find((c) => c.id === id)!);
  const padre = caras.map((_, i) => i);
  const raiz = (i: number): number => (padre[i] === i ? i : (padre[i] = raiz(padre[i]!)));
  const aristas = new Map<string, number>();
  caras.forEach((c, i) => {
    for (let k = 0; k < c.v.length; k++) {
      const a = c.v[k]!;
      const b = c.v[(k + 1) % c.v.length]!;
      const clave = a < b ? `${a}-${b}` : `${b}-${a}`;
      const j = aristas.get(clave);
      if (j === undefined) aristas.set(clave, i);
      else padre[raiz(i)] = raiz(j);
    }
  });
  const grupos = new Map<number, CaraMalla[]>();
  caras.forEach((c, i) => {
    const r = raiz(i);
    grupos.set(r, [...(grupos.get(r) ?? []), c]);
  });
  return [...grupos.values()];
}

/** Normal unitaria de una cara por sus posiciones. */
function normalDe(c: CaraMalla, pos: Map<IdVertice, Vec3>): Vec3 {
  return normalPoligono(c.v.map((i) => pos.get(i)!)) ?? [0, 0, 0];
}

/** Los índices de los vértices de un polígono que no están en línea recta con sus vecinos (las esquinas de verdad). Pura. */
export function esquinasDe(ps: readonly Vec3[]): number[] {
  const N = ps.length;
  const out: number[] = [];
  for (let i = 0; i < N; i++) {
    const e1 = norm(sub(ps[i]!, ps[(i + N - 1) % N]!));
    const e2 = norm(sub(ps[(i + 1) % N]!, ps[i]!));
    if (Math.hypot(...cross(e1, e2)) > 1e-6 || dot(e1, e2) < 0) out.push(i);
  }
  return out;
}

/**
 * Encoge una cara hacia adentro `margenMm` en su plano (*inset*): devuelve los puntos de adentro (mm decimales, uno por vértice, en su orden) o null si el
 * margen no cabe (un lado se da vuelta o el contorno de adentro se cruza). Vale para caras convexas y no convexas.
 */
export function puntosEncogidos(ps: readonly Vec3[], margenMm: number): Vec3[] | null {
  const n = normalPoligono(ps);
  if (!n) return null;
  const N = ps.length;
  const out: Vec3[] = [];
  for (let i = 0; i < N; i++) {
    const p = ps[(i + N - 1) % N]!;
    const v = ps[i]!;
    const q = ps[(i + 1) % N]!;
    const e1 = norm(sub(v, p));
    const e2 = norm(sub(q, v));
    const in1 = cross(n, e1);
    const in2 = cross(n, e2);
    const k = 1 + dot(in1, in2);
    if (k < 1e-6) return null;
    out.push(add(v, mul(add(in1, in2), margenMm / k)));
  }
  // Cada lado de adentro sigue el sentido del de afuera y es más corto; el contorno de adentro no se cruza.
  for (let i = 0; i < N; i++) {
    const a = sub(ps[(i + 1) % N]!, ps[i]!);
    const b = sub(out[(i + 1) % N]!, out[i]!);
    if (dot(a, b) <= 1e-9) return null;
  }
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const p2 = out.map((p) => [p[u]!, p[w]!] as [number, number]);
  const orient = (a: number[], b: number[], c: number[]) => (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
  for (let i = 0; i < N; i++)
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;
      const [a, b, c, d] = [p2[i]!, p2[(i + 1) % N]!, p2[j]!, p2[(j + 1) % N]!];
      if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return null;
    }
  return out;
}

/** ¿Está `q` dentro (o en el borde) del polígono plano `ps` de normal `n`? */
function dentroDe(q: Vec3, ps: readonly Vec3[], n: Vec3): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  let dentro = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i]!;
    const b = ps[j]!;
    // En el borde cuenta como dentro.
    const cr = (b[u]! - a[u]!) * (q[w]! - a[w]!) - (b[w]! - a[w]!) * (q[u]! - a[u]!);
    if (
      Math.abs(cr) < 1e-6 &&
      Math.min(a[u]!, b[u]!) - 1e-6 <= q[u]! &&
      q[u]! <= Math.max(a[u]!, b[u]!) + 1e-6 &&
      Math.min(a[w]!, b[w]!) - 1e-6 <= q[w]! &&
      q[w]! <= Math.max(a[w]!, b[w]!) + 1e-6
    )
      return true;
    if (a[w]! > q[w]! !== b[w]! > q[w]! && q[u]! < ((b[u]! - a[u]!) * (q[w]! - a[w]!)) / (b[w]! - a[w]!) + a[u]!) dentro = !dentro;
  }
  return dentro;
}

/**
 * Cuánto hay de material debajo de la boca de un hueco: la menor distancia, por la normal hacia adentro, desde los puntos de la boca (y su centro) hasta
 * otra cara de la malla, y desde el plano de la boca hasta un vértice que cae dentro del prisma. En mm; Infinity si nada lo para. Pura.
 */
export function hondoDisponibleMm(m: MallaPieza, cara: IdCara, boca: readonly Vec3[]): number {
  const pos = posicionesDe(m);
  const c = m.caras.find((x) => x.id === cara)!;
  const n = normalDe(c, pos);
  const dir = mul(n, -1);
  const plano = dot(n, pos.get(c.v[0]!)!);
  const centro = mul(
    boca.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3),
    1 / boca.length,
  );
  const origenes = [...boca, centro];
  let minimo = Infinity;
  const otras = m.caras.filter((x) => x.id !== cara).map((x) => ({ ps: x.v.map((i) => pos.get(i)!), n: normalDe(x, pos) }));
  for (const o of origenes) {
    for (const f of otras) {
      const den = dot(f.n, dir);
      if (Math.abs(den) < 1e-12) continue;
      const t = (dot(f.n, f.ps[0]!) - dot(f.n, o)) / den;
      if (!(t > 1e-6) || t >= minimo) continue;
      if (dentroDe(add(o, mul(dir, t)), f.ps, f.n)) minimo = t;
    }
  }
  const propios = new Set(c.v);
  for (const v of m.vertices) {
    if (propios.has(v.id)) continue;
    const h = plano - dot(n, v.p as Vec3);
    if (!(h > 1e-6) || h >= minimo) continue;
    const enPlano = add(v.p as Vec3, mul(n, h));
    if (dentroDe(enPlano, boca, n)) minimo = h;
  }
  return minimo;
}

interface Paso {
  malla: MallaPieza;
  vertices: IdVertice[];
  caras: IdCara[];
}

/**
 * Encoge la cara `id` con su anillo de caras (en una copia). Los vértices en línea recta de su borde (uniones en T de un corte vecino) no se encogen: el
 * contorno de adentro tiene solo las esquinas y cada cara del anillo lleva el tramo de borde entre dos esquinas. null si el margen no cabe.
 */
function encoger(m: MallaPieza, id: IdCara, margenMm: number): Paso | null {
  const pos = posicionesDe(m);
  const c = m.caras.find((x) => x.id === id)!;
  const ps = c.v.map((i) => pos.get(i)!);
  const esquinas = esquinasDe(ps);
  if (esquinas.length < 3) return null;
  const dentro = puntosEncogidos(
    esquinas.map((i) => ps[i]!),
    margenMm,
  );
  if (!dentro) return null;
  const out = structuredClone(m);
  let sig = out.siguienteId;
  const nuevosV = dentro.map((p) => ({ id: sig++, p: mm(p) }));
  // Dos puntos de adentro en el mismo mm: el margen no cabe.
  if (new Set(nuevosV.map((v) => v.p.join(','))).size !== nuevosV.length) return null;
  out.vertices.push(...nuevosV);
  const E = esquinas.length;
  const anillo: CaraMalla[] = esquinas.map((desde, k) => {
    const hasta = esquinas[(k + 1) % E]!;
    const tramo: IdVertice[] = [];
    for (let i = desde; ; i = (i + 1) % c.v.length) {
      tramo.push(c.v[i]!);
      if (i === hasta) break;
    }
    return { id: sig++, v: [...tramo, nuevosV[(k + 1) % E]!.id, nuevosV[k]!.id] };
  });
  const cara = out.caras.find((x) => x.id === id)!;
  cara.v = nuevosV.map((v) => v.id);
  out.caras.push(...anillo);
  out.siguienteId = sig;
  return { malla: out, vertices: nuevosV.map((v) => v.id), caras: anillo.map((x) => x.id) };
}

/**
 * Extruye una región de caras (unidas por aristas) con un desplazamiento por vértice (mm): vértices nuevos movidos y redondeados, una pared por arista del
 * borde, y las caras de la región pasan a los vértices nuevos (conservan su id). Los vértices de adentro de la región que ya nadie usa se quitan.
 */
function extruirRegion(m: MallaPieza, region: readonly IdCara[], desplazar: (v: IdVertice) => Vec3): Paso {
  const out = structuredClone(m);
  const pos = posicionesDe(out);
  const elegidas = new Set(region);
  const caras = out.caras.filter((c) => elegidas.has(c.id));
  const dirigidas = new Set<string>();
  for (const c of caras) for (let k = 0; k < c.v.length; k++) dirigidas.add(`${c.v[k]}>${c.v[(k + 1) % c.v.length]}`);
  let sig = out.siguienteId;
  const nuevo = new Map<IdVertice, IdVertice>();
  const nuevosV: IdVertice[] = [];
  for (const c of caras)
    for (const v of c.v)
      if (!nuevo.has(v)) {
        const id = sig++;
        nuevo.set(v, id);
        nuevosV.push(id);
        out.vertices.push({ id, p: mm(add(pos.get(v)!, desplazar(v))) });
      }
  const paredes: CaraMalla[] = [];
  for (const c of caras)
    for (let k = 0; k < c.v.length; k++) {
      const a = c.v[k]!;
      const b = c.v[(k + 1) % c.v.length]!;
      if (dirigidas.has(`${b}>${a}`)) continue;
      paredes.push({ id: sig++, v: [a, b, nuevo.get(b)!, nuevo.get(a)!] });
    }
  for (const c of caras) c.v = c.v.map((v) => nuevo.get(v)!);
  out.caras.push(...paredes);
  const usados = new Set(out.caras.flatMap((c) => c.v));
  out.vertices = out.vertices.filter((v) => usados.has(v.id));
  out.siguienteId = sig;
  return { malla: out, vertices: nuevosV, caras: paredes.map((p) => p.id) };
}

/** Revisa la lista de caras del pedido: no vacía, sin repetir y todas en la malla. */
function revisarCaras(m: MallaPieza, caras: unknown): string | null {
  if (!Array.isArray(caras) || caras.length === 0) return MOTIVOS_EXTRUIR.sinCaras;
  const ids = new Set(m.caras.map((c) => c.id));
  if (!caras.every((c) => ids.has(c as IdCara))) return MOTIVOS_EXTRUIR.caraNoExiste;
  return null;
}

/**
 * `OperacionExtruir` del contrato (D-97, criterio 14): las caras elegidas salen `distanciaMm` por su normal (en una región de varias caras, por la normal
 * media de cada vértice). Negativo = hueco ciego (*pocket*), con `margenMm` (por defecto 100 mm); si el hondo dejaría menos de `PARED_MIN_HUECO_MM` hasta la
 * cara de enfrente, `MOTIVO_ATRAVESARIA` con la medida que sí cabe. Con `atravesar`, resta el prisma de la boca (CSG): puede partir la pieza en dos. Pura.
 */
export const extruir: OperacionExtruir = (malla: MallaPieza, pedido: PedidoExtruirConMargen): ResultadoOperacion => {
  const malCaras = revisarCaras(malla, pedido?.caras);
  if (malCaras) return falla(malCaras);
  const d = pedido.distanciaMm;
  if (!esEntero(d) || d === 0) return falla(MOTIVOS_EXTRUIR.distancia);
  if (Math.abs(d) > 2 * COORDENADA_MAX_MM) return falla(MOTIVOS_EXTRUIR.muyLejos);
  if (pedido.atravesar && d > 0) return falla(MOTIVOS_EXTRUIR.atravesarHaciaAfuera);
  const margen = pedido.margenMm ?? (d < 0 ? MARGEN_HUECO_POR_DEFECTO_MM : 0);
  if (!esEntero(margen) || margen < 0) return falla(MOTIVOS_EXTRUIR.margen);
  if (d < 0 && margen === 0) return falla(MOTIVOS_EXTRUIR.huecoSinMargen);

  const regiones = regionesDeCaras(malla, [...new Set(pedido.caras)]);
  if (margen > 0 && regiones.some((r) => r.length > 1)) return falla(MOTIVOS_EXTRUIR.margenVarias);

  if (pedido.atravesar)
    return atravesarCaras(
      malla,
      regiones.flat().map((c) => c.id),
      margen,
    );

  let m = malla;
  const nuevasV: IdVertice[] = [];
  const nuevasC: IdCara[] = [];
  for (const region of regiones) {
    const ids = region.map((c) => c.id);
    if (margen > 0) {
      const e = encoger(m, ids[0]!, margen);
      if (!e) return falla(MOTIVOS_EXTRUIR.margenNoCabe);
      m = e.malla;
      nuevasV.push(...e.vertices);
      nuevasC.push(...e.caras);
    }
    const pos = posicionesDe(m);
    const normales = new Map<IdVertice, Vec3>();
    for (const id of ids) {
      const c = m.caras.find((x) => x.id === id)!;
      const n = normalDe(c, pos);
      for (const v of c.v) normales.set(v, add(normales.get(v) ?? [0, 0, 0], n));
    }
    if (d < 0) {
      const boca = m.caras.find((x) => x.id === ids[0])!.v.map((i) => pos.get(i)!);
      // El hondo se mide en la malla de antes (sin el anillo): la boca es la cara de adentro.
      const disponible = hondoDisponibleMm(malla, ids[0]!, boca);
      if (disponible - -d < PARED_MIN_HUECO_MM) {
        const hasta = Math.max(0, Math.floor(disponible - PARED_MIN_HUECO_MM));
        const mide = Number.isFinite(disponible)
          ? ` (mide ${Math.round(disponible)} mm hasta la cara de enfrente; hasta ${hasta} mm deja ${PARED_MIN_HUECO_MM} mm de fondo)`
          : '';
        return falla(`${MOTIVO_ATRAVESARIA}${mide}`, 'atravesaria');
      }
    }
    const e = extruirRegion(m, ids, (v) => mul(norm(normales.get(v)!), d));
    m = e.malla;
    nuevasV.push(...e.vertices);
    nuevasC.push(...e.caras);
  }
  const caras = [...pedido.caras.filter((c, i, a) => a.indexOf(c) === i), ...nuevasC];
  return validarResultado({ ok: true, malla: m, nuevas: { vertices: nuevasV, caras } });
};

/** El hueco que atraviesa (D-97): resta del prisma de la boca de cada cara (encogida `margenMm`) de lado a lado de la pieza. */
function atravesarCaras(malla: MallaPieza, ids: readonly IdCara[], margenMm: number): ResultadoOperacion {
  const caja = cajaDeMalla(malla)!;
  const largo = Math.hypot(caja.max[0] - caja.min[0], caja.max[1] - caja.min[1], caja.max[2] - caja.min[2]) + 4;
  let m = malla;
  for (const id of ids) {
    const pos = posicionesDe(malla);
    const c = malla.caras.find((x) => x.id === id)!;
    const ps = c.v.map((i) => pos.get(i)!);
    const n = normalDe(c, pos);
    const esquinas = esquinasDe(ps).map((i) => ps[i]!);
    const boca = margenMm > 0 ? puntosEncogidos(esquinas, margenMm) : esquinas;
    if (!boca) return falla(MOTIVOS_EXTRUIR.margenNoCabe);
    // El prisma empieza 1 mm afuera de la cara y sale por el otro lado.
    const r = booleanaConSolido(
      m,
      'restar',
      prismaPoligonos(
        boca.map((p) => add(p, n)),
        mul(n, -largo),
      ),
    );
    if (!r.ok) return r;
    m = r.malla;
  }
  return { ok: true, malla: m, nuevas: { caras: m.caras.filter((c) => !malla.caras.some((x) => x.id === c.id)).map((c) => c.id) } };
}

/**
 * `OperacionBarrer` del contrato (criterio 14): las caras elegidas siguen el trazo, tramo a tramo (cada tramo es una extrusión trasladada: la cara no gira).
 * El primer punto tiene que estar sobre la primera cara (a `TOLERANCIA_PLANA_MM`) y cada tramo alejarse de todas las caras elegidas. Pura.
 */
export const barrer: OperacionBarrer = (malla: MallaPieza, pedido: PedidoBarrer): ResultadoOperacion => {
  const malCaras = revisarCaras(malla, pedido?.caras);
  if (malCaras) return falla(malCaras);
  const trazo = pedido.trazoMm;
  if (!Array.isArray(trazo) || trazo.length < 2) return falla(MOTIVOS_EXTRUIR.trazoCorto);
  if (!trazo.every((p) => Array.isArray(p) && p.length === 3 && p.every((x) => esEntero(x) && Math.abs(x) <= COORDENADA_MAX_MM)))
    return falla(MOTIVOS_EXTRUIR.muyLejos);
  const ids = [...new Set(pedido.caras)];
  const pos = posicionesDe(malla);
  const normales = ids.map((id) => normalDe(malla.caras.find((c) => c.id === id)!, pos));
  const primera = malla.caras.find((c) => c.id === ids[0])!;
  if (Math.abs(dot(normales[0]!, sub(trazo[0] as Vec3, pos.get(primera.v[0]!)!))) > TOLERANCIA_PLANA_MM) return falla(MOTIVOS_EXTRUIR.trazoLejos);
  let m = malla;
  const nuevasV: IdVertice[] = [];
  const nuevasC: IdCara[] = [];
  for (let k = 0; k + 1 < trazo.length; k++) {
    const delta = sub(trazo[k + 1] as Vec3, trazo[k] as Vec3);
    if (normales.some((n) => dot(n, delta) <= 0)) return falla(MOTIVOS_EXTRUIR.trazoVuelve);
    for (const region of regionesDeCaras(m, ids)) {
      const e = extruirRegion(
        m,
        region.map((c) => c.id),
        () => delta,
      );
      m = e.malla;
      nuevasV.push(...e.vertices);
      nuevasC.push(...e.caras);
    }
  }
  // Los vértices de tramos intermedios siguen en la malla (son los anillos del barrido); los que ya nadie usa se quitaron al extruir.
  const vivos = new Set(m.vertices.map((v) => v.id));
  return validarResultado({ ok: true, malla: m, nuevas: { vertices: nuevasV.filter((v) => vivos.has(v)), caras: [...ids, ...nuevasC] } });
};
