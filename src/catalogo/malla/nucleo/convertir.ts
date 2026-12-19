// Núcleo de `malla-editable` (D-95, F11 · BL-T11-MALLA): pasar una pieza a malla en milímetros enteros.
// Una pieza de fábrica esculpible (paramétrica de caja), esculpida (puntos y huecos) o cortada sale de los triángulos de `construirEsculpido` (el mismo
// camino para las tres: la paramétrica es la esculpida sin tocar). Los triángulos se pasan a una malla de caras planas así:
// 1. soldadura fina en decimales (lo que está a menos de 0,001 mm es el mismo punto) y fuera los triángulos sin área;
// 2. arreglo de las uniones en T (T-junctions) que deja la resta del CSG, en decimales: un vértice que cae sobre la arista de otra cara entra en esa cara
//    (BL-T11-NUCLEO2: antes se buscaba con 0,9 mm sobre los puntos ya redondeados y un triángulo fino recibía su propio vértice);
// 3. redondeo al milímetro y soldadura de lo que cae en el mismo milímetro (vertex welding); las caras que el redondeo deja sin área o dadas vuelta se
//    colapsan por su arista más corta (edge collapse), las pellizcadas se parten en lazos, los pares opuestos se cancelan y las torcidas se triangulan;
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
 *
 * BL-T11-NUCLEO2: las uniones en T se buscan en decimales, antes de redondear al mm (con el redondeo, un punto se aparta hasta √3/2 mm y un triángulo fino
 * recibía su propio vértice o el de una esquina dos veces). Después del redondeo se arregla lo que el redondeo rompe: vértices seguidos repetidos, caras
 * pellizcadas, caras sin área (*sliver*: su vértice pasa a la cara vecina) y pares de caras opuestas.
 */
export function mallaDeTriangulos(tris: readonly Tri[], opciones: { topeTriangulos?: number; escala?: number } = {}): ResultadoTriangulos {
  const escala = opciones.escala ?? MM_POR_M;
  // 1. Soldadura fina en decimales (mm sin redondear).
  const fina = soldaduraFina();
  // 2. Triángulos con área en decimales.
  let caras: number[][] = [];
  for (const t of tris) {
    const c = t.map((p) => fina.id([p[0] * escala, p[1] * escala, p[2] * escala]));
    if (new Set(c).size < 3) continue;
    const ps = c.map((i) => fina.pos[i]!);
    const n = cross(sub(ps[1]!, ps[0]!), sub(ps[2]!, ps[0]!));
    if (dot(n, n) <= 4 * AREA_MIN_DECIMALES_MM2 * AREA_MIN_DECIMALES_MM2) continue;
    caras.push(c);
  }
  if (caras.length === 0) return { ok: false, motivo: MOTIVOS_A_MALLA.sinTriangulos };

  // 3. Uniones en T, en decimales.
  caras = arreglarUnionesEnT(caras, fina.pos, TOLERANCIA_T_DECIMALES_MM);
  // 4. Redondeo al mm y soldadura de lo que cae en el mismo mm.
  const ids = new Map<string, number>();
  const pos: Vec3[] = [];
  const aMm = fina.pos.map((p) => {
    const q: Vec3 = [Math.round(p[0]) || 0, Math.round(p[1]) || 0, Math.round(p[2]) || 0];
    const k = `${q[0]},${q[1]},${q[2]}`;
    let i = ids.get(k);
    if (i === undefined) (ids.set(k, (i = pos.length)), pos.push(q));
    return i;
  });
  colapsarVolteadas(caras, fina.pos, aMm, pos);
  caras = caras.flatMap((c) => lazosSimples(c.map((i) => aMm[i]!)));
  // 5. Lo que rompe el redondeo.
  caras = quitarCarasSinArea(caras, pos);
  caras = quitarCarasOpuestas(caras);
  caras = caras.flatMap((c) => enPlano(c, pos));
  if (caras.length === 0) return { ok: false, motivo: MOTIVOS_A_MALLA.sinTriangulos };
  // 6. Fusión de coplanares.
  caras = fusionarCoplanares(caras, pos);
  caras = quitarColineales(caras, pos);
  // 7. Ids estables.
  const malla = conIdsEstables(caras, pos);
  const v = validarMalla(malla, opciones.topeTriangulos !== undefined ? { topeTriangulos: opciones.topeTriangulos } : {});
  if (!v.ok) return { ok: false, motivo: v.motivo, problema: v.problema };
  return { ok: true, malla };
}

/** Puntos en decimales a menos de esto (mm) son el mismo vértice: el ruido de coma flotante del CSG (un mismo punto calculado en dos polígonos). */
export const SOLDAR_DECIMALES_MM = 1e-3;
/** Distancia máxima (mm, en decimales) de un vértice a una arista para tomarlo como unión en T: el mismo ruido que la soldadura fina. */
export const TOLERANCIA_T_DECIMALES_MM = 1e-3;
/** Un triángulo con menos área que esto (mm², en decimales) no cuenta: tres puntos en línea. */
const AREA_MIN_DECIMALES_MM2 = 1e-6;

/**
 * Una cara que el redondeo dio vuelta (su normal en mm enteros apunta al revés que en decimales: un triángulo fino cuyo vértice cruzó la arista de
 * enfrente) dobla la superficie y la malla se cruza consigo misma. Se colapsa su arista más corta (*edge collapse*: sus dos puntas pasan a ser el mismo
 * vértice, el de id menor), y se repite hasta que no queda ninguna. Cambia `aMm` en sitio.
 */
function colapsarVolteadas(caras: readonly number[][], fina: readonly Vec3[], aMm: number[], pos: readonly Vec3[]): void {
  const normalesFinas = caras.map((c) => newell(c.map((i) => fina[i]!)));
  const destino = new Map<number, number>();
  const raiz = (i: number): number => {
    let r = i;
    while (destino.has(r)) r = destino.get(r)!;
    return r;
  };
  for (let vuelta = 0; vuelta < 16; vuelta++) {
    let cambio = false;
    caras.forEach((c, f) => {
      const v = c.map((i) => raiz(aMm[i]!));
      const distintos = [...new Set(v)];
      if (distintos.length < 3) return;
      const nr = newell(v.map((i) => pos[i]!));
      const cero = nr[0] === 0 && nr[1] === 0 && nr[2] === 0;
      if (!cero && dot(nr, normalesFinas[f]!) >= 0) return;
      let mejor: [number, number] | null = null;
      let largo = Infinity;
      for (let k = 0; k < v.length; k++) {
        const a = v[k]!;
        const b = v[(k + 1) % v.length]!;
        if (a === b) continue;
        const d = sub(pos[a]!, pos[b]!);
        const l = dot(d, d);
        if (l < largo) (largo = l), (mejor = [a, b]);
      }
      if (!mejor) return;
      const [a, b] = mejor;
      destino.set(Math.max(a, b), Math.min(a, b));
      cambio = true;
    });
    if (!cambio) break;
  }
  if (destino.size) for (let i = 0; i < aMm.length; i++) aMm[i] = raiz(aMm[i]!);
}

/** Soldadura por grilla con radio `SOLDAR_DECIMALES_MM`: el primero que llega queda como el vértice. */
function soldaduraFina(): { id: (p: Vec3) => number; pos: Vec3[] } {
  const celda = SOLDAR_DECIMALES_MM;
  const celdas = new Map<string, number[]>();
  const pos: Vec3[] = [];
  const id = (q: Vec3): number => {
    const c = [Math.floor(q[0] / celda), Math.floor(q[1] / celda), Math.floor(q[2] / celda)];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const r of celdas.get(`${c[0]! + i},${c[1]! + j},${c[2]! + k}`) ?? []) {
            const d = sub(pos[r]!, q);
            if (dot(d, d) <= celda * celda) return r;
          }
    const clave = c.join(',');
    const l = celdas.get(clave);
    if (l) l.push(pos.length);
    else celdas.set(clave, [pos.length]);
    pos.push([q[0], q[1], q[2]]);
    return pos.length - 1;
  };
  return { id, pos };
}

/**
 * Una cara después del redondeo: sin vértices seguidos repetidos y, si un vértice vuelve a aparecer (la cara quedó pellizcada), partida en sus lazos
 * simples. Los lazos de menos de tres vértices (una púa de ida y vuelta) se van: sus dos aristas se cancelan.
 */
function lazosSimples(c: readonly number[]): number[][] {
  const sinSeguidos = c.filter((v, k) => v !== c[(k + 1) % c.length]);
  if (sinSeguidos.length < 3) return [];
  const pila: number[] = [];
  const out: number[][] = [];
  for (const v of sinSeguidos) {
    const k = pila.indexOf(v);
    if (k >= 0) {
      const lazo = pila.splice(k + 1);
      if (lazo.length >= 2) out.push([v, ...lazo]);
    } else pila.push(v);
  }
  if (pila.length >= 3) out.push(pila);
  return out;
}

const areaCero = (c: readonly number[], pos: readonly Vec3[]) => {
  const n = newell(c.map((i) => pos[i]!));
  return n[0] === 0 && n[1] === 0 && n[2] === 0;
};

/**
 * Las caras que el redondeo dejó sin área (todos sus vértices en línea; en mm enteros la cuenta es exacta) se quitan, y cada vértice suyo que queda dentro
 * de una de sus aristas entra en la cara vecina por esa arista (*sliver removal* por partición de arista): la malla sigue cerrada.
 */
function quitarCarasSinArea(caras: number[][], pos: readonly Vec3[]): number[][] {
  let out = caras;
  for (let vuelta = 0; vuelta < 4096; vuelta++) {
    const f = out.findIndex((c) => areaCero(c, pos));
    if (f < 0) return out;
    const muerta = out[f]!;
    out = out.filter((_, k) => k !== f);
    const porArista = new Map<string, number>();
    out.forEach((c, k) => c.forEach((a, j) => porArista.set(`${a}>${c[(j + 1) % c.length]}`, k)));
    for (let j = 0; j < muerta.length; j++) {
      const u = muerta[j]!;
      const v = muerta[(j + 1) % muerta.length]!;
      const g = porArista.get(`${v}>${u}`);
      if (g === undefined) continue;
      const pv = pos[v]!;
      const d = sub(pos[u]!, pv);
      const l2 = dot(d, d);
      const c = out[g]!;
      const dentro = [...new Set(muerta)]
        .filter((i) => i !== u && i !== v && !c.includes(i))
        .map((i) => ({ i, t: dot(sub(pos[i]!, pv), d) / l2 }))
        .filter((x) => x.t > 0 && x.t < 1)
        .sort((a, b) => a.t - b.t)
        .map((x) => x.i);
      if (dentro.length === 0) continue;
      const k = c.findIndex((x, n) => x === v && c[(n + 1) % c.length] === u);
      out[g] = [...c.slice(0, k + 1), ...dentro, ...c.slice(k + 1)];
    }
  }
  return out;
}

/**
 * Una cara de más de tres vértices que el redondeo o el colapso dejaron fuera de su plano (más de la mitad de `TOLERANCIA_PLANA_MM`) se parte en un
 * abanico de triángulos desde el primer vértice que da todos los triángulos mirando hacia el mismo lado; la fusión de coplanares junta después lo que sí
 * quedó plano. Si ningún abanico sirve, la cara queda como estaba (y `validarMalla` lo dice).
 */
function enPlano(c: number[], pos: readonly Vec3[]): number[][] {
  if (c.length <= 3) return [c];
  const ps = c.map((i) => pos[i]!);
  const n = unitaria(newell(ps));
  if (!n) return [c];
  const centro = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / ps.length) as unknown as Vec3;
  const d = dot(n, centro);
  if (ps.every((p) => Math.abs(dot(n, p) - d) <= TOLERANCIA_FUSION_MM)) return [c];
  for (let k = 0; k < c.length; k++) {
    const r = [...c.slice(k), ...c.slice(0, k)];
    const tris: number[][] = [];
    for (let j = 1; j < r.length - 1; j++) tris.push([r[0]!, r[j]!, r[j + 1]!]);
    if (tris.every((t) => dot(cross(sub(pos[t[1]!]!, pos[t[0]!]!), sub(pos[t[2]!]!, pos[t[0]!]!)), n) > 0)) return tris;
  }
  return [c];
}

/** Dos caras con los mismos vértices en sentidos opuestos (una aleta que el redondeo aplastó) se cancelan. */
function quitarCarasOpuestas(caras: number[][]): number[][] {
  const clave = (c: readonly number[]) => {
    const m = c.indexOf(Math.min(...c));
    return [...c.slice(m), ...c.slice(0, m)].join(',');
  };
  const porClave = new Map<string, number>();
  caras.forEach((c, k) => porClave.set(clave(c), k));
  const fuera = new Set<number>();
  caras.forEach((c, k) => {
    if (fuera.has(k)) return;
    const o = porClave.get(clave([...c].reverse()));
    if (o !== undefined && o !== k && !fuera.has(o)) (fuera.add(k), fuera.add(o));
  });
  return fuera.size ? caras.filter((_, k) => !fuera.has(k)) : caras;
}

/**
 * Inserta en cada arista los vértices que caen sobre ella (en orden, a `tolerancia` mm o menos), para que cada arista tenga su gemela en la cara de al lado.
 * BL-T11-NUCLEO2: nunca mete en una cara un vértice que ya tiene, ni el mismo dos veces (uno junto a una esquina cae sobre sus dos aristas).
 */
function arreglarUnionesEnT(caras: number[][], pos: readonly Vec3[], tolerancia: number): number[][] {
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
    const lo = Math.min(pa[0], pb[0]) - tolerancia;
    const hi = Math.max(pa[0], pb[0]) + tolerancia;
    for (let j = desde(lo); j < porX.length && xs[j]! <= hi; j++) {
      const i = porX[j]!;
      if (i === a || i === b) continue;
      const p = pos[i]!;
      if (p[1] < Math.min(pa[1], pb[1]) - tolerancia || p[1] > Math.max(pa[1], pb[1]) + tolerancia) continue;
      if (p[2] < Math.min(pa[2], pb[2]) - tolerancia || p[2] > Math.max(pa[2], pb[2]) + tolerancia) continue;
      const ap = sub(p, pa);
      const t = dot(ap, d) / l2;
      if (t <= 1e-9 || t >= 1 - 1e-9) continue;
      const c = cross(ap, d);
        if (dot(c, c) / l2 > tolerancia * tolerancia) continue;
      r.push({ i, t });
    }
    const out = r.sort((x, y) => x.t - y.t).map((x) => x.i);
    cache.set(k, out);
    return out;
  };
  return caras.map((c) => {
    const out: number[] = [];
    const ya = new Set(c);
    for (let k = 0; k < c.length; k++) {
      const a = c[k]!;
      const b = c[(k + 1) % c.length]!;
      out.push(a);
      for (const i of sobreArista(a, b)) if (!ya.has(i)) (ya.add(i), out.push(i));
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
