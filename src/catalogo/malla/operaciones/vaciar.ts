// Nodo `operaciones-malla`: vaciar una pieza (*shell*). Se eligen las caras que quedan abiertas y un grueso; por dentro queda un hueco con la misma forma, a esa
// distancia de las caras que siguen. Afuera no cambia nada: las caras cerradas conservan su id.
//
// 1. Cada vértice se corre hacia adentro hasta quedar a `espesorMm` de sus caras cerradas y sobre sus caras abiertas (*vertex offset*, mínimos cuadrados). Las caras
//    de adentro son las de afuera al revés, y un borde plano une las dos en cada abertura.
// 2. Si así no sale (un bisel más chico que el grueso desaparece por dentro) y la pieza es convexa, el hueco es la intersección de los semiespacios corridos
//    (*half-space intersection*) y se quita con la booleana de siempre.
// 3. Y si es convexa salvo por agujeros de contorno convexo (BL-T23-ARREGLOS, H5): el mismo hueco, menos cada agujero crecido en el grueso. Los que quedan pegados llevan una sola pared alrededor;
//    entre un agujero y una cara cerrada tienen que caber las dos paredes.
// Una cara abierta que sigue casi derecha hacia su vecina (la tapa de un canto redondeado) deja una boca más chica: la pared se cuenta desde el canto.
// Antes de dar un resultado se mide que ninguna pared quede más fina que lo pedido. Un hueco cerrado del todo no se admite: la malla es de un solo trozo
// (`MOTIVO_HUECO_ENCERRADO`). El resultado sale sin convexos, hay que calcularlos de nuevo: `convexosDeVaciado` los da pared por pared. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { CaraMalla, CodigoNoAplica, IdCara, IdVertice, MallaPieza, ResultadoOperacion, VerticeMalla, VerticeMm } from '../../../contratos/malla';
import { MM_POR_M, codigoDeProblema, redondearMm, triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../contratos/malla';
import { poligono, restarRevisado, type Poligono } from '../../parametricas/csg';
import { mallaDeTriangulos } from '../nucleo/convertir';
import { TOPE_CONVEXOS_MALLA, TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { Trabajo, cross, dot, regionDe, sub, unitario } from '../rasgos/cara';
import { booleanaConSolido, conservarIds, esConvexo, idsNuevos, trianguloPlano } from './booleanas';
import { juntarConvexos } from './juntar-convexos';

export interface PedidoVaciar {
  /** Las caras que quedan abiertas, por id. Si una cara plana está partida en varias, basta con una. */
  abiertas: IdCara[];
  /** El grueso de la pared, en mm. */
  espesorMm: number;
}

/** Más fina que esto, el redondeo al mm entero se come la pared. */
export const ESPESOR_MIN_MM = 2;

export const MOTIVOS_VACIAR = {
  sinCaras: 'elige al menos una cara para dejarla abierta',
  cara: 'una de las caras elegidas ya no está en la pieza',
  todas: 'deja al menos una cara sin abrir',
  espesor: `el grueso va de ${ESPESOR_MIN_MM} mm en adelante, en números enteros`,
  noCabe: 'la pared no cabe con ese grueso',
  forma: 'esta forma no se puede vaciar por esas caras',
} as const;

type Falla = Extract<ResultadoOperacion, { ok: false }>;

/** Vacía una malla con las caras dadas abiertas. Si no se puede, el motivo; cuando un grueso menor sí cabe, dice cuál. Pura. */
export function vaciar(malla: MallaPieza, pedido: PedidoVaciar): ResultadoOperacion {
  const { espesorMm } = pedido;
  if (!Number.isInteger(espesorMm) || espesorMm < ESPESOR_MIN_MM) return { ok: false, motivo: MOTIVOS_VACIAR.espesor };
  const p = preparar(malla, pedido.abiertas);
  if ('ok' in p) return p;
  const tope = topePrevio(p);
  if (tope) return tope;
  const r = conEspesor(p, espesorMm);
  if (r.ok || r.codigo === 'no-cabe') return r;
  const max = mayorQueCabe(p, espesorMm);
  return max ? { ...r, motivo: `${MOTIVOS_VACIAR.noCabe}: hasta ${max} mm sí`, codigo: 'no-cabe' } : r;
}

/** El grueso entero más grande que cabe con esas caras abiertas, o null si no cabe ninguno. Prueba varios: es para una consulta, no para cada cuadro. Pura. */
export function espesorMaximo(malla: MallaPieza, abiertas: readonly IdCara[]): number | null {
  const p = preparar(malla, abiertas);
  if ('ok' in p || topePrevio(p)) return null;
  let lado = 0;
  for (let e = 0; e < 3; e++) {
    let [lo, hi] = [Infinity, -Infinity];
    for (const v of malla.vertices) (lo = Math.min(lo, v.p[e]!)), (hi = Math.max(hi, v.p[e]!));
    lado = Math.max(lado, hi - lo);
  }
  return mayorQueCabe(p, Math.ceil(lado) + 1);
}

/** Por bisección: el mayor grueso que cabe por debajo de `hasta`. */
function mayorQueCabe(p: Preparada, hasta: number): number | null {
  if (hasta <= ESPESOR_MIN_MM || !conEspesor(p, ESPESOR_MIN_MM).ok) return null;
  let [si, no] = [ESPESOR_MIN_MM, hasta];
  while (no - si > 1) {
    const m = (si + no) >> 1;
    if (conEspesor(p, m).ok) si = m;
    else no = m;
  }
  return si;
}

/**
 * Los convexos de la pieza vaciada, pared por pared, para que el hueco quede abierto en la física. Se le da la malla de antes de vaciar, el mismo pedido y la malla que
 * salió. null si no caben en el tope sin tapar el hueco: entonces, `convexosSinAgujeros` o los de siempre (`calcularConvexos`). Pura.
 */
export function convexosDeVaciado(antes: MallaPieza, pedido: PedidoVaciar, vaciada: MallaPieza, tope = TOPE_CONVEXOS_MALLA): VerticeMm[][] | null {
  const p = preparar(antes, pedido.abiertas);
  if ('ok' in p) return null;
  const t = pedido.espesorMm;
  const porPuntos = porVertices(p, t).ok;
  if (!porPuntos && esConvexa(p)) {
    const paredes = paredesDe(antes.caras.map((c) => c.v.map((v) => p.pos.get(v)!)), planosDistintos(p), huecoConvexo(p, t), t);
    if (paredes) return juntarConvexos(paredes, tope, volumenMallaMm3(vaciada));
  }
  // Con agujeros que no dejan correr los vértices, una parte por lado de cada agujero son cientos: las da `convexosSinAgujeros`.
  if (!porPuntos && agujerosDe(p)) return null;
  const partes: VerticeMm[][] = [];
  for (const c of antes.caras) {
    if (p.abiertas.has(c.id)) continue;
    const { n } = p.planos.get(c.id)!;
    const adentro = (v: IdVertice): Vec3 => (porPuntos ? correr(p, v, t) : (p.pos.get(v)!.map((x, k) => x - n[k]! * t) as Vec3));
    const ps = c.v.map((v) => p.pos.get(v)!);
    for (const trozo of esConvexo(ps) ? [ps] : trianguloPlano(ps)) partes.push(trozo.flatMap((q) => [redondearMm(q), redondearMm(adentro(c.v[ps.indexOf(q)]!))]));
  }
  return juntarConvexos(partes, tope, volumenMallaMm3(vaciada));
}

/** Pieza convexa: cada pared es lo que queda de la pieza por fuera de una cara del hueco. */
function paredesDe(solido: Vec3[][], planos: readonly PlanoPared[], hueco: Vec3[][] | null, t: number): VerticeMm[][] | null {
  return (
    hueco &&
    planos
      .filter(({ n, d, abierta }) => !abierta && hueco.some((c) => c.every((q) => Math.abs(dot(n, q) - d + t) < 1e-3)))
      .map(({ n, d }) => recortar(solido, [-n[0], -n[1], -n[2]], t - d).flat().map(redondearMm))
  );
}

/**
 * Las paredes de una pieza vaciada que ya tenía agujeros, como si no los tuviera: con ellos no caben en el tope, y el hueco importa más. null si sin los agujeros no es convexa. Quien la llama abre
 * después los que quepan (`convexosConCambios`). Pura.
 */
export function convexosSinAgujeros(antes: MallaPieza, pedido: PedidoVaciar, tope = TOPE_CONVEXOS_MALLA): VerticeMm[][] | null {
  const p = preparar(antes, pedido.abiertas);
  if ('ok' in p || esConvexa(p)) return null;
  const a = agujerosDe(p);
  const maciza = a && huecoConvexo(p, 0, a.fuera.map((x) => ({ ...x, abierta: false })));
  const paredes = maciza && paredesDe(maciza, a.fuera, huecoConvexo(p, pedido.espesorMm, a.fuera), pedido.espesorMm);
  return paredes && juntarConvexos(paredes, tope, 0, { tapaMaxMm3: volumenSolido(maciza) * 0.02 });
}

// — Preparar —

interface Preparada {
  malla: MallaPieza;
  pos: Map<IdVertice, Vec3>;
  /** Unitaria y altura (n · p) de cada cara, la del plano entero si la cara está partida. */
  planos: Map<IdCara, { n: Vec3; d: number }>;
  abiertas: Set<IdCara>;
  carasDe: Map<IdVertice, IdCara[]>;
}

function preparar(malla: MallaPieza, pedidas: readonly IdCara[]): Preparada | Falla {
  if (pedidas.length === 0) return { ok: false, motivo: MOTIVOS_VACIAR.sinCaras };
  const t = new Trabajo(malla);
  if (pedidas.some((id) => !t.caras.has(id))) return { ok: false, motivo: MOTIVOS_VACIAR.cara };
  const planos: Preparada['planos'] = new Map();
  const abiertas = new Set<IdCara>();
  const pedida = new Set(pedidas);
  // Las más grandes primero: su plano es el que menos torció el redondeo. Las pedidas antes que nada, para que su cara plana se abra entera.
  const area = new Map(malla.caras.map((c) => [c.id, Math.hypot(...t.normal(c.id))]));
  const orden = malla.caras.map((c) => c.id).sort((a, b) => Number(pedida.has(b)) - Number(pedida.has(a)) || area.get(b)! - area.get(a)! || a - b);
  for (const id of orden) {
    if (planos.has(id)) continue;
    const r = regionDe(t, id);
    for (const c of r.caras) {
      if (planos.has(c)) continue;
      planos.set(c, { n: r.n, d: r.d });
      if (pedida.has(id)) abiertas.add(c);
    }
  }
  if (abiertas.size === malla.caras.length) return { ok: false, motivo: MOTIVOS_VACIAR.todas };
  const carasDe: Preparada['carasDe'] = new Map();
  for (const c of malla.caras)
    for (const v of c.v) {
      const l = carasDe.get(v);
      if (l) l.push(c.id);
      else carasDe.set(v, [c.id]);
    }
  return { malla, pos: new Map(malla.vertices.map((v) => [v.id, v.p])), planos, abiertas, carasDe };
}

/** Los triángulos que tendrá, antes de hacerla: las caras cerradas dos veces y dos por lado de cada abertura. */
function topePrevio(p: Preparada): Falla | null {
  const cerradas = p.malla.caras.filter((c) => !p.abiertas.has(c.id));
  const n = 2 * triangulosDeMalla({ caras: cerradas }) + 2 * borde(p).length;
  if (n <= TOPE_TRIANGULOS_MALLA) return null;
  return { ok: false, motivo: `vaciada tendría ${n} triángulos, el tope es ${TOPE_TRIANGULOS_MALLA}`, problema: 'tope', codigo: 'no-cabe' };
}

/** Los lados de las aberturas que dan a una cara cerrada, con la abertura a la izquierda. */
function borde(p: Preparada): [IdVertice, IdVertice][] {
  const cerrados = new Set<string>();
  for (const c of p.malla.caras) if (!p.abiertas.has(c.id)) c.v.forEach((a, i) => cerrados.add(`${a}>${c.v[(i + 1) % c.v.length]}`));
  const out: [IdVertice, IdVertice][] = [];
  for (const c of p.malla.caras)
    if (p.abiertas.has(c.id))
      c.v.forEach((a, i) => {
        const b = c.v[(i + 1) % c.v.length]!;
        if (cerrados.has(`${b}>${a}`)) out.push([a, b]);
      });
  return out;
}

function conEspesor(p: Preparada, t: number): ResultadoOperacion {
  const r = porVertices(p, t);
  if (r.ok) return r;
  if (!esConvexa(p)) {
    const a = agujerosDe(p);
    const c = a && porFuera(p, a, t);
    return c?.ok ? c : r;
  }
  const c = porSemiespacios(p, t);
  return c.ok ? c : r;
}

// — 1. Correr los vértices —

/** Dos normales a menos de unos 8° no fijan dos direcciones: el resto del movimiento sale del redondeo, no de la forma. */
const AUTOVALOR_MIN = 0.01;

/** Dónde queda un vértice por dentro: sobre sus caras abiertas y a `t` de las cerradas, lo más cerca posible de donde estaba. */
function correr(p: Preparada, v: IdVertice, t: number): Vec3 {
  const distintas = (abiertas: boolean) => {
    const out: Vec3[] = [];
    for (const c of p.carasDe.get(v)!) {
      const { n } = p.planos.get(c)!;
      if (p.abiertas.has(c) === abiertas && !out.some((m) => dot(m, n) > 0.99995)) out.push(n);
    }
    return out;
  };
  // Lo que las abiertas dejan libre: su plano, su arista o nada.
  let libres: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const abiertas = distintas(true);
  if (abiertas.length) libres = ejes(abiertas).filter((e) => e.valor < AUTOVALOR_MIN).map((e) => e.vector);
  const cerradas = distintas(false).map((n): Vec3 => {
    const q: Vec3 = [0, 0, 0];
    for (const l of libres) for (let k = 0; k < 3; k++) q[k]! += l[k]! * dot(l, n);
    return q;
  });
  const d: Vec3 = [...p.pos.get(v)!];
  for (const { valor, vector } of ejes(cerradas)) {
    if (valor < AUTOVALOR_MIN) continue;
    const s = cerradas.reduce((x, n) => x - t * dot(n, vector), 0) / valor;
    for (let k = 0; k < 3; k++) d[k]! += vector[k]! * s;
  }
  return d;
}

/** Los ejes propios de Σ n·nᵀ (Jacobi para una matriz simétrica de 3 × 3). */
function ejes(ns: readonly Vec3[]): { valor: number; vector: Vec3 }[] {
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => ns.reduce((s, n) => s + n[i]! * n[j]!, 0)));
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let vuelta = 0; vuelta < 16; vuelta++) {
    let quieto = true;
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
      const x = m[i]![j]!;
      if (Math.abs(x) < 1e-14) continue;
      quieto = false;
      const g = Math.atan2(2 * x, m[j]![j]! - m[i]![i]!) / 2;
      const [c, s] = [Math.cos(g), Math.sin(g)];
      for (let k = 0; k < 3; k++) [m[k]![i], m[k]![j]] = [c * m[k]![i]! - s * m[k]![j]!, s * m[k]![i]! + c * m[k]![j]!];
      for (let k = 0; k < 3; k++) [m[i]![k], m[j]![k]] = [c * m[i]![k]! - s * m[j]![k]!, s * m[i]![k]! + c * m[j]![k]!];
      for (let k = 0; k < 3; k++) [v[k]![i], v[k]![j]] = [c * v[k]![i]! - s * v[k]![j]!, s * v[k]![i]! + c * v[k]![j]!];
    }
    if (quieto) break;
  }
  return [0, 1, 2].map((i) => ({ valor: m[i]![i]!, vector: [v[0]![i]!, v[1]![i]!, v[2]![i]!] as Vec3 }));
}

function porVertices(p: Preparada, t: number): ResultadoOperacion {
  const noCabe: Falla = { ok: false, motivo: MOTIVOS_VACIAR.noCabe };
  const cerradas = p.malla.caras.filter((c) => !p.abiertas.has(c.id));
  const adentro = new Map<IdVertice, Vec3>();
  for (const c of cerradas) for (const v of c.v) if (!adentro.has(v)) adentro.set(v, correr(p, v, t));
  // Ningún lado se da vuelta ni desaparece: donde pasa, la pared de un lado ya se comió la del otro.
  for (const c of cerradas)
    for (let i = 0; i < c.v.length; i++) {
      const [a, b] = [c.v[i]!, c.v[(i + 1) % c.v.length]!];
      if (dot(sub(p.pos.get(b)!, p.pos.get(a)!), sub(adentro.get(b)!, adentro.get(a)!)) <= 0) return noCabe;
    }
  if (!paredEntera(p, cerradas, [...adentro.values()], t)) return noCabe;

  let siguiente = p.malla.siguienteId;
  const usados = new Set(cerradas.flatMap((c) => c.v));
  const vertices: VerticeMalla[] = p.malla.vertices.filter((v) => usados.has(v.id)).map((v) => ({ id: v.id, p: [...v.p] as VerticeMm }));
  const nuevo = new Map<IdVertice, IdVertice>();
  for (const v of p.malla.vertices) {
    const q = adentro.get(v.id);
    if (!q) continue;
    const mm = redondearMm(q);
    // Un vértice que no se mueve (todo lo que toca está abierto menos una pared que pasa por él) es el mismo adentro que afuera.
    if (mm.every((x, k) => x === v.p[k])) nuevo.set(v.id, v.id);
    else (nuevo.set(v.id, siguiente), vertices.push({ id: siguiente++, p: mm }));
  }
  const caras: CaraMalla[] = cerradas.map((c) => ({ id: c.id, v: [...c.v] }));
  for (const c of cerradas) caras.push({ id: siguiente++, v: c.v.map((v) => nuevo.get(v)!).reverse() });
  for (const [a, b] of borde(p)) {
    const v = [a, b, nuevo.get(b)!, nuevo.get(a)!].filter((x, i, l) => l.indexOf(x) === i);
    if (v.length >= 3) caras.push({ id: siguiente++, v });
  }
  const directa: MallaPieza = { version: p.malla.version, vertices, caras, siguienteId: siguiente };
  const val = validarMalla(directa, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
  if (val.ok) return { ok: true, malla: directa, nuevas: idsNuevos(p.malla, directa) };
  if (val.problema !== 'noPlana') return fallaDe(val);
  // El redondeo torció una cara de adentro: el núcleo la parte en triángulos.
  const lugar = new Map(vertices.map((v) => [v.id, v.p as Vec3]));
  const tris = caras.flatMap((c) => trianguloPlano(c.v.map((v) => lugar.get(v)!))).map((x) => x.map((q) => q.map((k) => k / MM_POR_M)) as [Vec3, Vec3, Vec3]);
  const r = mallaDeTriangulos(tris, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
  if (!r.ok) return fallaDe(r);
  const m = conservarIds(p.malla, r.malla);
  return { ok: true, malla: m, nuevas: idsNuevos(p.malla, m) };
}

function fallaDe(r: { motivo: string; problema?: Falla['problema'] }): Falla {
  const codigo = r.problema ? codigoDeProblema(r.problema) : null;
  return { ok: false, motivo: r.motivo, ...(r.problema ? { problema: r.problema } : {}), ...(codigo ? { codigo } : {}) };
}

/** ¿Queda cada punto de adentro a `t` o más (menos el redondeo) de toda cara cerrada? */
function paredEntera(p: Preparada, cerradas: readonly CaraMalla[], puntos: readonly Vec3[], t: number): boolean {
  const min = t * 0.95 - 1;
  for (const c of cerradas) {
    const { n, d } = p.planos.get(c.id)!;
    const ps = c.v.map((v) => p.pos.get(v)!);
    for (const q of puntos) if (Math.abs(dot(n, q) - d) < min && distanciaACara(q, ps, n) < min) return false;
  }
  return true;
}

function distanciaACara(q: Vec3, ps: readonly Vec3[], n: Vec3): number {
  let vueltas = 0;
  let cerca = Infinity;
  for (let i = 0; i < ps.length; i++) {
    const [a, b] = [ps[i]!, ps[(i + 1) % ps.length]!];
    const ab = sub(b, a);
    const aq = sub(q, a);
    const f = Math.max(0, Math.min(1, dot(aq, ab) / dot(ab, ab)));
    cerca = Math.min(cerca, Math.hypot(aq[0] - ab[0] * f, aq[1] - ab[1] * f, aq[2] - ab[2] * f));
    // El ángulo con que cada lado rodea al punto, visto por la normal: suma una vuelta si la proyección cae dentro.
    const bq = sub(q, b);
    const [ha, hb] = [dot(aq, n), dot(bq, n)];
    const pa: Vec3 = [aq[0] - n[0] * ha, aq[1] - n[1] * ha, aq[2] - n[2] * ha];
    const pb: Vec3 = [bq[0] - n[0] * hb, bq[1] - n[1] * hb, bq[2] - n[2] * hb];
    vueltas += Math.atan2(dot(cross(pa, pb), n), dot(pa, pb));
  }
  return Math.abs(vueltas) > Math.PI ? Math.min(cerca, Math.abs(dot(sub(q, ps[0]!), n))) : cerca;
}

// — 2. Pieza convexa: semiespacios —

function esConvexa(p: Preparada): boolean {
  for (const { n, d } of new Set(p.planos.values())) for (const q of p.pos.values()) if (dot(n, q) - d > 1) return false;
  return true;
}

/** Cuánto pasa el hueco por fuera de una cara abierta, para que la booleana la corte limpia (mm). */
const SOBRA_MM = 10;

interface PlanoPared {
  n: Vec3;
  d: number;
  abierta: boolean;
}

function planosDistintos(p: Preparada): PlanoPared[] {
  return [...new Map([...p.planos].map(([id, x]) => [x.n.concat(x.d).join(), { ...x, abierta: p.abiertas.has(id) }])).values()];
}

/** Las caras del hueco de una pieza convexa, en mm con decimales, saliendo por las aberturas; null si no queda hueco. */
function huecoConvexo(p: Preparada, t: number, planos = planosDistintos(p)): Vec3[][] | null {
  const L = 4 * Math.max(...[...p.pos.values()].map((q) => Math.hypot(...q))) + 100;
  const esquina = (i: number): Vec3 => [i & 1 ? L : -L, i & 2 ? L : -L, i & 4 ? L : -L];
  let caras: Vec3[][] = [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]].map((c) => c.map(esquina));
  for (const { n, d, abierta } of planos) {
    caras = recortar(caras, n, abierta ? d + SOBRA_MM : d - t);
    if (caras.length < 4) return null;
  }
  return caras;
}

function porSemiespacios(p: Preparada, t: number): ResultadoOperacion {
  const noCabe: Falla = { ok: false, motivo: MOTIVOS_VACIAR.noCabe };
  const caras = huecoConvexo(p, t);
  if (!caras) return noCabe;
  const solido = aPoligonos(caras);
  if (solido.length < 4) return noCabe;
  return quitarSolido(p, solido);
}

/** Un sólido convexo en mm como polígonos del CSG (en m). */
function aPoligonos(caras: readonly Vec3[][]): Poligono[] {
  const sinRepetir = caras.map((c) => c.filter((q, i) => Math.hypot(...sub(q, c[(i + 1) % c.length]!)) > 1e-3)).filter((c) => c.length >= 3);
  return sinRepetir.map((c) => poligono(c.map((q) => q.map((x) => x / MM_POR_M) as Vec3))).filter((x): x is Poligono => x !== null);
}

function quitarSolido(p: Preparada, solido: Poligono[]): ResultadoOperacion {
  const r = booleanaConSolido(p.malla, 'restar', solido);
  return r.ok && triangulosDeMalla(r.malla) > TOPE_TRIANGULOS_MALLA ? { ok: false, motivo: MOTIVOS_VACIAR.forma, codigo: 'no-cabe' } : r;
}

// — 3. Pieza convexa con agujeros —

/** Lo que se engorda la pared de los agujeros (mm) si la justa deja una lámina de menos de 1 mm entre dos huecos, que el redondeo abre. */
const PARED_DE_MAS_MM = [0, 2, 5];
/** Las fallas del cálculo, no de la forma. */
const DEL_CALCULO: ReadonlySet<CodigoNoAplica> = new Set(['malla-abierta', 'caras-cruzadas']);

interface Agujero {
  /** Sus planos, con la normal hacia afuera de él. */
  planos: { n: Vec3; d: number }[];
  puntos: Vec3[];
}
interface ConAgujeros {
  /** Los planos de afuera, sin los de los agujeros. */
  fuera: PlanoPared[];
  agujeros: Agujero[];
  /** Lo que hay entre un agujero y la cara cerrada más cercana, sin contar la de su boca: ahí tienen que caber dos paredes. */
  libreMm: number;
}
const conAgujeros = new WeakMap<Preparada, ConAgujeros | null>();

/** Los agujeros de una pieza que sin ellos sería convexa, o null si no lo es (relieves, agujeros que se cruzan o de contorno hundido): se comprueba con los volúmenes. */
function agujerosDe(p: Preparada): ConAgujeros | null {
  const visto = conAgujeros.get(p);
  if (visto !== undefined) return visto;
  const r = buscarAgujeros(p);
  conAgujeros.set(p, r);
  return r;
}

function buscarAgujeros(p: Preparada): ConAgujeros | null {
  const puntos = [...p.pos.values()];
  const deFuera = new Map<object, boolean>();
  for (const x of new Set(p.planos.values())) deFuera.set(x, puntos.every((q) => dot(x.n, q) - x.d <= 1));
  const dentro = p.malla.caras.filter((c) => !deFuera.get(p.planos.get(c.id)!));
  if (!dentro.length || dentro.some((c) => p.abiertas.has(c.id))) return null;
  // Las caras de un mismo agujero se tocan por algún vértice.
  const de = new Map<IdVertice, IdVertice>();
  const raiz = (v: IdVertice): IdVertice => {
    let r = v;
    while (de.get(r) !== undefined) r = de.get(r)!;
    return r;
  };
  for (const c of dentro)
    for (const v of c.v) {
      const [a, b] = [raiz(c.v[0]!), raiz(v)];
      if (a !== b) de.set(b, a);
    }
  const grupos = new Map<IdVertice, Map<string, { n: Vec3; d: number }>>();
  for (const c of dentro) {
    const r = raiz(c.v[0]!);
    const pl = p.planos.get(c.id)!;
    const g = grupos.get(r) ?? new Map<string, { n: Vec3; d: number }>();
    grupos.set(r, g.set(pl.n.concat(pl.d).join(), pl));
  }
  const suyos = new Set(dentro.map((c) => c.id));
  const fuera = [...new Map([...p.planos].filter(([id]) => !suyos.has(id)).map(([id, x]) => [x.n.concat(x.d).join(), { ...x, abierta: p.abiertas.has(id) }])).values()];
  const maciza = huecoConvexo(p, 0, fuera.map((x) => ({ ...x, abierta: false })));
  if (!maciza) return null;
  const puntosDe = new Map<IdVertice, Set<IdVertice>>();
  for (const c of dentro) for (const v of c.v) puntosDe.set(raiz(v), (puntosDe.get(raiz(v)) ?? new Set()).add(v));
  const agujeros = [...grupos].map(([r, g]): Agujero => ({ planos: [...g.values()].map(({ n, d }) => ({ n: [-n[0], -n[1], -n[2]], d: -d })), puntos: [...puntosDe.get(r)!].map((v) => p.pos.get(v)!) }));
  const quitado = agujeros.reduce((s, g) => s + volumenSolido(crecido(g, 0, maciza)), 0);
  const total = volumenSolido(maciza);
  if (Math.abs(total - quitado - volumenMallaMm3(p.malla)) > total * 0.002) return null;
  let libreMm = Infinity;
  for (const { puntos } of agujeros)
    for (const { n, d, abierta } of fuera) {
      const lejos = abierta ? 0 : Math.min(...puntos.map((q) => d - dot(n, q)));
      if (lejos > 1) libreMm = Math.min(libreMm, lejos);
    }
  return { fuera, agujeros: agujeros.map(conMenosLados), libreMm };
}

/** El agujero crecido en `t`, dentro de `en`. */
const crecido = (a: Agujero, t: number, en: Vec3[][]): Vec3[][] => a.planos.reduce<Vec3[][]>((q, { n, d }) => (q.length ? recortar(q, n, d + t) : q), en);

/** Dos agujeros con una sola pared alrededor: los planos de los dos, cada uno corrido hasta dejar adentro a ambos. */
function juntos(a: Agujero, b: Agujero): Agujero {
  const puntos = [...a.puntos, ...b.puntos];
  const planos: Agujero['planos'] = [];
  for (const { n } of [...a.planos, ...b.planos]) if (!planos.some((x) => dot(x.n, n) > 0.9999)) planos.push({ n, d: Math.max(...puntos.map((q) => dot(n, q))) });
  return conMenosLados({ planos, puntos });
}

/** Entre dos paredes que no se tocan tiene que quedar al menos esto (mm); si no, son una sola: un hueco más fino no sobrevive al redondeo ni sirve. */
const ENTRE_PAREDES_MM = 4;

/** Los agujeros con sus paredes: los que quedan pegados con ese grueso van en un solo grupo. */
function enGrupos(agujeros: readonly Agujero[], t: number, en: Vec3[][]): Agujero[] {
  const out: Agujero[] = [];
  for (const a of agujeros) {
    let x = a;
    for (let i = 0; i < out.length; ) {
      if (volumenSolido(crecido(out[i]!, t + ENTRE_PAREDES_MM / 2, crecido(x, t + ENTRE_PAREDES_MM / 2, en))) <= 1) i++;
      else (x = juntos(x, out[i]!)), out.splice(i, 1), (i = 0);
    }
    out.push(x);
  }
  return out;
}

/** Un agujero redondo tiene un plano por lado; para su pared basta con unos cuantos: queda un poco más gruesa en las esquinas, y el corte no se llena de láminas. */
const LADOS_PARED = 12;
function conMenosLados(a: Agujero): Agujero {
  const eje = ejeDeCostados(a.planos);
  if (!eje) return a;
  // Los que van con el eje del agujero son sus costados; los demás, el fondo.
  const costados = a.planos.filter((x) => Math.abs(dot(x.n, eje)) < 0.01);
  if (costados.length <= LADOS_PARED) return a;
  const e1 = costados[0]!.n;
  const e2 = cross(eje, e1);
  const giro = (x: { n: Vec3 }) => Math.atan2(dot(x.n, e2), dot(x.n, e1));
  const orden = [...costados].sort((x, y) => giro(x) - giro(y));
  return { ...a, planos: [...a.planos.filter((x) => !costados.includes(x)), ...Array.from({ length: LADOS_PARED }, (_, i) => orden[Math.floor((i * orden.length) / LADOS_PARED)]!)] };
}

/** La dirección a la que son paralelos casi todos los planos de un agujero. */
function ejeDeCostados(g: Agujero['planos']): Vec3 | null {
  for (let i = 0; i + 1 < g.length && i < 4; i++)
    for (let j = i + 1; j < g.length && j < i + 4; j++) {
      const c = cross(g[i]!.n, g[j]!.n);
      const l = Math.hypot(...c);
      if (l < 0.05) continue;
      const eje = c.map((x) => x / l) as Vec3;
      if (g.filter((x) => Math.abs(dot(x.n, eje)) < 0.01).length >= g.length - 2) return eje;
    }
  return null;
}

function volumenSolido(s: readonly Vec3[][]): number {
  const o = s[0]?.[0];
  if (!o) return 0;
  let v = 0;
  for (const c of s) for (let i = 1; i + 1 < c.length; i++) v += dot(sub(c[0]!, o), cross(sub(c[i]!, o), sub(c[i + 1]!, o)));
  return Math.abs(v) / 6;
}

function porFuera(p: Preparada, a: ConAgujeros, t: number): ResultadoOperacion {
  const hueco = huecoConvexo(p, t, a.fuera);
  let r: ResultadoOperacion = { ok: false, motivo: MOTIVOS_VACIAR.noCabe };
  if (!hueco || t * 2 + ENTRE_PAREDES_MM > a.libreMm) return r;
  for (const mas of PARED_DE_MAS_MM) {
    r = conPared(p, a, t + mas, hueco);
    if (r.ok || !r.codigo || !DEL_CALCULO.has(r.codigo)) return r;
  }
  return r;
}

/** El hueco menos cada agujero crecido en `t`, quitado de la pieza. */
function conPared(p: Preparada, a: ConAgujeros, t: number, hueco: Vec3[][]): ResultadoOperacion {
  let solido = aPoligonos(hueco);
  for (const g of enGrupos(a.agujeros, t, hueco)) {
    const pared = crecido(g, t, hueco);
    if (volumenSolido(pared) <= 1) continue;
    const r = restarRevisado(solido, aPoligonos(pared));
    if (!r.ok) return { ok: false, motivo: MOTIVOS_VACIAR.noCabe, ...(r.codigo ? { codigo: r.codigo } : {}) };
    solido = r.poligonos;
  }
  return solido.length < 4 ? { ok: false, motivo: MOTIVOS_VACIAR.noCabe } : quitarSolido(p, solido);
}

/** Un sólido convexo recortado a n · p ≤ d, con su tapa. */
export function recortar(caras: readonly Vec3[][], n: Vec3, d: number): Vec3[][] {
  const EPS = 1e-7;
  const out: Vec3[][] = [];
  const corte: Vec3[] = [];
  let corta = false;
  for (const c of caras) {
    const h = c.map((q) => dot(n, q) - d);
    if (h.every((x) => x <= EPS)) {
      out.push(c);
      c.forEach((q, i) => Math.abs(h[i]!) <= EPS && corte.push(q));
      continue;
    }
    corta = true;
    const queda: Vec3[] = [];
    for (let i = 0; i < c.length; i++) {
      const j = (i + 1) % c.length;
      const [a, b, ha, hb] = [c[i]!, c[j]!, h[i]!, h[j]!];
      if (ha <= EPS) queda.push(a);
      if (Math.abs(ha) <= EPS) corte.push(a);
      if ((ha < -EPS && hb > EPS) || (ha > EPS && hb < -EPS)) {
        const f = ha / (ha - hb);
        const x: Vec3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
        queda.push(x);
        corte.push(x);
      }
    }
    if (queda.length >= 3) out.push(queda);
  }
  if (!corta || out.length === 0) return out;
  // La tapa: los puntos del corte, sin repetir, en orden alrededor de la normal.
  const tapa = corte.filter((q, i) => corte.findIndex((x) => Math.hypot(...sub(x, q)) < 1e-6) === i);
  if (tapa.length < 3) return out;
  const m = [0, 1, 2].map((k) => tapa.reduce((s, q) => s + q[k]!, 0) / tapa.length) as Vec3;
  const e1 = unitario(sub(tapa[0]!, m));
  const e2 = cross(n, e1);
  const ang = (q: Vec3) => Math.atan2(dot(sub(q, m), e2), dot(sub(q, m), e1));
  out.push(tapa.sort((a, b) => ang(a) - ang(b)));
  return out;
}
