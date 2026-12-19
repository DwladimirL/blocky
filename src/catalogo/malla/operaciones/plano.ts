// Nodo `operaciones-malla` (D-95, BL-VR-9): el corte por un plano. Quita de la malla todo lo que queda del lado al que apunta la normal y cierra el corte con
// su tapa, para que la pieza siga cerrada (pasa `validarMalla`). Recupera «Corte plano» y «Cortar con línea» de F10 dentro de Malla · Cuchilla · Plano.
//
// Camino: primero un recorte propio (cada cara se recorta contra el plano, cada arista cortada da un vértice nuevo al mm que comparten sus dos caras, y los
// bordes que quedan abiertos en el plano se cierran con la tapa: un polígono por vuelta, o en triángulos si el polígono no queda plano al redondear). Es
// rápido y no junta caras: en una pieza curva densa no se abre como la resta. Si el recorte no deja una malla válida (la tapa tendría un agujero, la pieza
// queda en dos), se prueba la resta del CSG: el lado que se quita es un prisma recto grande (`prismaPoligonos`) apoyado en el plano y que envuelve toda la pieza de ese lado; se resta con
// `booleanaConSolido` (CSG propio, ids conservados, D-101). Antes de restar se mira dónde caen los vértices: si ninguno pasa el plano, no hay corte; si todos
// lo pasan, el corte se llevaría la pieza entera. El plano se da por un eje (X, Y, Z) con distancia e inclinación, por una cara, o por una línea en una vista
// exacta (la misma regla que `cortarConLinea` de `src/editor/esculpir.ts`: el plano contiene la línea y la dirección de la vista). Todo en mm, marco de la
// pieza. Puro (sin three ni Rapier): se prueba en Node.
import type { Vec3 } from '../../../contratos/comunes';
import type { IdCara, MallaPieza, ResultadoOperacion, VerticeMm } from '../../../contratos/malla';
import { normalDeCara, triangulosDeMalla, validarMalla, VERSION_MALLA } from '../../../contratos/malla';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { orejas, type P2 } from '../../parametricas/triangular';
import { booleanaConSolido, conservarIds, idsNuevos, prismaPoligonos } from './booleanas';

/**
 * El pedido de un corte por plano (tipo local, como `PedidoCuchillaB`: no está en `src/contratos/malla.ts`). `puntoMm` es un punto del plano y `normal`
 * apunta hacia el lado que se quita (no hace falta que sea unitaria), en mm y en el marco de la pieza.
 */
export interface PedidoCortePlano {
  puntoMm: Vec3;
  normal: Vec3;
}

export const MOTIVOS_CORTE_PLANO = {
  noCorta: 'el plano no corta la pieza',
  todo: 'el corte se llevaría toda la pieza',
  tope: 'pasaría el tope de triángulos',
  sinDireccion: 'el plano no tiene dirección: traza una línea más larga o elige otro eje',
} as const;

/** Lo que un vértice tiene que pasar el plano (mm) para contar como cortado: menos que eso es rozarlo (un plano tangente a una cara no corta). */
export const TOLERANCIA_CORTE_MM = 1;

/** Lo que el prisma del corte sobra alrededor de la pieza (mm): así sus paredes nunca rozan la malla. */
const MARGEN_PRISMA_MM = 200;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const escalar = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const sumar = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** La normal unitaria del pedido, o null si no tiene largo. Pura. */
export function normalUnitaria(n: Vec3): Vec3 | null {
  const l = Math.hypot(...n);
  return l > 1e-9 && Number.isFinite(l) ? [n[0] / l, n[1] / l, n[2] / l] : null;
}

/** Cuánto pasa el vértice más lejano a cada lado del plano (mm; `fuera` es el lado de la normal, el que se quita). Pura. */
export function ladosDelPlano(m: Pick<MallaPieza, 'vertices'>, pedido: PedidoCortePlano): { fueraMm: number; dentroMm: number } | null {
  const n = normalUnitaria(pedido.normal);
  if (!n) return null;
  let fuera = -Infinity;
  let dentro = -Infinity;
  for (const v of m.vertices) {
    const d = dot(sub(v.p as Vec3, pedido.puntoMm), n);
    fuera = Math.max(fuera, d);
    dentro = Math.max(dentro, -d);
  }
  return { fueraMm: fuera, dentroMm: dentro };
}

/** Dos direcciones unitarias que, con `n`, forman una base. Pura. */
function base(n: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalUnitaria(cross(n, ref))!;
  return [u, cross(n, u)];
}

/**
 * El corte por plano: lo que queda del lado opuesto a la normal, cerrado con la tapa del corte. Motivos en palabras: «el plano no corta la pieza» (ningún
 * vértice pasa el plano más de `TOLERANCIA_CORTE_MM`), «el corte se llevaría toda la pieza» (todos lo pasan), «pasaría el tope de triángulos», y los de la
 * resta (por ejemplo «la resta parte la pieza en dos»). La malla de entrada no cambia nunca. Pura.
 */
export function cortarPorPlano(m: MallaPieza, pedido: PedidoCortePlano, opciones: { topeTriangulos?: number } = {}): ResultadoOperacion {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const n = normalUnitaria(pedido.normal);
  if (!n || pedido.puntoMm.some((x) => !Number.isFinite(x))) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.sinDireccion };
  const lados = ladosDelPlano(m, { puntoMm: pedido.puntoMm, normal: n })!;
  if (lados.fueraMm <= TOLERANCIA_CORTE_MM) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta };
  if (lados.dentroMm <= TOLERANCIA_CORTE_MM) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.todo };
  // El prisma: un cuadrado en el plano, centrado en la proyección del centro de la pieza, que la cubre con margen, barrido hacia el lado que se quita.
  let min: Vec3 = [Infinity, Infinity, Infinity];
  let max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const v of m.vertices) {
    min = min.map((x, i) => Math.min(x, v.p[i]!)) as Vec3;
    max = max.map((x, i) => Math.max(x, v.p[i]!)) as Vec3;
  }
  const centro = escalar(sumar(min, max), 0.5);
  const enPlano = sumar(centro, escalar(n, -dot(sub(centro, pedido.puntoMm), n)));
  const medio = Math.hypot(...sub(max, min)) + MARGEN_PRISMA_MM;
  const [u, w] = base(n);
  const esquina = (a: number, b: number) => sumar(enPlano, sumar(escalar(u, a * medio), escalar(w, b * medio)));
  const contorno = [esquina(-1, -1), esquina(1, -1), esquina(1, 1), esquina(-1, 1)];
  const prisma = prismaPoligonos(contorno, escalar(n, lados.fueraMm + MARGEN_PRISMA_MM));
  const propio = recortar(m, { puntoMm: pedido.puntoMm, normal: n }, tope);
  if (propio.ok) return propio;
  const r = booleanaConSolido(m, 'restar', prisma);
  if (!r.ok && propio.motivo !== MOTIVO_RECORTE_SIN_TAPA) return propio;
  if (!r.ok) return r.problema === 'tope' ? { ok: false, motivo: MOTIVOS_CORTE_PLANO.tope, problema: 'tope', codigo: 'no-cabe' } : r;
  if (triangulosDeMalla(r.malla) > tope) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.tope, problema: 'tope', codigo: 'no-cabe' };
  return r;
}

// — Recorte propio —

/** Un vértice que queda a menos de esto del plano (mm) cuenta como sobre el plano: no se crea otro al lado (sin astillas). */
const SOBRE_PLANO_MM = 0.5;
const MOTIVO_RECORTE_SIN_TAPA = 'la tapa del corte tendría un agujero';

/**
 * Recorta la malla contra el plano (lo del lado de la normal se va) y cierra con la tapa. Devuelve la malla validada (con `validarMalla` y el tope) o el
 * motivo; con `MOTIVO_RECORTE_SIN_TAPA` si la tapa no se sabe cerrar aquí (vueltas una dentro de otra) y conviene la resta. Pura.
 */
function recortar(m: MallaPieza, pedido: { puntoMm: Vec3; normal: Vec3 }, tope: number): ResultadoOperacion {
  const n = pedido.normal;
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  const s = new Map<number, number>();
  for (const v of m.vertices) {
    const d = dot(sub(v.p as Vec3, pedido.puntoMm), n);
    s.set(v.id, Math.abs(d) < SOBRE_PLANO_MM ? 0 : d);
  }
  // Vértices de la malla nueva: los que quedan (con su id) y los nuevos de las aristas cortadas (ids temporales negativos, uno por lugar).
  const nuevosPorArista = new Map<string, number>();
  const nuevosPorLugar = new Map<string, number>();
  const posNueva = new Map<number, VerticeMm>();
  let temporal = -1;
  const enArista = (a: number, b: number): number => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    const ya = nuevosPorArista.get(k);
    if (ya !== undefined) return ya;
    const pa = pos.get(a)!;
    const pb = pos.get(b)!;
    const sa = s.get(a)!;
    const t = sa / (sa - s.get(b)!);
    const p = [0, 1, 2].map((i) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * t) || 0) as VerticeMm;
    const lugar = p.join(',');
    let id = nuevosPorLugar.get(lugar);
    if (id === undefined) (id = temporal--), nuevosPorLugar.set(lugar, id), posNueva.set(id, p);
    nuevosPorArista.set(k, id);
    return id;
  };
  const caras: number[][] = [];
  let cambio = false;
  for (const c of m.caras) {
    const vs = c.v;
    if (vs.every((v) => s.get(v)! <= 0)) {
      caras.push([...vs]);
      continue;
    }
    cambio = true;
    if (vs.every((v) => s.get(v)! >= 0)) continue;
    const out: number[] = [];
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i]!;
      const b = vs[(i + 1) % vs.length]!;
      const sa = s.get(a)!;
      const sb = s.get(b)!;
      if (sa <= 0) out.push(a);
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) out.push(enArista(a, b));
    }
    const limpia = out.filter((v, i) => v !== out[(i + 1) % out.length]);
    if (new Set(limpia).size >= 3) caras.push(limpia);
  }
  if (!cambio) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta };
  // Bordes abiertos (una sola cara los usa): forman las vueltas de la tapa, recorridas al revés.
  const usos = new Map<string, number>();
  for (const c of caras) for (let i = 0; i < c.length; i++) usos.set(`${c[i]}>${c[(i + 1) % c.length]}`, 1 + (usos.get(`${c[i]}>${c[(i + 1) % c.length]}`) ?? 0));
  const siguiente = new Map<number, number[]>();
  for (const c of caras)
    for (let i = 0; i < c.length; i++) {
      const a = c[i]!;
      const b = c[(i + 1) % c.length]!;
      if (!usos.has(`${b}>${a}`)) siguiente.set(b, [...(siguiente.get(b) ?? []), a]);
    }
  const vueltas: number[][] = [];
  for (const inicio of [...siguiente.keys()]) {
    while ((siguiente.get(inicio)?.length ?? 0) > 0) {
      const vuelta = [inicio];
      let actual = siguiente.get(inicio)!.shift()!;
      let guardas = 0;
      while (actual !== inicio && guardas++ < 100_000) {
        vuelta.push(actual);
        const sig = siguiente.get(actual);
        if (!sig?.length) return { ok: false, motivo: MOTIVO_RECORTE_SIN_TAPA };
        actual = sig.shift()!;
      }
      if (vuelta.length >= 3) vueltas.push(vuelta);
    }
  }
  const p3 = (id: number): Vec3 => (posNueva.get(id) ?? pos.get(id)!) as Vec3;
  // Una vuelta dentro de otra es una tapa con agujero: aquí no se cierra.
  const [u, w] = base(n);
  const en2 = (id: number): P2 => [dot(p3(id), u), dot(p3(id), w)];
  const dentro = (p: P2, poli: P2[]) => {
    let si = false;
    for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
      const a = poli[i]!;
      const b = poli[j]!;
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) si = !si;
    }
    return si;
  };
  const planas = vueltas.map((v) => v.map(en2));
  for (let i = 0; i < vueltas.length; i++) for (let j = 0; j < vueltas.length; j++) if (i !== j && dentro(planas[i]![0]!, planas[j]!)) return { ok: false, motivo: MOTIVO_RECORTE_SIN_TAPA };
  const armar = (tapas: number[][]): MallaPieza => {
    const todas = [...caras, ...tapas];
    const usados = new Set(todas.flat());
    const ids = new Map<number, number>();
    let k = 0;
    const vertices = [...usados].map((id) => (ids.set(id, k), { id: k++, p: [...(posNueva.get(id) ?? (pos.get(id) as VerticeMm))] as VerticeMm }));
    return { version: VERSION_MALLA, vertices, caras: todas.map((c) => ({ id: k++, v: c.map((x) => ids.get(x)!) })), siguienteId: k };
  };
  const conTope = (nueva: MallaPieza): ResultadoOperacion => {
    if (triangulosDeMalla(nueva) > tope) return { ok: false, motivo: MOTIVOS_CORTE_PLANO.tope, problema: 'tope', codigo: 'no-cabe' };
    const v = validarMalla(nueva, { topeTriangulos: tope });
    if (!v.ok) return { ok: false, motivo: v.motivo, problema: v.problema };
    const malla = conservarIds(m, nueva);
    return { ok: true, malla, nuevas: idsNuevos(m, malla) };
  };
  // La tapa como un polígono por vuelta; si al redondear al mm no queda plano, en triángulos (por orejas, en el plano del corte).
  const r = conTope(armar(vueltas));
  if (r.ok || r.problema !== 'noPlana') return r;
  const tris: number[][] = [];
  for (let i = 0; i < vueltas.length; i++) {
    const t = orejas(planas[i]!, vueltas[i]!.map((_, k) => k));
    if (!t) return r;
    for (const tri of t) tris.push(tri.map((k) => vueltas[i]![k]!));
  }
  return conTope(armar(tris));
}

// — Cómo se da el plano —

export type EjeCorte = 'x' | 'y' | 'z';

const EJES: Record<EjeCorte, { n: Vec3; giro: Vec3 }> = {
  // La inclinación gira la normal alrededor de otro eje: X se inclina hacia Y (alrededor de Z); Y y Z se inclinan alrededor de X.
  x: { n: [1, 0, 0], giro: [0, 0, 1] },
  y: { n: [0, 1, 0], giro: [1, 0, 0] },
  z: { n: [0, 0, 1], giro: [1, 0, 0] },
};

/** Gira `v` alrededor del eje unitario `k` (Rodrigues), en grados. Pura. */
export function girarAlrededor(v: Vec3, k: Vec3, grados: number): Vec3 {
  const a = (grados * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const kxv = cross(k, v);
  const kv = dot(k, v);
  return [0, 1, 2].map((i) => v[i]! * c + kxv[i]! * s + k[i]! * kv * (1 - c)) as Vec3;
}

/** El centro de la caja de la malla (mm). Pura. */
export function centroDeMalla(m: Pick<MallaPieza, 'vertices'>): Vec3 {
  if (!m.vertices.length) return [0, 0, 0];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const v of m.vertices) for (let i = 0; i < 3; i++) (min[i] = Math.min(min[i]!, v.p[i]!), (max[i] = Math.max(max[i]!, v.p[i]!)));
  return [0, 1, 2].map((i) => (min[i]! + max[i]!) / 2) as Vec3;
}

/**
 * Un plano por un eje de la pieza: perpendicular a X, Y o Z, a `distanciaMm` del centro de la pieza a lo largo del eje, inclinado `inclinacionGrados`. La
 * normal (el lado que se quita) mira hacia +eje; `invertir` la da vuelta. Pura.
 */
export function planoPorEje(m: Pick<MallaPieza, 'vertices'>, eje: EjeCorte, distanciaMm: number, inclinacionGrados: number, invertir = false): PedidoCortePlano {
  const e = EJES[eje];
  const c = centroDeMalla(m);
  const punto = sumar(c, escalar(e.n, distanciaMm));
  const n = girarAlrededor(e.n, e.giro, inclinacionGrados);
  return { puntoMm: punto, normal: invertir ? escalar(n, -1) : n };
}

/**
 * Un plano por una cara: paralelo a ella y `distanciaMm` hacia adentro de la pieza, inclinado `inclinacionGrados` (pivote en el centro de la cara). Quita la
 * tajada de afuera, la de la cara; `invertir` quita el resto. null si la cara no existe o no tiene normal. Pura.
 */
export function planoPorCara(m: Pick<MallaPieza, 'vertices' | 'caras'>, cara: IdCara, distanciaMm: number, inclinacionGrados: number, invertir = false): PedidoCortePlano | null {
  const c = m.caras.find((x) => x.id === cara);
  const n0 = normalDeCara(m, cara);
  if (!c || !n0) return null;
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  const centro = escalar(c.v.reduce<Vec3>((a, id) => sumar(a, pos.get(id)!), [0, 0, 0]), 1 / c.v.length);
  const [u] = base(n0);
  const n = girarAlrededor(n0, u, inclinacionGrados);
  return { puntoMm: sub(centro, escalar(n0, distanciaMm)), normal: invertir ? escalar(n, -1) : n };
}

/**
 * Un plano por una línea en una vista exacta (la regla de `cortarConLinea`): contiene la línea de `aMm` a `bMm` y la dirección de la vista `vista`. Solo
 * cuenta lo que la línea avanza de través a la vista; con menos de 20 mm, null. La normal sale de línea × vista; quien llama elige el lado. Pura.
 */
export function planoPorLinea(aMm: Vec3, bMm: Vec3, vista: Vec3): PedidoCortePlano | null {
  const lv = normalUnitaria(vista);
  if (!lv) return null;
  const l = sub(bMm, aMm);
  const deTraves = sub(l, escalar(lv, dot(l, lv)));
  if (Math.hypot(...deTraves) < 20) return null;
  const n = normalUnitaria(cross(deTraves, lv));
  return n ? { puntoMm: aMm, normal: n } : null;
}

/** El reflejo del plano en el plano X = 0 de la pieza (el espejo sobre sí misma, D-92). Pura. */
export function reflejarPlanoX(p: PedidoCortePlano): PedidoCortePlano {
  return { puntoMm: [-p.puntoMm[0] || 0, p.puntoMm[1], p.puntoMm[2]], normal: [-p.normal[0] || 0, p.normal[1], p.normal[2]] };
}

/** ¿Son el mismo plano con el mismo lado (punto sobre el otro y normales iguales)? Pura. */
export function mismoPlano(a: PedidoCortePlano, b: PedidoCortePlano): boolean {
  const na = normalUnitaria(a.normal);
  const nb = normalUnitaria(b.normal);
  if (!na || !nb) return false;
  return dot(na, nb) > 1 - 1e-6 && Math.abs(dot(sub(b.puntoMm, a.puntoMm), na)) < 0.5;
}

/** ¿Es el plano X = 0 mismo, con cualquier lado? (su reflejo quitaría lo que queda). Pura. */
export function esPlanoCentral(p: PedidoCortePlano): boolean {
  const n = normalUnitaria(p.normal);
  return !!n && Math.abs(Math.abs(n[0]) - 1) < 1e-6 && Math.abs(p.puntoMm[0]) < 0.5;
}

/**
 * El corte con espejo sobre sí misma: corta por el plano y luego por su reflejo en X = 0 (si es otro plano y aún corta lo que queda). Si el reflejo no corta,
 * queda el primer corte. Pura.
 */
export function cortarPorPlanoConEspejo(m: MallaPieza, pedido: PedidoCortePlano, opciones: { topeTriangulos?: number } = {}): ResultadoOperacion {
  const r1 = cortarPorPlano(m, pedido, opciones);
  if (!r1.ok) return r1;
  const ref = reflejarPlanoX(pedido);
  if (mismoPlano(pedido, ref) || esPlanoCentral(pedido)) return r1;
  const r2 = cortarPorPlano(r1.malla, ref, opciones);
  if (!r2.ok) return r2.motivo === MOTIVOS_CORTE_PLANO.noCorta ? r1 : r2;
  const nuevas = {
    vertices: [...new Set([...(r1.nuevas?.vertices ?? []), ...(r2.nuevas?.vertices ?? [])])].filter((v) => r2.malla.vertices.some((x) => x.id === v)),
    caras: [...new Set([...(r1.nuevas?.caras ?? []), ...(r2.nuevas?.caras ?? [])])].filter((c) => r2.malla.caras.some((x) => x.id === c)),
  };
  return { ...r2, nuevas };
}
