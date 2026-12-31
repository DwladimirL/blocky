// Entrada pura del editor para el modelado poligonal (F11 · BL-T11-OPS-B, criterio 15, D-101): bisel y redondeo, bucle (elegir y cortar), subdividir,
// cuchilla y cara nueva sobre una pieza. Cada operación pasa por `moldearPieza` (pasa a malla una vez con aviso, valida con el tope de `PA-21`, quita los
// convexos viejos y nunca cambia la pieza de entrada). Aquí, además:
// - la vista previa con las cifras de antes y de después (masa, volumen, triángulos; la hoja las muestra como `Cifra`);
// - el espejo (`D-92`): en una pieza centrada en el plano X = 0, la operación se repite en el reflejo de lo elegido dentro de la misma pieza; en una gemela, la
//   malla se copia tal cual (`mallaParaGemela`), porque su marca `espejada` ya refleja su marco local;
// - la selección limpia después de operar (`seleccionTrasOperacion`): quedan los ids que siguen existiendo o, si no queda ninguno, lo nuevo.
// No toca el grafo: quien llama guarda la pieza por `ModeloVehiculo` como un paso de deshacer. Pura.
import { cifrasDeMallaConDensidad, densidadDeMallaKgM3, TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import type { CifrasMallaPieza } from '../../catalogo/malla';
import type { PedidoCortarBucle, PedidoSubdividirVeces } from '../../catalogo/malla/operaciones/poligonal';
import { biselar, bucleDeAristas, caraNueva, cortarBucle, cuchilla, subdividir } from '../../catalogo/malla/operaciones/poligonal';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { IdArista, IdCara, IdVertice, MallaPieza, PedidoBiselar, PedidoCaraNueva, PedidoCuchilla, ResultadoOperacion } from '../../contratos/malla';
import { idArista, leerIdArista, normalDeCara } from '../../contratos/malla';
import type { IdSubelemento, SeleccionSubelemento } from '../../contratos/seleccion';
import type { PiezaColocada } from '../../contratos/vehiculo';
import type { ResultadoMoldear } from './index';
import { moldearPieza } from './index';

/** Una operación poligonal con su pedido. */
export type OperacionPoligonal =
  | { tipo: 'biselar'; pedido: PedidoBiselar }
  | { tipo: 'cortarBucle'; pedido: PedidoCortarBucle }
  | { tipo: 'subdividir'; pedido: PedidoSubdividirVeces }
  | { tipo: 'cuchilla'; pedido: PedidoCuchilla }
  | { tipo: 'caraNueva'; pedido: PedidoCaraNueva };

export const TIPOS_OPERACION_POLIGONAL = ['biselar', 'cortarBucle', 'subdividir', 'cuchilla', 'caraNueva'] as const satisfies readonly OperacionPoligonal['tipo'][];

export interface OpcionesPoligonal {
  /** La pieza está centrada en el plano X = 0 y el espejo está encendido: la operación se repite en el reflejo de lo elegido (marco de la pieza). */
  espejo?: boolean;
  topeTriangulos?: number;
}

/** El aviso cuando el espejo no encuentra el reflejo de algo elegido (la pieza no es simétrica ahí): se opera solo lo elegido. */
export const AVISO_SIN_REFLEJO = 'El espejo no encontró el reflejo de lo elegido: se aplicó solo de este lado.';

/** Aplica una operación sobre la malla, sin validar (la valida `moldearPieza`). Pura. */
export function operarMalla(malla: MallaPieza, op: OperacionPoligonal, opciones: OpcionesPoligonal = {}): ResultadoOperacion {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const una = (m: MallaPieza, o: OperacionPoligonal): ResultadoOperacion => {
    switch (o.tipo) {
      case 'biselar':
        return biselar(m, o.pedido);
      case 'cortarBucle':
        return cortarBucle(m, o.pedido);
      case 'subdividir':
        return subdividir(m, o.pedido, { topeTriangulos: tope });
      case 'cuchilla':
        return cuchilla(m, o.pedido);
      case 'caraNueva':
        return caraNueva(m, o.pedido);
    }
  };
  if (!opciones.espejo) return una(malla, op);
  const ref = reflejoDePedido(malla, op);
  if (ref === null) return conAviso(una(malla, op), AVISO_SIN_REFLEJO);
  // Bisel y subdividir: lo elegido y su reflejo en un solo pedido.
  if (ref.junto) return una(malla, ref.junto);
  const r1 = una(malla, op);
  if (!r1.ok || !ref.despues) return r1;
  const segunda = ref.despues(r1.malla);
  if (!segunda) return r1;
  const r2 = una(r1.malla, segunda);
  if (!r2.ok) return conAviso(r1, AVISO_SIN_REFLEJO);
  const nuevas = {
    vertices: [...(r1.nuevas?.vertices ?? []), ...(r2.nuevas?.vertices ?? [])].filter((v) => r2.malla.vertices.some((x) => x.id === v)),
    caras: [...(r1.nuevas?.caras ?? []), ...(r2.nuevas?.caras ?? [])].filter((c) => r2.malla.caras.some((x) => x.id === c)),
  };
  return { ...r2, nuevas };
}

function conAviso(r: ResultadoOperacion, aviso: string): ResultadoOperacion {
  return r.ok ? { ...r, avisos: [...(r.avisos ?? []), aviso] } : r;
}

/**
 * Aplica una operación poligonal a una pieza (la pasa a malla si hace falta, opera, valida). Con `ok`, la pieza nueva y lo creado; si no, el motivo y la
 * pieza queda como estaba. Pura.
 */
export function aplicarPoligonal(pieza: PiezaColocada, def: DefinicionPieza | undefined, op: OperacionPoligonal, opciones: OpcionesPoligonal = {}): ResultadoMoldear {
  return moldearPieza(pieza, def, (m) => operarMalla(m, op, opciones), opciones.topeTriangulos !== undefined ? { topeTriangulos: opciones.topeTriangulos } : {});
}

/** La vista previa de una operación poligonal: el resultado y las cifras de antes y de después (la hoja dice «Masa 62,5 → 61,9 kg ▼»). */
export interface VistaPreviaPoligonal {
  resultado: ResultadoMoldear;
  /** Las cifras de la pieza antes (pasada a malla si aún no lo estaba); null si ni siquiera pasa a malla. */
  antes: CifrasMallaPieza | null;
  /** Ausente si el resultado no se aplica. */
  despues?: CifrasMallaPieza;
}

/** Vista previa sin cambiar nada (la hoja apaga Aplicar con el motivo si no se aplica). Pura. */
export function vistaPreviaPoligonal(pieza: PiezaColocada, def: DefinicionPieza | undefined, op: OperacionPoligonal, opciones: OpcionesPoligonal = {}): VistaPreviaPoligonal {
  const tope = opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA;
  const densidad = def ? densidadDeMallaKgM3(def, pieza) : null;
  const base = moldearPieza(pieza, def, undefined, { topeTriangulos: tope });
  const antes = base.ok ? cifrasDeMallaConDensidad(base.pieza.malla!, densidad, tope) : null;
  const resultado = aplicarPoligonal(pieza, def, op, opciones);
  const out: VistaPreviaPoligonal = { resultado, antes };
  if (resultado.ok) out.despues = cifrasDeMallaConDensidad(resultado.pieza.malla!, densidad, tope);
  return out;
}

/** El bucle de aristas de una pieza con malla (Alt + clic, «Toda la vuelta»), con el espejo si está encendido. Vacío si no tiene malla. Pura. */
export function bucleDePieza(pieza: PiezaColocada, arista: IdArista, opciones: Pick<OpcionesPoligonal, 'espejo'> = {}): IdArista[] {
  if (!pieza.malla) return [];
  const bucle = bucleDeAristas(pieza.malla, arista);
  if (!opciones.espejo || bucle.length === 0) return bucle;
  const r = reflejoArista(pieza.malla, arista);
  if (!r || bucle.includes(r)) return bucle;
  const otro = bucleDeAristas(pieza.malla, r);
  return [...bucle, ...otro.filter((a) => !bucle.includes(a))];
}

/** La malla de la gemela (D-92): la misma, con los mismos ids; su marca `espejada` refleja el marco local. Pura. */
export function mallaParaGemela(malla: MallaPieza): MallaPieza {
  return structuredClone(malla);
}

/**
 * La selección de subelementos después de operar (D-101, «selección limpia»): quedan los ids de su clase que siguen en la malla nueva; si no queda ninguno,
 * lo nuevo que creó la operación (las caras del bisel, del corte o de la cara nueva, como caras; los vértices nuevos, si la clase es vértice); si tampoco
 * hay, null (no queda nada elegido). Pura.
 */
export function seleccionTrasOperacion(sel: SeleccionSubelemento, malla: MallaPieza, nuevas?: { vertices?: IdVertice[]; caras?: IdCara[] }): SeleccionSubelemento | null {
  const vs = new Set(malla.vertices.map((v) => v.id));
  const cs = new Set(malla.caras.map((c) => c.id));
  const as = new Set<string>();
  for (const c of malla.caras) for (let i = 0; i < c.v.length; i++) as.add(idArista(c.v[i]!, c.v[(i + 1) % c.v.length]!));
  const vive = (id: IdSubelemento) =>
    sel.clase === 'vertice' ? typeof id === 'number' && vs.has(id) : sel.clase === 'cara' ? typeof id === 'number' && cs.has(id) : typeof id === 'string' && as.has(id);
  const quedan = sel.ids.filter(vive);
  if (quedan.length) return { ...sel, ids: quedan };
  if (sel.clase === 'vertice' && nuevas?.vertices?.length) return { ...sel, ids: [...nuevas.vertices] };
  if (nuevas?.caras?.length) return { ...sel, clase: 'cara', ids: [...nuevas.caras] };
  return null;
}

// — Espejo dentro de la misma pieza —

const clavePos = (p: readonly number[]) => `${p[0]},${p[1]},${p[2]}`;

/** El vértice reflejado en X (marco de la pieza), o null si no hay uno en esa posición. */
function reflejoVertice(m: MallaPieza, v: IdVertice): IdVertice | null {
  const p = m.vertices.find((x) => x.id === v)?.p;
  if (!p) return null;
  const k = clavePos([-p[0] || 0, p[1], p[2]]);
  return m.vertices.find((x) => clavePos(x.p) === k)?.id ?? null;
}

/** La arista del otro lado de X = 0, si la malla la tiene. Pura. */
export function reflejoArista(m: MallaPieza, a: IdArista): IdArista | null {
  const ab = leerIdArista(a);
  if (!ab) return null;
  const x = reflejoVertice(m, ab[0]);
  const y = reflejoVertice(m, ab[1]);
  return x === null || y === null ? null : idArista(x, y);
}

function reflejoCara(m: MallaPieza, c: IdCara): IdCara | null {
  const cara = m.caras.find((x) => x.id === c);
  if (!cara) return null;
  const vs = cara.v.map((v) => reflejoVertice(m, v));
  if (vs.some((v) => v === null)) return null;
  const set = new Set(vs);
  return m.caras.find((x) => x.v.length === set.size && x.v.every((v) => set.has(v)))?.id ?? null;
}

/** La cara de la malla que contiene un punto (en su plano, a 1 mm), o null. */
function caraEnPunto(m: MallaPieza, p: Vec3): IdCara | null {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  for (const c of m.caras) {
    const n = normalDeCara(m, c.id);
    if (!n) continue;
    const ps = c.v.map((i) => pos.get(i)!);
    const d = n[0] * ps[0]![0] + n[1] * ps[0]![1] + n[2] * ps[0]![2];
    if (Math.abs(n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - d) > 1.5) continue;
    if (dentroOEnBorde(p, ps, n)) return c.id;
  }
  return null;
}

function dentroOEnBorde(q: Vec3, ps: readonly (readonly number[])[], n: Vec3): boolean {
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  let r = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i]!;
    const b = ps[j]!;
    // sobre el borde (a 1 mm) cuenta como dentro
    const ex = b[u]! - a[u]!;
    const ez = b[w]! - a[w]!;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[u]! - a[u]!) * ex + (q[w]! - a[w]!) * ez) / l2)) : 0;
    if (Math.hypot(a[u]! + t * ex - q[u]!, a[w]! + t * ez - q[w]!) <= 1) return true;
    if (a[w]! > q[w]! !== b[w]! > q[w]! && q[u]! < ((b[u]! - a[u]!) * (q[w]! - a[w]!)) / (b[w]! - a[w]!) + a[u]!) r = !r;
  }
  return r;
}

/**
 * El reflejo de un pedido: `junto` si lo elegido y su reflejo van en un solo pedido (bisel, subdividir); `despues` si el reflejo se busca en la malla que
 * dejó la primera pasada (bucle, cuchilla, cara nueva); null si algo elegido no tiene reflejo.
 */
function reflejoDePedido(m: MallaPieza, op: OperacionPoligonal): { junto?: OperacionPoligonal; despues?: (m2: MallaPieza) => OperacionPoligonal | null } | null {
  switch (op.tipo) {
    case 'biselar': {
      const r = op.pedido.aristas.map((a) => reflejoArista(m, a));
      if (r.some((a) => a === null)) return null;
      return { junto: { tipo: 'biselar', pedido: { ...op.pedido, aristas: [...new Set([...op.pedido.aristas, ...(r as IdArista[])])] } } };
    }
    case 'subdividir': {
      if (!op.pedido.caras) return { junto: op };
      const r = op.pedido.caras.map((c) => reflejoCara(m, c));
      if (r.some((c) => c === null)) return null;
      return { junto: { tipo: 'subdividir', pedido: { ...op.pedido, caras: [...new Set([...op.pedido.caras, ...(r as IdCara[])])] } } };
    }
    case 'cortarBucle': {
      const ab = leerIdArista(op.pedido.arista);
      const x = ab && reflejoVertice(m, ab[0]);
      const y = ab && reflejoVertice(m, ab[1]);
      if (x === null || y === null || x === undefined || y === undefined) return null;
      const ida = idArista(x, y);
      if (ida === op.pedido.arista) return { junto: op };
      const pct = op.pedido.dondePct ?? 50;
      return {
        despues: (m2) => {
          const existe = m2.caras.some((c) => c.v.some((v, i) => idArista(v, c.v[(i + 1) % c.v.length]!) === ida));
          // Si la primera pasada ya cortó la arista reflejada (anillo simétrico), no hay segunda.
          return existe && !bucleCortado(m, m2, ida) ? { tipo: 'cortarBucle', pedido: { ...op.pedido, arista: ida, dondePct: x < y ? pct : 100 - pct } } : null;
        },
      };
    }
    case 'cuchilla': {
      const refl = op.pedido.puntos.map((q) => ({ cara: reflejoCara(m, q.cara), pMm: [-q.pMm[0] || 0, q.pMm[1], q.pMm[2]] as Vec3 }));
      if (refl.some((q) => q.cara === null)) return null;
      const iguales = refl.every((q, i) => Math.hypot(q.pMm[0] - op.pedido.puntos[i]!.pMm[0], q.pMm[1] - op.pedido.puntos[i]!.pMm[1], q.pMm[2] - op.pedido.puntos[i]!.pMm[2]) < 1);
      if (iguales) return { junto: op };
      return {
        despues: (m2) => {
          const puntos = refl.map((q) => ({ cara: caraEnPunto(m2, q.pMm), pMm: q.pMm }));
          return puntos.some((q) => q.cara === null) ? null : { tipo: 'cuchilla', pedido: { puntos: puntos as { cara: IdCara; pMm: Vec3 }[] } };
        },
      };
    }
    case 'caraNueva': {
      const r = op.pedido.vertices.map((v) => reflejoVertice(m, v));
      if (r.some((v) => v === null)) return null;
      const set = new Set(op.pedido.vertices);
      if (r.every((v) => set.has(v!))) return { junto: op };
      return { despues: () => ({ tipo: 'caraNueva', pedido: { vertices: (r as IdVertice[]).reverse() } }) };
    }
  }
}

/** ¿La arista de antes quedó partida en la malla nueva (un punto nuevo sobre ella)? */
function bucleCortado(antes: MallaPieza, despues: MallaPieza, a: IdArista): boolean {
  const ab = leerIdArista(a)!;
  const caraAntes = antes.caras.filter((c) => c.v.includes(ab[0]) && c.v.includes(ab[1])).map((c) => c.id);
  return caraAntes.some((id) => {
    const c = despues.caras.find((x) => x.id === id);
    if (!c) return true;
    const i = c.v.indexOf(ab[0]);
    const j = c.v.indexOf(ab[1]);
    return i < 0 || j < 0 || !(Math.abs(i - j) === 1 || Math.abs(i - j) === c.v.length - 1);
  });
}
