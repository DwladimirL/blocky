// Operaciones poligonales sobre `MallaPieza` (nodo `operaciones-malla`, D-97, D-101; criterio 15 de F11 · BL-T11-OPS-B): biselar y redondear aristas, elegir
// un bucle de aristas, cortar un bucle (Bucle de BL-P9 `Malla.md` MO5), subdividir (todo, por caras o hasta un largo de arista: «Afinar» del pincel, D-100),
// cortar con cuchilla libre entre puntos de la superficie y dibujar una cara nueva entre vértices.
//
// Todas son puras: reciben la malla y un pedido y devuelven `ResultadoOperacion` (la malla nueva, o el motivo legible con la pieza igual). No validan la malla
// entera (eso lo hace `moldearPieza` de `src/editor/malla/`, con el tope de `PA-21`): solo lo que la operación sabe decir mejor (no cabe, no existe, abierta).
//
// Reglas comunes:
// - Ids estables (D-101): los vértices y caras que siguen existiendo conservan su id; una cara partida conserva el suyo en su primer trozo; lo nuevo toma ids
//   desde `siguienteId`, que solo sube. `nuevas` lista lo creado. Lo que se quitó (un vértice biselado) no vuelve.
// - Milímetros enteros: cada punto nuevo se redondea al mm eligiendo, entre los 8 enteros que lo rodean, el que queda más cerca de los planos de las caras que
//   lo contienen (no el más cercano a secas). Así una cara partida sigue plana y un punto de una arista no se sale de sus dos caras: esto arregla el hallazgo
//   de BL-T11-MALLA (subdividir las paredes de un hueco cilíndrico daba `cruzada`).
// - Si aun así una cara nueva queda torcida más que `TOLERANCIA_PLANA_MM`, se parte en triángulos (siempre planos).
import type { Vec3 } from '../../../contratos/comunes';
import type { CaraMalla, IdArista, IdCara, IdVertice, MallaPieza, PedidoBiselar, PedidoCaraNueva, PedidoCuchilla, PedidoSubdividir, ResultadoOperacion, VerticeMm } from '../../../contratos/malla';
import { idArista, leerIdArista, TOLERANCIA_PLANA_MM, triangulosDeMalla, validarMalla, VERSION_MALLA } from '../../../contratos/malla';
import type { P2 } from '../../parametricas/triangular';
import { orejas } from '../../parametricas/triangular';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';

// — Límites y textos —

/** Tramos máximos de un redondeo (Bisel con «Tramos»): más no se distingue a la vista y multiplica caras. */
export const SEGMENTOS_MAX_BISEL = 12;
/** Veces máximas de Subdividir de una vez (BL-P9: 1, 2 o 3). */
export const VECES_MAX_SUBDIVIDIR = 3;
/** Cortes máximos de un Bucle de una vez. */
export const CORTES_MAX_BUCLE = 9;
/** Distancia (mm) a la que un punto de la cuchilla se pega a un vértice o a una arista. */
export const PEGAR_CUCHILLA_MM = 1;

export const MOTIVOS_POLIGONAL = {
  sinAristas: 'elige al menos una arista',
  aristaNoExiste: 'una de las aristas elegidas ya no existe en la pieza',
  sinCaras: 'elige al menos una cara',
  caraNoExiste: 'una de las caras elegidas ya no existe en la pieza',
  ancho: 'el ancho tiene que ser mayor que 0 mm',
  segmentos: `los tramos van de 1 a ${SEGMENTOS_MAX_BISEL}`,
  abierta: 'la malla está abierta junto a lo elegido',
  enLinea: 'no se puede biselar junto a un punto que está en línea recta con la arista; quítalo primero',
  cortes: `los cortes van de 1 a ${CORTES_MAX_BUCLE}`,
  donde: 'el corte va entre el 1 % y el 99 % de la arista',
  sinBucle: 'esa arista no cruza caras de cuatro lados: no hay bucle que cortar',
  veces: `subdividir va de 1 a ${VECES_MAX_SUBDIVIDIR} veces`,
  aristaMax: 'el largo de arista para afinar tiene que ser de al menos 2 mm',
  cuchillaPocos: 'la cuchilla necesita al menos dos puntos sobre la pieza',
  cuchillaFuera: 'un punto de la cuchilla no está sobre su cara',
  cuchillaCamino: 'la cuchilla no encontró camino por la superficie entre dos puntos',
  cuchillaNada: 'la cuchilla no cortó ninguna cara',
  caraPocos: 'una cara nueva necesita al menos tres vértices distintos',
  caraVertice: 'uno de los vértices elegidos ya no existe en la pieza',
  caraYaExiste: 'esos vértices ya forman una cara',
  caraOrden: 'elige los vértices en orden, siguiendo el borde',
  caraAtraviesa: 'la cara nueva atravesaría la pieza: elige vértices de una misma cara o del borde de un hueco',
} as const;

const falla = (motivo: string, extra: Partial<Extract<ResultadoOperacion, { ok: false }>> = {}): ResultadoOperacion => ({ ok: false, motivo, ...extra });

// — Vectores —

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const largo = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => {
  const l = largo(a);
  return l < 1e-12 ? [0, 0, 0] : [a[0] / l, a[1] / l, a[2] / l];
};

interface Plano {
  n: Vec3;
  d: number;
}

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

function planoDe(ps: readonly Vec3[]): Plano | null {
  const nw = newell(ps);
  if (largo(nw) < 1e-9) return null;
  const n = unit(nw);
  const c: Vec3 = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / ps.length) as Vec3;
  return { n, d: dot(n, c) };
}

/** ¿Es plana la cara (la misma prueba que `validarMalla`, con un poco de margen) y con área? */
function esPlana(ps: readonly Vec3[]): boolean {
  const pl = planoDe(ps);
  return pl !== null && ps.every((p) => Math.abs(dot(pl.n, p) - pl.d) <= TOLERANCIA_PLANA_MM * 0.95);
}

/**
 * Redondea un punto al mm entero que queda más cerca de los planos dados (el peor de ellos), y entre empates el más cercano al punto. Sin planos, el redondeo
 * de siempre. `-0` sale `0`.
 */
export function redondearEnPlanos(p: Vec3, planos: readonly Plano[]): VerticeMm {
  const base = p.map((x) => Math.floor(x)) as Vec3;
  if (planos.length === 0) return [Math.round(p[0]) || 0, Math.round(p[1]) || 0, Math.round(p[2]) || 0];
  let mejor: VerticeMm = [0, 0, 0];
  let peor = Infinity;
  let cerca = Infinity;
  for (let m = 0; m < 8; m++) {
    const c: VerticeMm = [base[0] + (m & 1), base[1] + ((m >> 1) & 1), base[2] + ((m >> 2) & 1)];
    let e = 0;
    for (const pl of planos) e = Math.max(e, Math.abs(dot(pl.n, c) - pl.d));
    const dd = largo(sub(c, p));
    if (e < peor - 1e-9 || (Math.abs(e - peor) <= 1e-9 && dd < cerca)) {
      peor = e;
      cerca = dd;
      mejor = c;
    }
  }
  return [mejor[0] || 0, mejor[1] || 0, mejor[2] || 0];
}

// — La copia de trabajo —

/** Una malla que se puede cambiar: posiciones por id, caras en orden (las nuevas al final) y el contador de ids. */
class Trabajo {
  pos = new Map<IdVertice, Vec3>();
  caras = new Map<IdCara, IdVertice[]>();
  siguiente: number;
  nuevosV: IdVertice[] = [];
  nuevasC: IdCara[] = [];
  /** Cara de la que salió cada cara (para la cuchilla y las vistas previas). */
  origen = new Map<IdCara, IdCara>();
  private orden: IdVertice[];

  constructor(m: MallaPieza) {
    for (const v of m.vertices) this.pos.set(v.id, [v.p[0], v.p[1], v.p[2]]);
    for (const c of m.caras) {
      this.caras.set(c.id, [...c.v]);
      this.origen.set(c.id, c.id);
    }
    this.orden = m.vertices.map((v) => v.id);
    this.siguiente = m.siguienteId;
  }

  p(id: IdVertice): Vec3 {
    return this.pos.get(id)!;
  }

  ps(ids: readonly IdVertice[]): Vec3[] {
    return ids.map((i) => this.pos.get(i)!);
  }

  vertice(p: VerticeMm): IdVertice {
    const id = this.siguiente++;
    this.pos.set(id, [p[0], p[1], p[2]]);
    this.orden.push(id);
    this.nuevosV.push(id);
    return id;
  }

  cara(v: IdVertice[], de?: IdCara): IdCara {
    const id = this.siguiente++;
    this.caras.set(id, v);
    this.nuevasC.push(id);
    this.origen.set(id, de !== undefined ? (this.origen.get(de) ?? de) : id);
    return id;
  }

  quitarCara(id: IdCara): void {
    this.caras.delete(id);
  }

  plano(c: IdCara): Plano | null {
    const v = this.caras.get(c);
    return v ? planoDe(this.ps(v)) : null;
  }

  /** La cara que recorre la arista dirigida a → b. */
  caraConDirigida(a: IdVertice, b: IdVertice): IdCara | null {
    for (const [id, v] of this.caras) {
      const i = v.indexOf(a);
      if (i >= 0 && v[(i + 1) % v.length] === b) return id;
    }
    return null;
  }

  /** Índice de las aristas dirigidas «a>b» → cara (se arma una vez cuando hace falta buscar mucho). */
  dirigidas(): Map<string, IdCara> {
    const out = new Map<string, IdCara>();
    for (const [id, v] of this.caras) for (let i = 0; i < v.length; i++) out.set(`${v[i]}>${v[(i + 1) % v.length]}`, id);
    return out;
  }

  /** Inserta `nuevos` (en orden de a hacia b) entre a y b en toda cara que tenga la arista a–b, en un sentido o en el otro. */
  insertarEnArista(a: IdVertice, b: IdVertice, nuevos: readonly IdVertice[]): void {
    if (nuevos.length === 0) return;
    for (const [id, v] of this.caras) {
      for (let i = 0; i < v.length; i++) {
        const x = v[i]!;
        const y = v[(i + 1) % v.length]!;
        if (x === a && y === b) {
          this.caras.set(id, [...v.slice(0, i + 1), ...nuevos, ...v.slice(i + 1)]);
          break;
        }
        if (x === b && y === a) {
          this.caras.set(id, [...v.slice(0, i + 1), ...[...nuevos].reverse(), ...v.slice(i + 1)]);
          break;
        }
      }
    }
  }

  /** Quita repetidos seguidos de cada cara y las caras de menos de tres vértices. */
  limpiar(): void {
    for (const [id, v] of [...this.caras]) {
      const l = v.filter((x, i) => x !== v[(i + 1) % v.length]);
      if (l.length < 3) this.caras.delete(id);
      else this.caras.set(id, l);
    }
  }

  /** Parte en triángulos las caras dadas que quedaron torcidas (o sin área). */
  aplanar(ids: Iterable<IdCara>): void {
    const ids0 = [...new Set(ids)];
    for (const id of ids0) {
      const v = this.caras.get(id);
      if (!v || v.length === 3 || esPlana(this.ps(v))) continue;
      const tris = triangularLazo(this.ps(v));
      if (!tris) continue;
      this.caras.set(id, tris[0]!.map((k) => v[k]!));
      for (const t of tris.slice(1)) this.cara(t.map((k) => v[k]!), id);
    }
    this.sinAstillas([...ids0, ...this.nuevasC]);
  }

  /**
   * Quita las caras sin área (todos sus puntos en una recta: el redondeo al mm dejó en línea un triángulo muy fino) cosiendo sus puntos en el borde de las
   * vecinas: en cada vecina, entre los dos extremos de la arista que comparte, entran los puntos de la cara que caen entre ellos. La malla sigue cerrada.
   */
  sinAstillas(ids: Iterable<IdCara>): void {
    for (const id of [...new Set(ids)]) {
      const l = this.caras.get(id);
      if (!l || largo(newell(this.ps(l))) >= 1e-6) continue;
      const ps = this.ps(l);
      // La recta: del primer punto al más lejano.
      let lejos = 0;
      for (let i = 1; i < ps.length; i++) if (largo(sub(ps[i]!, ps[0]!)) > largo(sub(ps[lejos]!, ps[0]!))) lejos = i;
      const d = unit(sub(ps[lejos]!, ps[0]!));
      if (largo(d) === 0) continue;
      const s = (v: IdVertice) => dot(sub(this.p(v), ps[0]!), d);
      this.caras.delete(id);
      for (let i = 0; i < l.length; i++) {
        const x = l[i]!;
        const y = l[(i + 1) % l.length]!;
        const [sx, sy] = [s(x), s(y)];
        const entre = l.filter((z) => z !== x && z !== y && (s(z) - sx) * (s(z) - sy) < 0).sort((a, b) => (sy < sx ? s(a) - s(b) : s(b) - s(a)));
        if (entre.length === 0) continue;
        // La vecina recorre y → x: se le insertan, de y hacia x.
        for (const [g, lg] of this.caras) {
          const j = lg.indexOf(y);
          if (j >= 0 && lg[(j + 1) % lg.length] === x) {
            const nuevos = entre.filter((z) => !lg.includes(z));
            this.caras.set(g, [...lg.slice(0, j + 1), ...nuevos, ...lg.slice(j + 1)]);
            break;
          }
        }
      }
    }
  }

  malla(): MallaPieza {
    const usados = new Set<IdVertice>();
    for (const v of this.caras.values()) for (const i of v) usados.add(i);
    const vertices = this.orden.filter((i) => usados.has(i)).map((id) => ({ id, p: this.pos.get(id)! as VerticeMm }));
    const caras: CaraMalla[] = [...this.caras].map(([id, v]) => ({ id, v: [...v] }));
    return { version: VERSION_MALLA, vertices, caras, siguienteId: this.siguiente };
  }

  resultado(avisos: string[] = []): ResultadoOperacion {
    const malla = this.malla();
    const vivosV = new Set(malla.vertices.map((v) => v.id));
    const vertices = this.nuevosV.filter((i) => vivosV.has(i));
    const caras = this.nuevasC.filter((i) => this.caras.has(i));
    const out: ResultadoOperacion = { ok: true, malla };
    if (vertices.length || caras.length) out.nuevas = { ...(vertices.length ? { vertices } : {}), ...(caras.length ? { caras } : {}) };
    if (avisos.length) out.avisos = avisos;
    return out;
  }
}

/**
 * Triangula un polígono plano (o casi) sin astillas: recorta solo orejas de área positiva que no tengan otro vértice dentro ni sobre sus lados (un vértice en
 * línea recta con sus vecinos nunca es punta: queda como esquina de otros triángulos). Si no encuentra (polígono roto), orejas de siempre o abanico. Índices
 * dentro del lazo, mismo sentido.
 */
function triangularLazo(ps: readonly Vec3[]): [number, number, number][] | null {
  if (ps.length < 3) return null;
  if (ps.length === 3) return [[0, 1, 2]];
  const n = newell(ps);
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const signo = n[ax]! >= 0 ? 1 : -1;
  const pts: P2[] = ps.map((p) => [p[u]!, p[w]! * signo]);
  const cruz = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const idx = ps.map((_, i) => i);
  const out: [number, number, number][] = [];
  for (let guard = 0; idx.length > 3 && guard < 10_000; guard++) {
    let hecho = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length]!;
      const ib = idx[k]!;
      const ic = idx[(k + 1) % idx.length]!;
      const a = pts[ia]!;
      const b = pts[ib]!;
      const c = pts[ic]!;
      if (cruz(a, b, c) <= 1e-9) continue;
      const tapa = idx.some((j) => j !== ia && j !== ib && j !== ic && cruz(a, b, pts[j]!) >= -1e-9 && cruz(b, c, pts[j]!) >= -1e-9 && cruz(c, a, pts[j]!) >= -1e-9);
      if (tapa) continue;
      out.push([ia, ib, ic]);
      idx.splice(k, 1);
      hecho = true;
      break;
    }
    if (!hecho) break;
  }
  if (idx.length === 3 && cruz(pts[idx[0]!]!, pts[idx[1]!]!, pts[idx[2]!]!) > 1e-9) return [...out, [idx[0]!, idx[1]!, idx[2]!]];
  const t = orejas(pts, ps.map((_, i) => i));
  if (t) return t;
  const abanico: [number, number, number][] = [];
  for (let i = 1; i + 1 < ps.length; i++) abanico.push([0, i, i + 1]);
  return abanico;
}

/** ¿Está q (en el plano de la cara) dentro del polígono? Cuenta cruces en la proyección al eje dominante. */
function dentro(q: Vec3, ps: readonly Vec3[], n: Vec3): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  let r = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i]!;
    const b = ps[j]!;
    if (a[w]! > q[w]! !== b[w]! > q[w]! && q[u]! < ((b[u]! - a[u]!) * (q[w]! - a[w]!)) / (b[w]! - a[w]!) + a[u]!) r = !r;
  }
  return r;
}

/** La normal (de Newell) de cada esquina: >0 convexa, <0 entrante. */
function esConvexa(ps: readonly Vec3[]): boolean {
  const n = newell(ps);
  for (let i = 0; i < ps.length; i++) {
    const a = ps[(i + ps.length - 1) % ps.length]!;
    const b = ps[i]!;
    const c = ps[(i + 1) % ps.length]!;
    if (dot(cross(sub(b, a), sub(c, b)), n) < -1e-6) return false;
  }
  return true;
}

// — Abanico de caras alrededor de un vértice —

interface EntradaAbanico {
  cara: IdCara;
  /** El otro extremo de la arista que entra al vértice en esta cara (p → v). */
  p: IdVertice;
  /** El otro extremo de la arista que sale (v → n): la compartida con la cara siguiente del abanico. */
  n: IdVertice;
}

/** Las caras alrededor de `v` en orden (cada una comparte su arista de salida con la siguiente), o null si la malla está abierta ahí. */
function abanico(t: Trabajo, v: IdVertice, dir: Map<string, IdCara>): EntradaAbanico[] | null {
  let inicio: IdCara | null = null;
  for (const [id, l] of t.caras) if (l.includes(v)) {
    inicio = id;
    break;
  }
  if (inicio === null) return null;
  const out: EntradaAbanico[] = [];
  let c = inicio;
  for (let guard = 0; guard < 256; guard++) {
    const l = t.caras.get(c)!;
    const i = l.indexOf(v);
    const e = { cara: c, p: l[(i + l.length - 1) % l.length]!, n: l[(i + 1) % l.length]! };
    out.push(e);
    const sig = dir.get(`${e.n}>${v}`);
    if (sig === undefined) return null;
    if (sig === inicio) return out;
    c = sig;
  }
  return null;
}

// — Biselar y redondear —

interface PlanBisel {
  /** Por cara y vértice: los ids que reemplazan al vértice en esa cara, en el orden de la cara. */
  reemplazos: Map<IdCara, Map<IdVertice, IdVertice[]>>;
  /** Por vértice y arista biselada: el perfil completo, de la cara donde la arista sale a la cara donde entra. */
  perfiles: Map<string, IdVertice[]>;
  tapas: { v: IdVertice; lazo: IdVertice[] }[];
}

type Punto = { id: IdVertice } | { p: Vec3; planos: Plano[] };

/**
 * Biselar (`segmentos` = 1) o redondear (`segmentos` ≥ 2) las aristas elegidas (`OperacionBiselar`). El ancho es la distancia, dentro de cada cara vecina,
 * entre la arista de antes y el borde nuevo (como el «Offset» de un bisel). El perfil redondo es un arco de cónica tangente a las dos caras (un cuarto de
 * círculo exacto en una esquina recta). Donde se juntan dos aristas biseladas, sus franjas se cortan a inglete; donde se juntan tres o más, se tapa la esquina.
 * Si el ancho no cabe, el motivo dice hasta cuántos mm llega. Pura.
 */
export function biselar(malla: MallaPieza, pedido: PedidoBiselar): ResultadoOperacion {
  if (!Array.isArray(pedido.aristas) || pedido.aristas.length === 0) return falla(MOTIVOS_POLIGONAL.sinAristas);
  if (!(pedido.anchoMm > 0) || !Number.isFinite(pedido.anchoMm)) return falla(MOTIVOS_POLIGONAL.ancho);
  const seg = pedido.segmentos;
  if (!Number.isInteger(seg) || seg < 1 || seg > SEGMENTOS_MAX_BISEL) return falla(MOTIVOS_POLIGONAL.segmentos);
  const t0 = new Trabajo(malla);
  const dir = t0.dirigidas();
  const elegidas = new Set<IdArista>();
  for (const id of pedido.aristas) {
    const ab = leerIdArista(id);
    if (!ab || !dir.has(`${ab[0]}>${ab[1]}`) || !dir.has(`${ab[1]}>${ab[0]}`)) return falla(MOTIVOS_POLIGONAL.aristaNoExiste);
    elegidas.add(idArista(ab[0], ab[1]));
  }
  const prueba = planearBisel(t0, dir, elegidas, pedido.anchoMm);
  if (!prueba.ok) {
    if (prueba.motivo !== 'no-cabe') return falla(prueba.motivo, prueba.motivo === MOTIVOS_POLIGONAL.abierta ? { codigo: 'malla-abierta' } : {});
    // El mayor ancho entero que cabe (búsqueda binaria sobre la misma prueba geométrica, sin armar la malla).
    let lo = 0;
    let hi = Math.ceil(pedido.anchoMm) - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (planearBisel(t0, dir, elegidas, mid).ok) lo = mid;
      else hi = mid - 1;
    }
    const cifra = Number.isInteger(pedido.anchoMm) ? pedido.anchoMm : pedido.anchoMm.toFixed(1);
    const motivo = lo >= 1 ? `No cabe: ${cifra} mm. El bisel llega hasta ${lo} mm` : `No cabe: ${cifra} mm. Las caras junto a la arista son muy angostas`;
    return falla(motivo, { codigo: 'no-cabe' });
  }
  const t = new Trabajo(malla);
  const plan = armarBisel(t, prueba.puntos, elegidas, seg, dir);
  aplicarBisel(t, plan, elegidas);
  return t.resultado();
}

type Prueba = { ok: true; puntos: PuntosBisel } | { ok: false; motivo: string };

/** Lo que el plan sabe de cada vértice tocado: su abanico y el punto (antes de redondear) que lo reemplaza en cada cara. */
type PuntosBisel = Map<IdVertice, { fan: EntradaAbanico[]; enCara: Map<IdCara, Punto[]>; deslizar: Map<IdVertice, number> }>;

/** La parte geométrica del bisel: los puntos que reemplazan a cada vértice, y si caben. No cambia nada. */
function planearBisel(t: Trabajo, dir: Map<string, IdCara>, elegidas: Set<IdArista>, w: number): Prueba {
  const tocados = new Set<IdVertice>();
  for (const id of elegidas) for (const v of leerIdArista(id)!) tocados.add(v);
  const B = (a: IdVertice, b: IdVertice) => elegidas.has(idArista(a, b));
  const puntos: PuntosBisel = new Map();
  // Cuánto se desliza cada punto sobre una arista sin biselar, por extremo: «v>u» → mm desde v.
  const deslizGlobal = new Map<string, number>();
  for (const v of tocados) {
    const fan = abanico(t, v, dir);
    if (!fan) return { ok: false, motivo: MOTIVOS_POLIGONAL.abierta };
    const pv = t.p(v);
    const k = fan.length;
    const seno = (a: IdVertice, b: IdVertice) => {
      const ua = unit(sub(t.p(a), pv));
      const ub = unit(sub(t.p(b), pv));
      return largo(cross(ua, ub));
    };
    // Deslizamiento de cada arista sin biselar e_i = (v, n_i). Si la arista es plana (sus dos caras en un mismo plano) y casi sigue la línea de la
    // biselada (el borde de un hueco redondo pasado a cuadriláteros), el punto no se desliza: se pone en ese plano, sobre el borde nuevo.
    const desl = new Map<IdVertice, number>();
    const libre = new Map<IdVertice, Vec3>();
    for (let i = 0; i < k; i++) {
      const f = fan[i]!;
      const g = fan[(i + 1) % k]!;
      if (B(v, f.n)) continue;
      const lados = [
        { otra: f.p, s: B(v, f.p), cara: f.cara, izq: (n: Vec3) => unit(cross(n, sub(pv, t.p(f.p)))) },
        { otra: g.n, s: B(v, g.n), cara: g.cara, izq: (n: Vec3) => unit(cross(n, sub(t.p(g.n), pv))) },
      ].filter((x) => x.s);
      if (lados.length === 0) continue;
      const pf = t.plano(f.cara)!;
      const pg = t.plano(g.cara)!;
      const plana = dot(pf.n, pg.n) > 0.9998;
      if (plana && lados.some((x) => seno(x.otra, f.n) < 0.3)) {
        // Las rectas a `w` de cada biselada, dentro de su cara; con dos, su cruce (o el medio si son paralelas).
        const rectas = lados.map((x) => {
          const dirx = unit(sub(t.p(x.otra), pv));
          return { o: add(pv, mul(x.izq(pf.n), w)), d: dirx, perp: x.izq(pf.n) };
        });
        let q: Vec3;
        if (rectas.length === 2) {
          const [r1, r2] = rectas as [(typeof rectas)[0], (typeof rectas)[0]];
          const den = dot(r2.d, r1.perp);
          q = Math.abs(den) < 0.05 ? mul(add(r1.o, r2.o), 0.5) : add(r2.o, mul(r2.d, dot(sub(r1.o, r2.o), r1.perp) / den));
        } else q = rectas[0]!.o;
        libre.set(f.n, q);
        const d = dot(sub(q, pv), unit(sub(t.p(f.n), pv)));
        if (d > 0) deslizGlobal.set(`${v}>${f.n}`, d);
        continue;
      }
      let d = 0;
      for (const x of lados) {
        const sn = seno(x.otra, f.n);
        if (sn < 0.05) return { ok: false, motivo: MOTIVOS_POLIGONAL.enLinea };
        d = Math.max(d, w / sn);
      }
      desl.set(f.n, d);
      if (d > 0) deslizGlobal.set(`${v}>${f.n}`, d);
    }
    const sobre = (u: IdVertice): Punto => {
      const caras = fan.filter((e) => e.n === u || e.p === u).map((e) => t.plano(e.cara)!);
      const q = libre.get(u);
      if (q) return { p: q, planos: caras };
      const d = desl.get(u) ?? 0;
      if (d === 0) return { id: v };
      return { p: add(pv, mul(unit(sub(t.p(u), pv)), d)), planos: caras };
    };
    const enCara = new Map<IdCara, Punto[]>();
    for (const f of fan) {
      const bin = B(v, f.p);
      const bout = B(v, f.n);
      let lista: Punto[];
      if (bin && bout) {
        const a = unit(sub(t.p(f.p), pv));
        const b = unit(sub(t.p(f.n), pv));
        const sn = largo(cross(a, b));
        if (sn < 0.05) return { ok: false, motivo: MOTIVOS_POLIGONAL.enLinea };
        const pl = t.plano(f.cara)!;
        const convexa = dot(cross(sub(pv, t.p(f.p)), sub(t.p(f.n), pv)), pl.n) > 0;
        const q = add(pv, mul(add(a, b), ((convexa ? 1 : -1) * w) / sn));
        lista = [{ p: q, planos: [pl] }];
      } else if (bin) lista = [sobre(f.n)];
      else if (bout) lista = [sobre(f.p)];
      else lista = [sobre(f.p), sobre(f.n)];
      enCara.set(f.cara, lista);
    }
    puntos.set(v, { fan, enCara, deslizar: desl });
  }
  // ¿Cabe? Sobre cada arista sin biselar, lo que se desliza desde sus dos extremos no llega a cruzarse.
  for (const [k, d] of deslizGlobal) {
    const [v, u] = k.split('>').map(Number) as [number, number];
    const l = largo(sub(t.p(u), t.p(v)));
    const otro = deslizGlobal.get(`${u}>${v}`) ?? 0;
    if (d + otro > l - 1) return { ok: false, motivo: 'no-cabe' };
  }
  // Sobre cada arista biselada, el borde nuevo en cada cara sigue apuntando igual (no se da vuelta) y mide al menos 1 mm.
  const punto = (pt: Punto): Vec3 => ('id' in pt ? t.p(pt.id) : pt.p);
  for (const id of elegidas) {
    const [a, b] = leerIdArista(id)!;
    const ab = sub(t.p(b), t.p(a));
    for (const c of [dir.get(`${a}>${b}`)!, dir.get(`${b}>${a}`)!]) {
      const pa = puntos.get(a)!.enCara.get(c)!;
      const pb = puntos.get(b)!.enCara.get(c)!;
      const borde = sub(punto(pb[0]!), punto(pa[0]!));
      if (dot(borde, unit(ab)) < 1) return { ok: false, motivo: 'no-cabe' };
    }
  }
  return { ok: true, puntos };
}

function armarBisel(t: Trabajo, puntos: PuntosBisel, elegidas: Set<IdArista>, seg: number, dir: Map<string, IdCara>): PlanBisel {
  const B = (a: IdVertice, b: IdVertice) => elegidas.has(idArista(a, b));
  const reemplazos = new Map<IdCara, Map<IdVertice, IdVertice[]>>();
  const perfiles = new Map<string, IdVertice[]>();
  const tapas: PlanBisel['tapas'] = [];
  void dir;
  for (const [v, { fan, enCara }] of puntos) {
    const pv = t.p(v);
    // Ids por posición, solo entre los puntos de este vértice (dos franjas que llegan al mismo punto lo comparten).
    const porPos = new Map<string, IdVertice>();
    const idDe = (pt: Punto): IdVertice => {
      if ('id' in pt) return pt.id;
      const r = redondearEnPlanos(pt.p, pt.planos);
      const key = r.join(',');
      if (r[0] === pv[0] && r[1] === pv[1] && r[2] === pv[2]) return v;
      let id = porPos.get(key);
      if (id === undefined) porPos.set(key, (id = t.vertice(r)));
      return id;
    };
    const idsCara = new Map<IdCara, IdVertice[]>();
    for (const f of fan) {
      const ids = enCara.get(f.cara)!.map(idDe);
      const l = ids.filter((x, i) => i === 0 || x !== ids[i - 1]);
      idsCara.set(f.cara, l);
      let m = reemplazos.get(f.cara);
      if (!m) reemplazos.set(f.cara, (m = new Map()));
      m.set(v, l);
    }
    // Perfiles de las aristas biseladas, de f_i (la sale) a f_{i+1} (la entra), con control en v.
    const hueco: IdVertice[] = [];
    for (let i = 0; i < fan.length; i++) {
      const f = fan[i]!;
      const g = fan[(i + 1) % fan.length]!;
      const cadena = idsCara.get(f.cara)!;
      hueco.push(...cadena);
      if (!B(v, f.n)) continue;
      const A = cadena[cadena.length - 1]!;
      const Bp = idsCara.get(g.cara)![0]!;
      const interior = perfilInterior(t, v, A, Bp, seg, idDe);
      perfiles.set(`${v}|${idArista(v, f.n)}`, [A, ...interior, Bp]);
      hueco.push(...interior);
    }
    const lazo = colapsar(hueco.reverse());
    if (lazo.length >= 3) tapas.push({ v, lazo });
  }
  return { reemplazos, perfiles, tapas };
}

/** Los puntos interiores del perfil de A a B con control en v (cónica racional: arco de círculo cuando los dos tramos miden igual). Simétrico en A ↔ B. */
function perfilInterior(t: Trabajo, v: IdVertice, A: IdVertice, B: IdVertice, seg: number, idDe: (pt: Punto) => IdVertice): IdVertice[] {
  if (seg <= 1 || A === B) return [];
  const al = A < B;
  const [a, b] = al ? [t.p(A), t.p(B)] : [t.p(B), t.p(A)];
  const pv = t.p(v);
  const ua = unit(sub(a, pv));
  const ub = unit(sub(b, pv));
  const beta = Math.acos(Math.max(-1, Math.min(1, dot(ua, ub))));
  const wc = Math.sin(beta / 2);
  const pl = planoDe([a, pv, b]);
  const out: IdVertice[] = [];
  for (let k = 1; k < seg; k++) {
    const kk = al ? k : seg - k;
    const s = kk / seg;
    const u = (seg - kk) / seg;
    const w0 = u * u;
    const w1 = 2 * s * u * wc;
    const w2 = s * s;
    const den = w0 + w1 + w2;
    const p: Vec3 = [0, 1, 2].map((i) => (w0 * a[i]! + w1 * pv[i]! + w2 * b[i]!) / den) as Vec3;
    out.push(idDe({ p, planos: pl ? [pl] : [] }));
  }
  return out;
}

/** Quita repetidos seguidos (en ciclo) y las puntas «x, y, x» hasta que no quede ninguna. */
function colapsar(l0: IdVertice[]): IdVertice[] {
  let l = [...l0];
  for (let guard = 0; guard < 1000; guard++) {
    const antes = l.length;
    l = l.filter((x, i) => x !== l[(i + 1) % l.length]);
    if (l.length < 3) return l.length === 2 && l[0] === l[1] ? [] : l;
    for (let i = 0; i < l.length; i++) {
      const a = l[(i + l.length - 1) % l.length]!;
      const c = l[(i + 1) % l.length]!;
      if (a === c) {
        // quita la punta l[i] y una de sus vecinas iguales
        const j = (i + 1) % l.length;
        l = l.filter((_, k) => k !== i && k !== j);
        break;
      }
    }
    if (l.length === antes) return l;
  }
  return l;
}

function aplicarBisel(t: Trabajo, plan: PlanBisel, elegidas: Set<IdArista>): void {
  const tocadas = new Set<IdCara>();
  const dir0 = t.dirigidas();
  // Franjas de cada arista: F1 la recorre a → b, F2 b → a. Perfil en a de F1 a F2; en b viene de F2 a F1 y se da vuelta.
  const franjas: IdVertice[][] = [];
  for (const id of elegidas) {
    const [a, b] = leerIdArista(id)!;
    const pa = plan.perfiles.get(`${a}|${id}`)!;
    const pb = [...plan.perfiles.get(`${b}|${id}`)!].reverse();
    const f1 = dir0.get(`${a}>${b}`)!;
    const deA = plan.reemplazos.get(f1)!.get(a)!;
    // El perfil en a sale de la cara donde a → b (F1) solo si esa cara es la que precede a la arista en el abanico de a: si no, darlo vuelta.
    const Pa = pa[0] === deA[deA.length - 1] ? pa : [...pa].reverse();
    const deB = plan.reemplazos.get(f1)!.get(b)!;
    const Pb = pb[0] === deB[0] ? pb : [...pb].reverse();
    for (let k = 0; k + 1 < Pa.length; k++) franjas.push([Pa[k]!, Pa[k + 1]!, Pb[k + 1]!, Pb[k]!]);
  }
  // Reemplazar los vértices en las caras de siempre.
  for (const [c, m] of plan.reemplazos) {
    const l = t.caras.get(c)!;
    const nueva: IdVertice[] = [];
    for (const x of l) nueva.push(...(m.get(x) ?? [x]));
    t.caras.set(c, nueva);
    tocadas.add(c);
  }
  for (const f of franjas) tocadas.add(t.cara(f));
  for (const { lazo } of plan.tapas) {
    const ps = t.ps(lazo);
    if (esPlana(ps)) {
      const c = t.cara(lazo);
      if (!fusionarCoplanar(t, c)) tocadas.add(c);
    } else {
      // Esquina curva: abanico desde un punto en el medio.
      const m = redondearEnPlanos(mul(ps.reduce(add, [0, 0, 0] as Vec3), 1 / ps.length), []);
      const centro = t.vertice(m);
      for (let i = 0; i < lazo.length; i++) tocadas.add(t.cara([lazo[i]!, lazo[(i + 1) % lazo.length]!, centro]));
    }
  }
  t.limpiar();
  t.aplanar(tocadas);
}

/** Une la cara `c` con una vecina coplanar con la que comparte exactamente una arista (la tapa de un redondeo con la cara lateral). */
function fusionarCoplanar(t: Trabajo, c: IdCara): boolean {
  const lc = t.caras.get(c)!;
  const pc = t.plano(c);
  if (!pc) return false;
  for (const [g, lg] of t.caras) {
    if (g === c) continue;
    const comunes: number[] = [];
    for (let i = 0; i < lg.length; i++) {
      const x = lg[i]!;
      const y = lg[(i + 1) % lg.length]!;
      const j = lc.indexOf(y);
      if (j >= 0 && lc[(j + 1) % lc.length] === x) comunes.push(i);
    }
    if (comunes.length !== 1) continue;
    const pg = t.plano(g);
    if (!pg || dot(pg.n, pc.n) < 0.9999 || !t.ps(lc).every((p) => Math.abs(dot(pg.n, p) - pg.d) <= TOLERANCIA_PLANA_MM * 0.5)) continue;
    const i = comunes[0]!;
    const x = lg[i]!;
    const y = lg[(i + 1) % lg.length]!;
    // En c: y → x → … → y; se inserta lo de después de x hasta antes de y.
    const jx = lc.indexOf(x);
    const cadena: IdVertice[] = [];
    for (let k = 1; k < lc.length - 1; k++) cadena.push(lc[(jx + k) % lc.length]!);
    if (cadena.some((v) => lg.includes(v))) continue;
    t.caras.set(g, [...lg.slice(0, i + 1), ...cadena, ...lg.slice(i + 1)]);
    t.quitarCara(c);
    return true;
  }
  return false;
}

// — Bucle de aristas —

/**
 * El bucle de aristas que pasa por una arista (`BucleDeAristas`, Alt + clic o «Toda la vuelta»). En un vértice con cuatro caras de cuatro lados sigue por la arista de enfrente (el
 * bucle de siempre entre caras de cuatro lados); en uno de tres o de cinco o más, sigue por el borde de la cara vecina que más mira hacia arriba o abajo
 * (empate: la de id menor): así «toda la vuelta» desde una arista de arriba de un Bloque da sus cuatro aristas de arriba. Ordenado por el recorrido, empieza
 * por la arista dada. Si la arista no existe, vacío. Solo lee.
 */
export function bucleDeAristas(malla: MallaPieza, arista: IdArista): IdArista[] {
  const ab = leerIdArista(arista);
  if (!ab) return [];
  const t = new Trabajo(malla);
  const dir = t.dirigidas();
  if (!dir.has(`${ab[0]}>${ab[1]}`) || !dir.has(`${ab[1]}>${ab[0]}`)) return [];
  const caraGuia = (a: IdVertice, b: IdVertice): IdCara => {
    const c1 = dir.get(`${a}>${b}`)!;
    const c2 = dir.get(`${b}>${a}`)!;
    const y1 = Math.abs(t.plano(c1)?.n[1] ?? 0);
    const y2 = Math.abs(t.plano(c2)?.n[1] ?? 0);
    return Math.abs(y1 - y2) > 1e-6 ? (y1 > y2 ? c1 : c2) : Math.min(c1, c2);
  };
  /** El ángulo (rad) entre las normales de las dos caras de una arista: 0 en una arista plana, π/2 en el filo de un Bloque. */
  const diedro = (a: IdVertice, b: IdVertice): number => {
    const c1 = dir.get(`${a}>${b}`);
    const c2 = dir.get(`${b}>${a}`);
    if (c1 === undefined || c2 === undefined) return 0;
    const n1 = t.plano(c1)?.n;
    const n2 = t.plano(c2)?.n;
    return n1 && n2 ? Math.acos(Math.max(-1, Math.min(1, dot(n1, n2)))) : 0;
  };
  const recorrer = (desde: IdVertice, hacia: IdVertice, vistas: Set<IdArista>): IdArista[] => {
    const out: IdArista[] = [];
    let u = desde;
    let v = hacia;
    for (let guard = 0; guard < 10_000; guard++) {
      const fan = abanico(t, v, dir);
      if (!fan) return out;
      let w: IdVertice | undefined;
      const filo = diedro(u, v);
      if (fan.length === 4 && fan.every((e) => t.caras.get(e.cara)!.length === 4)) {
        const i = fan.findIndex((e) => e.n === u);
        const enfrente = fan[(i + 2) % 4]!.n;
        if (Math.abs(diedro(v, enfrente) - filo) <= 0.35) w = enfrente;
      }
      if (w === undefined) {
        // Entre todas las aristas del vértice, la que dobla igual que la de llegada (el mismo filo) y gira menos; empate: la de la cara guía.
        const pu = unit(sub(t.p(v), t.p(u)));
        const opciones = fan
          .map((e) => e.n)
          .filter((x) => x !== u)
          .map((x) => ({ w: x, dif: Math.abs(diedro(v, x) - filo), giro: Math.acos(Math.max(-1, Math.min(1, dot(pu, unit(sub(t.p(x), t.p(v))))))) }))
          .sort((a, b) => a.dif - b.dif || a.giro - b.giro);
        const [o1, o2] = opciones;
        if (o1 && (!o2 || o2.dif - o1.dif > 0.02 || o2.giro - o1.giro > 0.02)) w = o1.w;
        else {
          const g = caraGuia(u, v);
          const l = t.caras.get(g)!;
          const i = l.indexOf(v);
          const prev = l[(i + l.length - 1) % l.length]!;
          w = prev === u ? l[(i + 1) % l.length]! : prev;
        }
      }
      const id = idArista(v, w);
      if (vistas.has(id)) return out;
      vistas.add(id);
      out.push(id);
      u = v;
      v = w;
    }
    return out;
  };
  const id0 = idArista(ab[0], ab[1]);
  const vistas = new Set<IdArista>([id0]);
  const ida = recorrer(ab[0], ab[1], vistas);
  const vuelta = recorrer(ab[1], ab[0], vistas);
  return [id0, ...ida, ...vuelta.reverse()];
}

/** Bucle de BL-P9 (`Malla.md` MO5): `cortes` cortes paralelos a lo largo del anillo de caras de cuatro lados que cruza la arista. */
export interface PedidoCortarBucle {
  arista: IdArista;
  /** Cuántos cortes (1 a `CORTES_MAX_BUCLE`); con más de uno, repartidos parejos. */
  cortes?: number;
  /** Dónde va el corte con uno solo, en % de la arista desde su vértice de id menor (1–99; 50 por defecto). */
  dondePct?: number;
}

/**
 * Corta un bucle (*loop cut*): recorre el anillo de caras de cuatro lados que cruza la arista y parte cada una en `cortes + 1` con aristas paralelas. Si el
 * anillo llega a una cara que no es de cuatro lados, ahí termina y esa cara gana el punto sobre su borde. No cambia el volumen. Pura.
 */
export function cortarBucle(malla: MallaPieza, pedido: PedidoCortarBucle): ResultadoOperacion {
  const cortes = pedido.cortes ?? 1;
  if (!Number.isInteger(cortes) || cortes < 1 || cortes > CORTES_MAX_BUCLE) return falla(MOTIVOS_POLIGONAL.cortes);
  const donde = pedido.dondePct ?? 50;
  if (!(donde >= 1 && donde <= 99)) return falla(MOTIVOS_POLIGONAL.donde);
  const ab = leerIdArista(pedido.arista);
  const t = new Trabajo(malla);
  const dir = t.dirigidas();
  if (!ab || !dir.has(`${ab[0]}>${ab[1]}`) || !dir.has(`${ab[1]}>${ab[0]}`)) return falla(MOTIVOS_POLIGONAL.aristaNoExiste);
  // Anillo: aristas orientadas (s → e) y las caras de cuatro lados entre ellas.
  const aristas: [IdVertice, IdVertice][] = [[ab[0], ab[1]]];
  const quads: { cara: IdCara; uno: [IdVertice, IdVertice]; otro: [IdVertice, IdVertice] }[] = [];
  const vistasC = new Set<IdCara>();
  const vistasA = new Set<IdArista>([idArista(ab[0], ab[1])]);
  const avanzar = (s0: IdVertice, e0: IdVertice, cara0: IdCara, alFinal: boolean) => {
    let s = s0;
    let e = e0;
    let c: IdCara | undefined = cara0;
    for (let guard = 0; guard < 10_000 && c !== undefined; guard++) {
      if (vistasC.has(c)) return;
      const l: IdVertice[] = t.caras.get(c)!;
      if (l.length !== 4) return;
      vistasC.add(c);
      const is = l.indexOf(s);
      const ie = l.indexOf(e);
      const s2: IdVertice = l[(is + (l[(is + 1) % 4] === e ? 3 : 1)) % 4]!;
      const e2: IdVertice = l[(ie + (l[(ie + 1) % 4] === s ? 3 : 1)) % 4]!;
      quads.push({ cara: c, uno: [s, e], otro: [s2, e2] });
      const id = idArista(s2, e2);
      if (vistasA.has(id)) return;
      vistasA.add(id);
      if (alFinal) aristas.push([s2, e2]);
      else aristas.unshift([s2, e2]);
      c = dir.get(`${s2}>${e2}`) === c ? dir.get(`${e2}>${s2}`) : dir.get(`${s2}>${e2}`);
      s = s2;
      e = e2;
    }
  };
  avanzar(ab[0], ab[1], dir.get(`${ab[0]}>${ab[1]}`)!, true);
  avanzar(ab[0], ab[1], dir.get(`${ab[1]}>${ab[0]}`)!, false);
  if (quads.length === 0) return falla(MOTIVOS_POLIGONAL.sinBucle);
  const fracciones = cortes === 1 ? [donde / 100] : Array.from({ length: cortes }, (_, j) => (j + 1) / (cortes + 1));
  // Puntos sobre cada arista del anillo, de s hacia e.
  const puntosDe = new Map<string, IdVertice[]>();
  for (const [s, e] of aristas) {
    const ps = t.p(s);
    const pe = t.p(e);
    const planos = [dir.get(`${s}>${e}`), dir.get(`${e}>${s}`)].filter((c): c is IdCara => c !== undefined).map((c) => t.plano(c)!);
    const ids = fracciones.map((f) => t.vertice(redondearEnPlanos(add(ps, mul(sub(pe, ps), f)), planos)));
    puntosDe.set(`${s}>${e}`, ids);
  }
  const rieles = (s: IdVertice, e: IdVertice) => [s, ...puntosDe.get(`${s}>${e}`)!, e];
  const tocadas = new Set<IdCara>();
  // Caras del anillo: se rearman en tiras; las demás ganan los puntos en su borde.
  for (const q of quads) {
    const l = t.caras.get(q.cara)!;
    const r1 = rieles(...q.uno);
    const r2 = rieles(...q.otro);
    const adelante = l[(l.indexOf(q.uno[0]) + 1) % 4] === q.uno[1];
    const tiras: IdVertice[][] = [];
    for (let j = 0; j + 1 < r1.length; j++) tiras.push(adelante ? [r1[j]!, r1[j + 1]!, r2[j + 1]!, r2[j]!] : [r1[j + 1]!, r1[j]!, r2[j]!, r2[j + 1]!]);
    t.caras.set(q.cara, tiras[0]!);
    tocadas.add(q.cara);
    for (const tira of tiras.slice(1)) tocadas.add(t.cara(tira, q.cara));
  }
  const enAnillo = new Set(quads.map((q) => q.cara));
  for (const [s, e] of aristas) {
    const ids = puntosDe.get(`${s}>${e}`)!;
    for (const [id, l] of t.caras) {
      if (enAnillo.has(id) || t.nuevasC.includes(id)) continue;
      for (let i = 0; i < l.length; i++) {
        const x = l[i]!;
        const y = l[(i + 1) % l.length]!;
        if ((x === s && y === e) || (x === e && y === s)) {
          const ins = x === s ? ids : [...ids].reverse();
          t.caras.set(id, [...l.slice(0, i + 1), ...ins, ...l.slice(i + 1)]);
          tocadas.add(id);
          break;
        }
      }
    }
  }
  t.aplanar(tocadas);
  return t.resultado();
}

// — Subdividir —

/** Subdividir con «veces» (BL-P9: 1, 2 o 3). El contrato `PedidoSubdividir` más este campo opcional; sin él, una vez. */
export interface PedidoSubdividirVeces extends PedidoSubdividir {
  veces?: number;
}

/**
 * Subdivide las caras elegidas (todas si falta la lista; `OperacionSubdividir`). Un triángulo se parte en cuatro por los medios de sus aristas; una cara de
 * cuatro o más lados, en tantos cuadriláteros como lados desde su centro (una cara con esquinas entrantes se triangula antes). Las caras vecinas que no se
 * eligieron ganan el punto medio en su borde (la malla sigue cerrada). Con `aristaMaxMm` («Afinar», D-100) repite solo sobre las caras con alguna arista más
 * larga, hasta que ninguna pase o hasta el tope de triángulos (`no-cabe`, con la cifra). No cambia el volumen. Pura.
 */
export function subdividir(malla: MallaPieza, pedido: PedidoSubdividirVeces = {}, opciones: { topeTriangulos?: number } = {}): ResultadoOperacion {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const veces = pedido.veces ?? 1;
  if (!Number.isInteger(veces) || veces < 1 || veces > VECES_MAX_SUBDIVIDIR) return falla(MOTIVOS_POLIGONAL.veces);
  if (pedido.aristaMaxMm !== undefined && !(pedido.aristaMaxMm >= 2)) return falla(MOTIVOS_POLIGONAL.aristaMax);
  const t = new Trabajo(malla);
  let sel: Set<IdCara>;
  if (pedido.caras) {
    if (pedido.caras.length === 0) return falla(MOTIVOS_POLIGONAL.sinCaras);
    if (pedido.caras.some((c) => !t.caras.has(c))) return falla(MOTIVOS_POLIGONAL.caraNoExiste);
    sel = new Set(pedido.caras);
  } else sel = new Set(t.caras.keys());
  const noCabe = () => {
    const tris = [...t.caras.values()].reduce((s, l) => s + l.length - 2, 0);
    return falla(`No cabe: ${tris} triángulos, el tope es ${tope}`, { codigo: 'no-cabe', problema: 'tope' });
  };
  if (pedido.aristaMaxMm !== undefined) {
    const max = pedido.aristaMaxMm;
    for (let paso = 0; paso < 16; paso++) {
      const largas = [...sel].filter((c) => {
        const l = t.caras.get(c);
        return l !== undefined && l.some((a, i) => largo(sub(t.p(l[(i + 1) % l.length]!), t.p(a))) > max);
      });
      if (largas.length === 0) return t.resultado();
      const nuevas = subdividirUnaVez(t, new Set(largas));
      for (const c of nuevas) sel.add(c);
      if (triangulosDeMalla({ caras: [...t.caras.values()].map((v) => ({ id: 0, v })) }) > tope) return noCabe();
    }
    return t.resultado();
  }
  for (let k = 0; k < veces; k++) {
    sel = subdividirUnaVez(t, sel);
    if (triangulosDeMalla({ caras: [...t.caras.values()].map((v) => ({ id: 0, v })) }) > tope) return noCabe();
  }
  return t.resultado();
}

/** Una pasada de subdividir sobre las caras dadas; devuelve las caras que salieron de ellas. */
function subdividirUnaVez(t: Trabajo, sel0: Set<IdCara>): Set<IdCara> {
  const sel = new Set<IdCara>();
  // Caras con esquinas entrantes: primero en triángulos (su centro podría caer fuera).
  for (const c of sel0) {
    const l = t.caras.get(c);
    if (!l) continue;
    if (l.length > 3 && !esConvexa(t.ps(l))) {
      const tris = triangularLazo(t.ps(l))!;
      t.caras.set(c, tris[0]!.map((k) => l[k]!));
      sel.add(c);
      for (const tr of tris.slice(1)) sel.add(t.cara(tr.map((k) => l[k]!), c));
    } else sel.add(c);
  }
  const dir = t.dirigidas();
  // Planos de antes, para redondear los puntos nuevos sin sacarlos de sus caras.
  const planos = new Map<IdCara, Plano | null>();
  const planoDeCara = (c: IdCara | undefined) => {
    if (c === undefined) return null;
    if (!planos.has(c)) planos.set(c, t.plano(c));
    return planos.get(c)!;
  };
  const medios = new Map<IdArista, IdVertice>();
  const pendientes: [IdVertice, IdVertice, IdVertice][] = [];
  for (const c of sel) {
    const l = t.caras.get(c)!;
    for (let i = 0; i < l.length; i++) {
      const a = l[i]!;
      const b = l[(i + 1) % l.length]!;
      const id = idArista(a, b);
      if (medios.has(id)) continue;
      const pa = t.p(a);
      const pb = t.p(b);
      const suma = add(pa, pb);
      const m: VerticeMm = suma.every((x) => x % 2 === 0)
        ? (mul(suma, 0.5).map((x) => x || 0) as VerticeMm)
        : redondearEnPlanos(mul(suma, 0.5), [planoDeCara(dir.get(`${a}>${b}`)), planoDeCara(dir.get(`${b}>${a}`))].filter((p): p is Plano => p !== null));
      const idm = t.vertice(m);
      medios.set(id, idm);
      pendientes.push([Math.min(a, b), Math.max(a, b), idm]);
    }
  }
  // Las caras originales de lo elegido, antes de insertar los medios.
  const originales = new Map([...sel].map((c) => [c, [...t.caras.get(c)!]] as const));
  for (const [a, b, m] of pendientes) t.insertarEnArista(a, b, [m]);
  const salida = new Set<IdCara>();
  const tocadas = new Set<IdCara>();
  for (const [c, l] of originales) {
    const n = l.length;
    const m = (i: number) => medios.get(idArista(l[i]!, l[(i + 1) % n]!))!;
    let trozos: IdVertice[][];
    if (n === 3) {
      trozos = [
        [l[0]!, m(0), m(2)],
        [m(0), l[1]!, m(1)],
        [m(1), l[2]!, m(2)],
        [m(0), m(1), m(2)],
      ];
    } else {
      const pl = planoDeCara(c);
      const centro = mul(t.ps(l).reduce(add, [0, 0, 0] as Vec3), 1 / n);
      const idc = t.vertice(redondearEnPlanos(centro, pl ? [pl] : []));
      trozos = l.map((v, i) => [v, m(i), idc, m((i + n - 1) % n)]);
    }
    // Un trozo sin área (tres puntos que el redondeo dejó en línea, en una cara muy fina): la cara no se parte; queda con sus puntos medios en el borde.
    if (trozos.some((tr) => largo(newell(t.ps(tr))) < 1)) {
      const conMedios: IdVertice[] = [];
      l.forEach((v, i) => conMedios.push(v, m(i)));
      t.caras.set(c, conMedios);
      tocadas.add(c);
      continue;
    }
    t.caras.set(c, trozos[0]!);
    salida.add(c);
    tocadas.add(c);
    for (const tr of trozos.slice(1)) {
      const id = t.cara(tr, c);
      salida.add(id);
      tocadas.add(id);
    }
  }
  // Las vecinas que ganaron un punto medio pueden quedar apenas torcidas: se revisan también.
  for (const [a, b] of pendientes) {
    const c1 = dir.get(`${a}>${b}`);
    const c2 = dir.get(`${b}>${a}`);
    for (const c of [c1, c2]) if (c !== undefined && !originales.has(c)) tocadas.add(c);
  }
  t.aplanar(tocadas);
  for (const c of [...salida]) if (!t.caras.has(c)) salida.delete(c);
  for (const c of t.nuevasC) if (t.caras.has(c) && salida.has(t.origen.get(c)!)) salida.add(c);
  return salida;
}

// — Cuchilla —

/** Un punto del corte: un vértice que ya existe, un punto sobre una arista o uno dentro de una cara. */
type PuntoCorte = { tipo: 'vertice'; id: IdVertice; p: Vec3 } | { tipo: 'arista'; a: IdVertice; b: IdVertice; p: Vec3 } | { tipo: 'interior'; cara: IdCara; p: Vec3 };

/** Cuchilla con «Atravesar» y otras opciones que el contrato aún no trae (pedido en la entrega); hoy, los puntos. */
export type PedidoCuchillaB = PedidoCuchilla;

/**
 * Cuchilla libre (`OperacionCuchilla`): une los puntos dados, en orden, por la superficie (en cada cara, por la recta donde la corta el plano que contiene
 * los dos puntos y la normal media de sus caras) y parte cada cara que cruza. Un punto a menos de `PEGAR_CUCHILLA_MM` de un vértice o de una arista se pega
 * a él. Si el primer o el último punto cae dentro de una cara, el corte sigue derecho hasta el borde de esa cara (una cara no puede quedar con un tajo a
 * medias). Si el último punto es el primero, el corte se cierra. No cambia el volumen. Pura.
 */
export function cuchilla(malla: MallaPieza, pedido: PedidoCuchillaB): ResultadoOperacion {
  const pts = pedido.puntos ?? [];
  if (pts.length < 2) return falla(MOTIVOS_POLIGONAL.cuchillaPocos);
  const t = new Trabajo(malla);
  const dir = t.dirigidas();
  // Pegar cada punto a su cara.
  const usuario: { cara: IdCara; punto: PuntoCorte }[] = [];
  for (const q of pts) {
    if (!t.caras.has(q.cara)) return falla(MOTIVOS_POLIGONAL.caraNoExiste);
    const pc = pegar(t, q.cara, q.pMm);
    if (!pc) return falla(MOTIVOS_POLIGONAL.cuchillaFuera);
    usuario.push({ cara: q.cara, punto: pc });
  }
  const cerrado = usuario.length > 2 && largo(sub(usuario[0]!.punto.p, usuario[usuario.length - 1]!.punto.p)) <= PEGAR_CUCHILLA_MM;
  if (cerrado) usuario[usuario.length - 1] = usuario[0]!;
  // Recorrido: pasos (cara, punto de llegada) desde el primer punto.
  const pasos: { cara: IdCara; hasta: PuntoCorte }[] = [];
  let actual = usuario[0]!.punto;
  let inicio = actual;
  if (!cerrado && actual.tipo === 'interior') {
    const sig = usuario[1]!;
    const borde = alBorde(t, actual.cara, actual.p, sub(actual.p, sig.punto.p), dir);
    if (!borde) return falla(MOTIVOS_POLIGONAL.cuchillaCamino);
    inicio = borde;
    pasos.push({ cara: actual.cara, hasta: actual });
  }
  for (let k = 0; k + 1 < usuario.length; k++) {
    const desde = usuario[k]!;
    const hasta = usuario[k + 1]!;
    const tramo = caminar(t, dir, actual, desde.cara, hasta.punto, hasta.cara);
    if (!tramo) return falla(MOTIVOS_POLIGONAL.cuchillaCamino);
    pasos.push(...tramo);
    actual = hasta.punto;
  }
  if (!cerrado && actual.tipo === 'interior') {
    const prev = usuario[usuario.length - 2]!;
    const borde = alBorde(t, actual.cara, actual.p, sub(actual.p, prev.punto.p), dir);
    if (!borde) return falla(MOTIVOS_POLIGONAL.cuchillaCamino);
    pasos.push({ cara: actual.cara, hasta: borde });
  }
  // Ids de los puntos del corte (mm enteros, sin salir de sus caras).
  const idDe = new Map<PuntoCorte, IdVertice>();
  const enArista = new Map<IdArista, { id: IdVertice; u: number; a: IdVertice }[]>();
  const clave = (pc: PuntoCorte) => (pc.tipo === 'vertice' ? `v${pc.id}` : `${pc.tipo}:${pc.p.map((x) => Math.round(x * 1000)).join(',')}`);
  const porClave = new Map<string, IdVertice>();
  const tomar = (pc: PuntoCorte): IdVertice => {
    const ya = idDe.get(pc);
    if (ya !== undefined) return ya;
    let id: IdVertice;
    if (pc.tipo === 'vertice') id = pc.id;
    else {
      const k = clave(pc);
      const hay = porClave.get(k);
      if (hay !== undefined) id = hay;
      else {
        const planos =
          pc.tipo === 'arista'
            ? [dir.get(`${pc.a}>${pc.b}`), dir.get(`${pc.b}>${pc.a}`)].map((c) => t.plano(c!)!)
            : [t.plano(pc.cara)!];
        id = t.vertice(redondearEnPlanos(pc.p, planos));
        porClave.set(k, id);
        if (pc.tipo === 'arista') {
          const ida = idArista(pc.a, pc.b);
          const lista = enArista.get(ida) ?? [];
          const [a, b] = leerIdArista(ida)!;
          const u = dot(sub(pc.p, t.p(a)), sub(t.p(b), t.p(a))) / dot(sub(t.p(b), t.p(a)), sub(t.p(b), t.p(a)));
          lista.push({ id, u, a });
          enArista.set(ida, lista);
        }
      }
    }
    idDe.set(pc, id);
    return id;
  };
  const cadena: { cara: IdCara; ids: IdVertice[]; bordes: boolean[] }[] = [];
  let previo = tomar(inicio);
  let previoBorde = inicio.tipo !== 'interior';
  for (const paso of pasos) {
    const id = tomar(paso.hasta);
    const borde = paso.hasta.tipo !== 'interior';
    const ult = cadena[cadena.length - 1];
    if (ult && ult.cara === paso.cara && !ult.bordes[ult.bordes.length - 1]) {
      ult.ids.push(id);
      ult.bordes.push(borde);
    } else cadena.push({ cara: paso.cara, ids: [previo, id], bordes: [previoBorde, borde] });
    previo = id;
    previoBorde = borde;
  }
  // Cerrado y empezando dentro de una cara: el primer tramo y el último son la misma pasada por esa cara.
  if (cerrado && cadena.length > 1) {
    const pri = cadena[0]!;
    const ult = cadena[cadena.length - 1]!;
    if (pri.cara === ult.cara && !pri.bordes[0] && !ult.bordes[ult.bordes.length - 1]) {
      ult.ids.push(...pri.ids.slice(1));
      ult.bordes.push(...pri.bordes.slice(1));
      cadena.shift();
    }
  }
  // Puntos nuevos sobre aristas: en todas las caras que las tienen, en orden.
  for (const [ida, lista] of enArista) {
    const [a, b] = leerIdArista(ida)!;
    const ordenados = [...lista].sort((x, y) => x.u - y.u).map((x) => x.id);
    t.insertarEnArista(a, b, ordenados);
  }
  // Partir cada cara cruzada (de borde a borde, con los puntos de adentro por el medio).
  const tocadas = new Set<IdCara>();
  let partidas = 0;
  for (const tr of cadena) {
    const X = tr.ids[0]!;
    const Y = tr.ids[tr.ids.length - 1]!;
    const medio = tr.ids.slice(1, -1);
    if (X === Y) return falla(MOTIVOS_POLIGONAL.cuchillaCamino);
    const candidatas = [...t.caras].filter(([id, l]) => t.origen.get(id) === tr.cara && l.includes(X) && l.includes(Y));
    let elegida: [IdCara, IdVertice[]] | undefined;
    for (const c of candidatas) {
      const ref = medio.length ? t.p(medio[0]!) : mul(add(t.p(X), t.p(Y)), 0.5);
      const pl = planoDe(t.ps(c[1]));
      if (pl && dentro(ref, t.ps(c[1]), pl.n)) {
        elegida = c;
        break;
      }
    }
    if (!elegida) {
      // A lo largo de una arista que ya existe: nada que partir.
      if (candidatas.some(([, l]) => Math.abs(l.indexOf(X) - l.indexOf(Y)) === 1 || Math.abs(l.indexOf(X) - l.indexOf(Y)) === l.length - 1)) continue;
      return falla(MOTIVOS_POLIGONAL.cuchillaCamino);
    }
    const [cid, l] = elegida;
    const ix = l.indexOf(X);
    const iy = l.indexOf(Y);
    const tramo = (i: number, j: number) => {
      const out: IdVertice[] = [];
      for (let k = i; ; k = (k + 1) % l.length) {
        out.push(l[k]!);
        if (k === j) break;
      }
      return out;
    };
    const uno = [...tramo(ix, iy), ...[...medio].reverse()];
    const dos = [...tramo(iy, ix), ...medio];
    if (uno.length < 3 || dos.length < 3) continue;
    t.caras.set(cid, uno);
    tocadas.add(cid);
    tocadas.add(t.cara(dos, cid));
    partidas++;
  }
  if (partidas === 0) return falla(MOTIVOS_POLIGONAL.cuchillaNada);
  t.aplanar(tocadas);
  return t.resultado();
}

/** Pega un punto a su cara: vértice, arista o interior; null si no está sobre ella. */
function pegar(t: Trabajo, cara: IdCara, p: Vec3): PuntoCorte | null {
  const l = t.caras.get(cara)!;
  const ps = t.ps(l);
  const pl = planoDe(ps);
  if (!pl) return null;
  const dist = dot(pl.n, p) - pl.d;
  if (Math.abs(dist) > 2 * PEGAR_CUCHILLA_MM) return null;
  const q = sub(p, mul(pl.n, dist));
  for (let i = 0; i < l.length; i++) if (largo(sub(ps[i]!, q)) <= PEGAR_CUCHILLA_MM) return { tipo: 'vertice', id: l[i]!, p: ps[i]! };
  for (let i = 0; i < l.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % l.length]!;
    const ab = sub(b, a);
    const u = dot(sub(q, a), ab) / dot(ab, ab);
    if (u <= 0 || u >= 1) continue;
    const r = add(a, mul(ab, u));
    if (largo(sub(r, q)) <= PEGAR_CUCHILLA_MM) return { tipo: 'arista', a: l[i]!, b: l[(i + 1) % l.length]!, p: r };
  }
  if (!dentro(q, ps, pl.n)) return null;
  return { tipo: 'interior', cara, p: q };
}

/** Desde un punto de una cara, en la dirección dada (proyectada a la cara), el primer punto del borde. */
function alBorde(t: Trabajo, cara: IdCara, desde: Vec3, d0: Vec3, dir: Map<string, IdCara>): PuntoCorte | null {
  void dir;
  const pl = t.plano(cara);
  if (!pl) return null;
  const d = unit(sub(d0, mul(pl.n, dot(d0, pl.n))));
  return salida(t, cara, desde, d, new Set())?.punto ?? null;
}

/** La salida de un rayo dentro de una cara: el punto del borde más cercano hacia adelante (pegado a un vértice si cae a menos de 1 mm). */
function salida(t: Trabajo, cara: IdCara, desde: Vec3, d: Vec3, excluir: Set<IdArista>): { punto: PuntoCorte } | null {
  const l = t.caras.get(cara)!;
  const n = t.plano(cara)!.n;
  let mejor: { s: number; punto: PuntoCorte } | null = null;
  for (let i = 0; i < l.length; i++) {
    const ia = l[i]!;
    const ib = l[(i + 1) % l.length]!;
    if (excluir.has(idArista(ia, ib))) continue;
    const a = t.p(ia);
    const b = t.p(ib);
    const e = sub(b, a);
    // desde + s d = a + u e (en el plano): resolver con productos cruz contra la normal.
    const den = dot(cross(d, e), n);
    if (Math.abs(den) < 1e-12) continue;
    const w = sub(a, desde);
    const s = dot(cross(w, e), n) / den;
    const u = dot(cross(w, d), n) / den;
    if (s <= 1e-6 || u < -1e-9 || u > 1 + 1e-9) continue;
    if (mejor && s >= mejor.s) continue;
    const p = add(desde, mul(d, s));
    const le = largo(e);
    let punto: PuntoCorte;
    if (u * le <= PEGAR_CUCHILLA_MM) punto = { tipo: 'vertice', id: ia, p: a };
    else if ((1 - u) * le <= PEGAR_CUCHILLA_MM) punto = { tipo: 'vertice', id: ib, p: b };
    else punto = { tipo: 'arista', a: ia, b: ib, p };
    mejor = { s, punto };
  }
  return mejor;
}

/** El camino por la superficie de un punto a otro: los pasos (cara recorrida, punto de llegada). */
function caminar(t: Trabajo, dir: Map<string, IdCara>, desde: PuntoCorte, caraDesde: IdCara, hasta: PuntoCorte, caraHasta: IdCara): { cara: IdCara; hasta: PuntoCorte }[] | null {
  const pasos: { cara: IdCara; hasta: PuntoCorte }[] = [];
  const contiene = (c: IdCara, pc: PuntoCorte) => {
    const l = t.caras.get(c)!;
    if (pc.tipo === 'vertice') return l.includes(pc.id);
    if (pc.tipo === 'arista') return l.includes(pc.a) && l.includes(pc.b);
    return pc.cara === c;
  };
  const nT = t.plano(caraHasta)!.n;
  let p = desde;
  let c = caraDesde;
  // Si el punto de partida está en el borde, la cara por donde seguir es la que contiene también el destino, si la hay.
  if (contiene(caraHasta, p)) c = caraHasta;
  const vistas = new Set<string>();
  for (let guard = 0; guard < 4 * t.caras.size + 8; guard++) {
    if (c === caraHasta || contiene(caraHasta, p) && c === caraHasta) {
      pasos.push({ cara: c, hasta });
      return pasos;
    }
    const nC = t.plano(c)!.n;
    let np = cross(sub(hasta.p, p.p), add(nC, nT));
    if (largo(np) < 1e-9) np = cross(sub(hasta.p, p.p), nC);
    if (largo(np) < 1e-9) return null;
    let d = unit(cross(np, nC));
    if (dot(d, sub(hasta.p, p.p)) < 0) d = mul(d, -1);
    const excluir = new Set<IdArista>();
    if (p.tipo === 'arista') excluir.add(idArista(p.a, p.b));
    if (p.tipo === 'vertice') {
      const l = t.caras.get(c)!;
      const i = l.indexOf(p.id);
      excluir.add(idArista(p.id, l[(i + 1) % l.length]!));
      excluir.add(idArista(p.id, l[(i + l.length - 1) % l.length]!));
    }
    const sal = salida(t, c, p.p, d, excluir);
    if (!sal) return null;
    const q = sal.punto;
    pasos.push({ cara: c, hasta: q });
    const k = `${c}|${q.tipo === 'vertice' ? q.id : q.p.join(',')}`;
    if (vistas.has(k)) return null;
    vistas.add(k);
    // La cara siguiente.
    let sig: IdCara | undefined;
    if (q.tipo === 'arista') {
      const otra = dir.get(`${q.a}>${q.b}`) === c ? dir.get(`${q.b}>${q.a}`) : dir.get(`${q.a}>${q.b}`);
      sig = otra;
    } else if (q.tipo === 'vertice') {
      if (t.caras.get(caraHasta)!.includes(q.id)) sig = caraHasta;
      else {
        const fan = abanico(t, q.id, dir) ?? [];
        for (const e of fan) {
          if (e.cara === c) continue;
          const pl = t.plano(e.cara)!;
          let dg = unit(cross(np, pl.n));
          if (dot(dg, sub(hasta.p, q.p)) < 0) dg = mul(dg, -1);
          if (dentro(add(q.p, mul(dg, 2)), t.ps(t.caras.get(e.cara)!), pl.n)) {
            sig = e.cara;
            break;
          }
        }
      }
    }
    if (sig === undefined) return null;
    p = q;
    c = sig;
  }
  return null;
}

// — Cara nueva —

/**
 * Dibuja una cara nueva entre vértices que ya existen (`OperacionCaraNueva`), en el orden dado:
 * - si recorren el borde de un hueco abierto (cada par seguido es una arista con una sola cara), lo tapa, mirando hacia afuera;
 * - si están todos en una misma cara, la parte: la cara nueva queda con esos vértices y el resto de la cara de siempre, en trozos alrededor.
 * Lo demás atravesaría la pieza: motivo. Pura.
 */
export function caraNueva(malla: MallaPieza, pedido: PedidoCaraNueva): ResultadoOperacion {
  const vs = pedido.vertices ?? [];
  if (vs.length < 3 || new Set(vs).size !== vs.length) return falla(MOTIVOS_POLIGONAL.caraPocos);
  const t = new Trabajo(malla);
  if (vs.some((v) => !t.pos.has(v))) return falla(MOTIVOS_POLIGONAL.caraVertice);
  const dir = t.dirigidas();
  // ¿Borde de un hueco? Cada arista con una sola cara; la tapa la recorre al revés que esa cara.
  const bordeIda = vs.every((v, i) => dir.has(`${vs[(i + 1) % vs.length]}>${v}`) && !dir.has(`${v}>${vs[(i + 1) % vs.length]}`));
  const bordeVuelta = vs.every((v, i) => dir.has(`${v}>${vs[(i + 1) % vs.length]}`) && !dir.has(`${vs[(i + 1) % vs.length]}>${v}`));
  if (bordeIda || bordeVuelta) {
    const lazo = bordeIda ? [...vs] : [...vs].reverse();
    const c = t.cara(lazo);
    t.aplanar([c]);
    return t.resultado();
  }
  // ¿Todos en una cara?
  for (const [id, l] of t.caras) {
    if (!vs.every((v) => l.includes(v))) continue;
    if (vs.length === l.length) return falla(MOTIVOS_POLIGONAL.caraYaExiste);
    // En el orden de la cara (o al revés, pero seguidos en ciclo).
    const idx = vs.map((v) => l.indexOf(v));
    const vueltas = (s: 1 | -1) => idx.reduce((acc, x, i) => acc + (i === 0 ? 0 : (((x - idx[i - 1]!) * s) % l.length + l.length) % l.length), 0) + ((((idx[0]! - idx[idx.length - 1]!) * s) % l.length) + l.length) % l.length;
    const s: 1 | -1 | null = vueltas(1) === l.length ? 1 : vueltas(-1) === l.length ? -1 : null;
    if (s === null) return falla(MOTIVOS_POLIGONAL.caraOrden);
    const enOrden = s === 1 ? [...vs] : [...vs].reverse();
    const pos = enOrden.map((v) => l.indexOf(v));
    const restos: IdVertice[][] = [];
    for (let i = 0; i < pos.length; i++) {
      const a = pos[i]!;
      const b = pos[(i + 1) % pos.length]!;
      const tramo: IdVertice[] = [];
      for (let k = a; ; k = (k + 1) % l.length) {
        tramo.push(l[k]!);
        if (k === b) break;
      }
      if (tramo.length > 2) restos.push(tramo);
    }
    const n0 = newell(t.ps(l));
    const nueva = enOrden;
    for (const poly of [nueva, ...restos]) {
      if (dot(newell(t.ps(poly)), n0) <= 0 || !esSimple(t.ps(poly), n0)) return falla(MOTIVOS_POLIGONAL.caraAtraviesa);
    }
    t.caras.set(id, restos[0]!);
    for (const r of restos.slice(1)) t.cara(r, id);
    t.cara(nueva, id);
    return t.resultado();
  }
  return falla(MOTIVOS_POLIGONAL.caraAtraviesa);
}

/** ¿Es simple el polígono (ningún par de lados no vecinos se cruza)? En la proyección de su normal. */
function esSimple(ps: readonly Vec3[], n: Vec3): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const q = ps.map((p) => [p[u]!, p[w]!] as const);
  const orient = (a: readonly number[], b: readonly number[], c: readonly number[]) => (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
  const k = q.length;
  for (let i = 0; i < k; i++)
    for (let j = i + 2; j < k; j++) {
      if (i === 0 && j === k - 1) continue;
      const a = q[i]!;
      const b = q[(i + 1) % k]!;
      const c = q[j]!;
      const d = q[(j + 1) % k]!;
      if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return false;
    }
  return true;
}

// — Fusionar vértices (BL-T11-ARREGLOS, BL-F11-VIVO 1) —

/** Por qué no se fusionan unos vértices. */
export const MOTIVOS_FUSIONAR = {
  pocos: 'elige 2 o más vértices para fusionarlos',
  noExiste: 'uno de los vértices elegidos ya no existe en la pieza',
} as const;

/**
 * Fusiona los vértices elegidos en uno, en su punto medio (mm enteros): cada cara los recorre como uno solo; la que queda con menos de tres puntos se quita y la
 * que deja de ser plana se parte en triángulos. Si la malla no queda cerrada y válida, no se aplica y dice por qué. Pura.
 */
export function fusionarVertices(malla: MallaPieza, pedido: { vertices: readonly IdVertice[] }): ResultadoOperacion {
  const vs = [...new Set(pedido.vertices)];
  if (vs.length < 2) return falla(MOTIVOS_FUSIONAR.pocos);
  const t = new Trabajo(malla);
  if (vs.some((v) => !t.pos.has(v))) return falla(MOTIVOS_FUSIONAR.noExiste);
  const queda = vs[0]!;
  const ps = t.ps(vs);
  t.pos.set(queda, [0, 1, 2].map((k) => Math.round(ps.reduce((s, p) => s + p[k]!, 0) / ps.length)) as Vec3);
  const fuera = new Set(vs.slice(1));
  const tocadas: IdCara[] = [];
  for (const [id, l] of [...t.caras]) {
    if (!l.some((v) => v === queda || fuera.has(v))) continue;
    const m = l.map((v) => (fuera.has(v) ? queda : v)).filter((v, i, a) => v !== a[(i + a.length - 1) % a.length]);
    if (m.length < 3) t.quitarCara(id);
    else (t.caras.set(id, m), tocadas.push(id));
  }
  t.aplanar(tocadas);
  const r = t.resultado();
  if (!r.ok) return r;
  const v = validarMalla(r.malla);
  if (!v.ok) return falla(`la pieza quedaría rota: ${v.motivo}`, { problema: v.problema });
  return r;
}
