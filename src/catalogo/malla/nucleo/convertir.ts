// Núcleo de `malla-editable` (D-95, F11 · BL-T11-MALLA): pasar una pieza a malla en milímetros enteros.
// Una pieza de fábrica esculpible (paramétrica de caja), esculpida (puntos y huecos) o cortada sale de los triángulos de `construirEsculpido` (el mismo
// camino para las tres: la paramétrica es la esculpida sin tocar). Los triángulos se pasan a una malla de caras planas así:
// 1. redondeo al milímetro y soldadura de los vértices que caen en el mismo milímetro (vertex welding);
// 2. fuera los triángulos que quedan sin área;
// 3. arreglo de las uniones en T (T-junctions) que deja la resta del CSG: un vértice que cae sobre la arista de otra cara entra en esa cara;
// 4. fusión de los triángulos vecinos y coplanares en una sola cara (coplanar face merging) cuando su borde es un solo lazo sin agujeros;
// 5. ids estables: vértices ordenados por (z, y, x) y caras por hacia dónde miran (+X, −X, +Y, −Y, +Z, −Z) y su centro. La misma pieza da siempre los mismos
//    ids, y un Bloque da los mismos que `mallaCaja` del contrato.
// Si el resultado no pasa `validarMalla`, no se convierte: motivo legible y la pieza queda como estaba. Puro (sin three ni Rapier): se prueba en Node.
import type { DefinicionPieza } from '../../../contratos/catalogo';
import type { Vec3 } from '../../../contratos/comunes';
import type { CaraMalla, MallaPieza, ProblemaMalla, ResultadoOperacion, VerticeMalla, VerticeMm } from '../../../contratos/malla';
import { MM_POR_M, VERSION_MALLA, codigoDeProblema, validarMalla } from '../../../contratos/malla';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { esEsculpible } from '../../../contratos/seleccion';
import { construirEsculpido, esculpidoInicial } from '../../parametricas/esculpido';
import { parametrosEfectivos } from '../../parametricas/forma';
import { TOPE_TRIANGULOS_MALLA } from './topes';

/** El aviso que da la primera operación de F11 sobre una pieza (BL-P9 `Malla.md` 1: una vez; Deshacer la devuelve de fábrica). */
export const AVISO_PASO_A_MALLA = 'La pieza pasó a malla: ahora se moldea al milímetro. Deshacer la devuelve como estaba.';

/** Motivos legibles de por qué una pieza no pasa a malla (la pieza queda igual). */
export const MOTIVOS_A_MALLA = {
  sinDefinicion: 'no se conoce el tipo de esta pieza',
  funciona: 'esta pieza funciona (rueda, motor, actuador…): se mueve entera, no se moldea',
  esculpidaInvalida: 'la forma esculpida no es válida',
  sinTriangulos: 'la forma quedó sin caras',
} as const;

/** Cuánto puede apartarse del plano de su grupo (mm) un vértice de un triángulo para fusionarlo en la misma cara. La mitad de `TOLERANCIA_PLANA_MM`. */
const TOLERANCIA_FUSION_MM = 0.5;
/** Coseno mínimo entre normales para fusionar dos triángulos (~1,8°): al redondear al mm, un plano grande se tuerce un poco. */
const COS_FUSION = 0.9995;
/** Distancia máxima (mm) de un vértice a una arista para tomarlo como unión en T. Un punto que estaba sobre la arista se aparta a lo más √3/2 mm al redondear. */
const TOLERANCIA_T_MM = 0.9;

type Tri = readonly [Vec3, Vec3, Vec3];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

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

const unitaria = (n: Vec3): Vec3 | null => {
  const l = Math.hypot(n[0], n[1], n[2]);
  return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : null;
};

/** El orden de las caras por hacia dónde miran: +X, −X, +Y, −Y, +Z, −Z (el de `mallaCaja` del contrato). */
function claseDeNormal(n: Vec3): number {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  return ax * 2 + (n[ax]! >= 0 ? 0 : 1);
}

export type ResultadoTriangulos = { ok: true; malla: MallaPieza } | { ok: false; motivo: string; problema?: ProblemaMalla };

/**
 * Pasa una sopa de triángulos (en m, marco de la pieza, frente hacia afuera) a una `MallaPieza` en mm enteros con caras planas fusionadas e ids estables.
 * Valida el resultado (`validarMalla`, con el tope de triángulos si se da). Pura.
 */
export function mallaDeTriangulos(tris: readonly Tri[], opciones: { topeTriangulos?: number; escala?: number } = {}): ResultadoTriangulos {
  const escala = opciones.escala ?? MM_POR_M;
  // 1. Soldadura al mm.
  const ids = new Map<string, number>();
  const pos: Vec3[] = [];
  const idDe = (p: Vec3): number => {
    const q: Vec3 = [Math.round(p[0] * escala) || 0, Math.round(p[1] * escala) || 0, Math.round(p[2] * escala) || 0];
    const k = `${q[0]},${q[1]},${q[2]}`;
    let i = ids.get(k);
    if (i === undefined) (ids.set(k, (i = pos.length)), pos.push(q));
    return i;
  };
  // 2. Triángulos con área.
  let caras: number[][] = [];
  for (const t of tris) {
    const c = [idDe(t[0]), idDe(t[1]), idDe(t[2])];
    if (new Set(c).size < 3) continue;
    const n = cross(sub(pos[c[1]!]!, pos[c[0]!]!), sub(pos[c[2]!]!, pos[c[0]!]!));
    if (n[0] === 0 && n[1] === 0 && n[2] === 0) continue;
    caras.push(c);
  }
  if (caras.length === 0) return { ok: false, motivo: MOTIVOS_A_MALLA.sinTriangulos };

  // 3. Uniones en T.
  caras = arreglarUnionesEnT(caras, pos);
  // 4. Fusión de coplanares.
  caras = fusionarCoplanares(caras, pos);
  caras = quitarColineales(caras, pos);
  // 5. Ids estables.
  const malla = conIdsEstables(caras, pos);
  const v = validarMalla(malla, opciones.topeTriangulos !== undefined ? { topeTriangulos: opciones.topeTriangulos } : {});
  if (!v.ok) return { ok: false, motivo: v.motivo, problema: v.problema };
  return { ok: true, malla };
}

/** Inserta en cada arista los vértices que caen sobre ella (en orden), para que cada arista tenga su gemela en la cara de al lado. */
function arreglarUnionesEnT(caras: number[][], pos: readonly Vec3[]): number[][] {
  const usados = [...new Set(caras.flat())];
  // Vértices ordenados por x para descartar rápido por caja.
  const porX = usados.sort((a, b) => pos[a]![0] - pos[b]![0]);
  const xs = porX.map((i) => pos[i]![0]);
  const desde = (x: number) => {
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (xs[m]! < x) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const cache = new Map<string, number[]>();
  const sobreArista = (a: number, b: number): number[] => {
    const k = `${a}>${b}`;
    const hecho = cache.get(k);
    if (hecho) return hecho;
    const pa = pos[a]!;
    const pb = pos[b]!;
    const d = sub(pb, pa);
    const l2 = dot(d, d);
    const r: { i: number; t: number }[] = [];
    const lo = Math.min(pa[0], pb[0]) - TOLERANCIA_T_MM;
    const hi = Math.max(pa[0], pb[0]) + TOLERANCIA_T_MM;
    for (let j = desde(lo); j < porX.length && xs[j]! <= hi; j++) {
      const i = porX[j]!;
      if (i === a || i === b) continue;
      const p = pos[i]!;
      if (p[1] < Math.min(pa[1], pb[1]) - TOLERANCIA_T_MM || p[1] > Math.max(pa[1], pb[1]) + TOLERANCIA_T_MM) continue;
      if (p[2] < Math.min(pa[2], pb[2]) - TOLERANCIA_T_MM || p[2] > Math.max(pa[2], pb[2]) + TOLERANCIA_T_MM) continue;
      const ap = sub(p, pa);
      const t = dot(ap, d) / l2;
      if (t <= 1e-9 || t >= 1 - 1e-9) continue;
      const c = cross(ap, d);
      if (dot(c, c) / l2 > TOLERANCIA_T_MM * TOLERANCIA_T_MM) continue;
      r.push({ i, t });
    }
    const out = r.sort((x, y) => x.t - y.t).map((x) => x.i);
    cache.set(k, out);
    return out;
  };
  return caras.map((c) => {
    const out: number[] = [];
    for (let k = 0; k < c.length; k++) {
      const a = c[k]!;
      const b = c[(k + 1) % c.length]!;
      out.push(a, ...sobreArista(a, b));
    }
    return out;
  });
}

/** Junta en una sola cara los grupos de caras vecinas y coplanares cuyo borde es un solo lazo simple (sin agujeros). Las demás quedan como estaban. */
function fusionarCoplanares(caras: number[][], pos: readonly Vec3[]): number[][] {
  const normales = caras.map((c) => unitaria(newell(c.map((i) => pos[i]!))));
  const vecinas = new Map<string, number[]>();
  caras.forEach((c, f) => {
    for (let k = 0; k < c.length; k++) {
      const a = c[k]!;
      const b = c[(k + 1) % c.length]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const l = vecinas.get(key) ?? [];
      l.push(f);
      vecinas.set(key, l);
    }
  });
  const grupo = new Array<number>(caras.length).fill(-1);
  const grupos: number[][] = [];
  // La semilla de cada grupo es la cara más grande que queda: su normal es la que menos torció el redondeo.
  const areas = caras.map((c) => Math.hypot(...newell(c.map((i) => pos[i]!))));
  const orden = caras.map((_, f) => f).sort((a, b) => areas[b]! - areas[a]! || a - b);
  for (const s of orden) {
    if (grupo[s] !== -1) continue;
    const ns = normales[s];
    const g = grupos.length;
    grupos.push([s]);
    grupo[s] = g;
    if (!ns) continue;
    const ds = dot(ns, pos[caras[s]![0]!]!);
    const cola = [s];
    while (cola.length) {
      const f = cola.pop()!;
      const c = caras[f]!;
      for (let k = 0; k < c.length; k++) {
        const a = c[k]!;
        const b = c[(k + 1) % c.length]!;
        for (const o of vecinas.get(a < b ? `${a}-${b}` : `${b}-${a}`) ?? []) {
          if (grupo[o] !== -1) continue;
          const no = normales[o];
          if (!no || dot(no, ns) < COS_FUSION) continue;
          if (caras[o]!.some((i) => Math.abs(dot(ns, pos[i]!) - ds) > TOLERANCIA_FUSION_MM)) continue;
          grupo[o] = g;
          grupos[g]!.push(o);
          cola.push(o);
        }
      }
    }
  }
  const out: number[][] = [];
  for (const g of grupos) {
    if (g.length === 1) {
      out.push(caras[g[0]!]!);
      continue;
    }
    const lazo = bordeDeGrupo(g.map((f) => caras[f]!));
    if (lazo) out.push(lazo);
    else for (const f of g) out.push(caras[f]!);
  }
  return out;
}

/** El borde de un grupo de caras como un solo lazo dirigido, o null si el borde no es un lazo simple (agujero, varios trozos, vértice tocado dos veces). */
function bordeDeGrupo(caras: readonly number[][]): number[] | null {
  const dirigidas = new Set<string>();
  for (const c of caras) for (let k = 0; k < c.length; k++) dirigidas.add(`${c[k]}>${c[(k + 1) % c.length]}`);
  const siguiente = new Map<number, number>();
  let total = 0;
  for (const c of caras)
    for (let k = 0; k < c.length; k++) {
      const a = c[k]!;
      const b = c[(k + 1) % c.length]!;
      if (dirigidas.has(`${b}>${a}`)) continue;
      if (siguiente.has(a)) return null;
      siguiente.set(a, b);
      total++;
    }
  if (total < 3) return null;
  const inicio = siguiente.keys().next().value as number;
  const lazo = [inicio];
  for (let v = siguiente.get(inicio)!; v !== inicio; v = siguiente.get(v)!) {
    if (v === undefined || lazo.length > total) return null;
    lazo.push(v);
  }
  return lazo.length === total ? lazo : null;
}

/**
 * Quita los vértices que sobran: los que tocan solo dos caras y quedan en línea recta entre sus dos vecinos en ambas (lo que deja la unión en T de un corte
 * en una arista que después se fusionó). La forma no cambia más que el redondeo.
 */
function quitarColineales(caras: number[][], pos: readonly Vec3[]): number[][] {
  const out = caras.map((c) => [...c]);
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const deVertice = new Map<number, number[]>();
    out.forEach((c, f) => c.forEach((v) => deVertice.set(v, [...(deVertice.get(v) ?? []), f])));
    let cambio = false;
    for (const [v, fs] of deVertice) {
      if (fs.length !== 2) continue;
      const vecinos = fs.map((f) => {
        const c = out[f]!;
        const k = c.indexOf(v);
        return [c[(k + c.length - 1) % c.length]!, c[(k + 1) % c.length]!] as const;
      });
      const [a, b] = vecinos[0]!;
      const [c2, d2] = vecinos[1]!;
      if (!(a === d2 && b === c2)) continue;
      if (out[fs[0]!]!.length <= 3 || out[fs[1]!]!.length <= 3) continue;
      const ab = sub(pos[b]!, pos[a]!);
      const av = sub(pos[v]!, pos[a]!);
      const l2 = dot(ab, ab);
      const t = dot(av, ab) / l2;
      const cr = cross(av, ab);
      if (t <= 0 || t >= 1 || dot(cr, cr) / l2 > 0.25) continue;
      for (const f of fs) out[f] = out[f]!.filter((x) => x !== v);
      cambio = true;
    }
    if (!cambio) break;
  }
  return out;
}

/** Numera la malla: vértices usados por (z, y, x), caras por clase de normal y centro, cada cara empezando por su vértice de id menor. */
function conIdsEstables(caras: number[][], pos: readonly Vec3[]): MallaPieza {
  const usados = [...new Set(caras.flat())].sort((a, b) => {
    const p = pos[a]!;
    const q = pos[b]!;
    return p[2] - q[2] || p[1] - q[1] || p[0] - q[0];
  });
  const nuevo = new Map(usados.map((i, k) => [i, k]));
  const vertices: VerticeMalla[] = usados.map((i, k) => ({ id: k, p: [...pos[i]!] as VerticeMm }));
  const conClave = caras.map((c) => {
    const v = c.map((i) => nuevo.get(i)!);
    const m = v.indexOf(Math.min(...v));
    const rot = [...v.slice(m), ...v.slice(0, m)];
    const ps = rot.map((i) => vertices[i]!.p as Vec3);
    const centro: Vec3 = [0, 1, 2].map((e) => ps.reduce((s, p) => s + p[e]!, 0) / ps.length) as Vec3;
    return { v: rot, clase: claseDeNormal(newell(ps)), centro };
  });
  conClave.sort((a, b) => a.clase - b.clase || a.centro[2] - b.centro[2] || a.centro[1] - b.centro[1] || a.centro[0] - b.centro[0] || a.v[0]! - b.v[0]!);
  const base = vertices.length;
  const lista: CaraMalla[] = conClave.map((c, k) => ({ id: base + k, v: c.v }));
  return { version: VERSION_MALLA, vertices, caras: lista, siguienteId: base + lista.length };
}

/**
 * Pasa una pieza a malla (`ConvertirAMalla` del contrato, criterio 12). Una pieza que ya tiene malla la devuelve tal cual (sin `pasoAMalla`). Una de fábrica
 * esculpible, esculpida o cortada sale en mm enteros, validada, con `pasoAMalla: true` y el aviso. Una que funciona, sin definición o con una forma que no
 * da una malla válida no pasa: motivo legible, y quien llama deja la pieza igual. No cambia la pieza. Pura.
 */
export function aMalla(pieza: PiezaColocada, def: DefinicionPieza | undefined, opciones: { topeTriangulos?: number } = {}): ResultadoOperacion {
  if (pieza.malla) return { ok: true, malla: structuredClone(pieza.malla) };
  if (!def) return { ok: false, motivo: MOTIVOS_A_MALLA.sinDefinicion };
  if (!esEsculpible(def)) return { ok: false, motivo: MOTIVOS_A_MALLA.funciona };
  const esculpido = pieza.esculpido ?? esculpidoInicial(def, parametrosEfectivos(def, pieza.parametros));
  const e = construirEsculpido(def, esculpido);
  if (!e.valido) return { ok: false, motivo: e.motivo ? `${MOTIVOS_A_MALLA.esculpidaInvalida}: ${e.motivo}` : MOTIVOS_A_MALLA.esculpidaInvalida };
  const r = mallaDeTriangulos(e.triangulos, { topeTriangulos: opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA });
  if (!r.ok) {
    const codigo = r.problema ? codigoDeProblema(r.problema) : null;
    return { ok: false, motivo: r.motivo, ...(r.problema ? { problema: r.problema } : {}), ...(codigo ? { codigo } : {}) };
  }
  return { ok: true, malla: r.malla, pasoAMalla: true, avisos: [AVISO_PASO_A_MALLA] };
}
