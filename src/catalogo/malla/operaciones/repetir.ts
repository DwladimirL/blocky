// Nodo `operaciones-malla`: repetir en fila, en rejilla o en círculo (*linear / circular pattern*). Primero se calculan las copias (dónde va cada una) y después
// se usan para lo que se repite: un dibujo de una cara (`repetirRasgo`, que sigue siendo editable), un cuerpo sumado o quitado de una pieza (`repetirEnPieza`) o una
// pieza entera (`poseRepetida`). Todo en mm del marco en que se pide, salvo la pose de una pieza, que va en m y grados. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, ResultadoOperacion, TipoBooleana } from '../../../contratos/malla';
import { MM_POR_M, cajaDeMalla, redondearMm, triangulosDeMalla } from '../../../contratos/malla';
import type { Rasgo } from '../../../contratos/rasgos';
import { MAX_RASGOS_POR_PIEZA } from '../../../contratos/rasgos';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { poligono } from '../../parametricas/csg';
import { matrizGiro } from '../deformar/caja';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { cross, dot, sub, unitario } from '../rasgos/cara';
import { ejeVDe, puntoEnCara } from '../rasgos/formas';
import { idLibre } from '../rasgos/rehacer';
import { booleanaConSolido, idsNuevos, mallaAPoligonos, operarBooleana } from './booleanas';
import { girarAlrededor } from './plano';

/** Dónde va una copia: p ↦ giro · p + mover. El giro por filas (3 × 3); el movimiento en mm. */
export interface Copia {
  giro: number[];
  mover: Vec3;
}

/** Cuántas copias como mucho, con la original. */
export const MAX_COPIAS = 64;

export interface TramoDeFila {
  /** Hacia dónde sigue la fila (de cualquier largo). */
  direccion: Vec3;
  /** De una copia a la siguiente, en mm. */
  pasoMm: number;
  /** Cuántas en total, con la original. */
  cantidad: number;
}
/** Una fila; con `segunda`, una rejilla. */
export interface PedidoFila extends TramoDeFila {
  segunda?: TramoDeFila;
}
export interface PedidoCirculo {
  /** Un punto del eje, en mm, y su dirección (de cualquier largo). */
  centroMm: Vec3;
  eje: Vec3;
  /** Cuántas en total, con la original. */
  cantidad: number;
  /** 360 (por defecto): repartidas en la vuelta entera. Menos: la última queda justo en ese ángulo. Negativo: al revés. */
  grados?: number;
  /** Las copias no giran sobre sí mismas: solo se mueven, siguiendo este punto (el centro de lo que se repite), en mm. */
  sinGirarDesdeMm?: Vec3;
}

/** Cómo se reparten las copias. */
export type Patron = ({ clase: 'fila' } & PedidoFila) | ({ clase: 'circulo' } & PedidoCirculo);

/** Repetir dentro de una pieza. Datos planos: se puede guardar y volver a aplicar. */
export interface PedidoRepetir {
  patron: Patron;
  /** Sumar o quitar. */
  tipo: Exclude<TipoBooleana, 'intersecar'>;
  /** Lo que se repite, en el marco de la pieza y en el lugar de la original. La original también se suma o se quita. Sin él, se repite la pieza misma (solo `unir`). */
  cuerpo?: MallaPieza;
}

export type ResultadoCopias = { ok: true; /** La primera es la original (no se mueve). */ copias: Copia[] } | { ok: false; motivo: string };

export const MOTIVOS_REPETIR = {
  numeros: 'repetir necesita números de mm y grados',
  cantidad: 'se repite de 2 veces en adelante, en números enteros',
  muchas: `salen más de ${MAX_COPIAS} copias`,
  direccion: 'falta hacia dónde repetir',
  paso: 'la distancia entre copias tiene que ser mayor que 0',
  mismaDireccion: 'las dos direcciones de la rejilla son la misma',
  eje: 'el eje necesita una dirección',
  siMisma: 'una pieza se repite sumándose, no quitándose',
  grados: 'el círculo va de 1° a 360°, hacia un lado o el otro',
  rasgo: 'ese dibujo ya no está en la pieza',
  muchosRasgos: `una pieza lleva hasta ${MAX_RASGOS_POR_PIEZA} dibujos`,
} as const;

const IDENTIDAD = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const finitos = (...x: unknown[]) => x.every((n) => typeof n === 'number' && Number.isFinite(n));
const no = (motivo: string) => ({ ok: false as const, motivo });

const girar = (m: readonly number[], p: Vec3): Vec3 => [
  m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2],
  m[3]! * p[0] + m[4]! * p[1] + m[5]! * p[2],
  m[6]! * p[0] + m[7]! * p[1] + m[8]! * p[2],
];
const sumar = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0] || 0, a[1] + b[1] || 0, a[2] + b[2] || 0];

/** Lleva un punto (mm) a su lugar en una copia. Pura. */
export const enCopia = (c: Copia, p: Vec3): Vec3 => sumar(girar(c.giro, p), c.mover);

/** Las copias de una fila o de una rejilla: primero la fila entera, después la siguiente. Pura. */
export function copiasEnFila(p: PedidoFila): ResultadoCopias {
  const tramos = p.segunda ? [p, p.segunda] : [p];
  const dirs: Vec3[] = [];
  for (const t of tramos) {
    if (!finitos(...t.direccion, t.pasoMm, t.cantidad)) return no(MOTIVOS_REPETIR.numeros);
    if (!Number.isInteger(t.cantidad) || t.cantidad < 2) return no(MOTIVOS_REPETIR.cantidad);
    if (Math.hypot(...t.direccion) < 1e-9) return no(MOTIVOS_REPETIR.direccion);
    if (t.pasoMm <= 0) return no(MOTIVOS_REPETIR.paso);
    dirs.push(unitario(t.direccion));
  }
  if (tramos.length === 2 && Math.hypot(...cross(dirs[0]!, dirs[1]!)) < 1e-3) return no(MOTIVOS_REPETIR.mismaDireccion);
  const filas = p.segunda?.cantidad ?? 1;
  if (p.cantidad * filas > MAX_COPIAS) return no(MOTIVOS_REPETIR.muchas);
  const copias: Copia[] = [];
  for (let j = 0; j < filas; j++)
    for (let i = 0; i < p.cantidad; i++) {
      const mover = [0, 1, 2].map((e) => dirs[0]![e]! * p.pasoMm * i + (j ? dirs[1]![e]! * p.segunda!.pasoMm * j : 0) || 0) as Vec3;
      copias.push({ giro: [...IDENTIDAD], mover });
    }
  return { ok: true, copias };
}

/** Las copias alrededor de un eje. Pura. */
export function copiasEnCirculo(p: PedidoCirculo): ResultadoCopias {
  const grados = p.grados ?? 360;
  if (!finitos(...p.centroMm, ...p.eje, p.cantidad, grados, ...(p.sinGirarDesdeMm ?? []))) return no(MOTIVOS_REPETIR.numeros);
  if (!Number.isInteger(p.cantidad) || p.cantidad < 2) return no(MOTIVOS_REPETIR.cantidad);
  if (p.cantidad > MAX_COPIAS) return no(MOTIVOS_REPETIR.muchas);
  if (Math.hypot(...p.eje) < 1e-9) return no(MOTIVOS_REPETIR.eje);
  if (Math.abs(grados) < 1 || Math.abs(grados) > 360) return no(MOTIVOS_REPETIR.grados);
  const eje = unitario(p.eje);
  const paso = grados / (Math.abs(grados) === 360 ? p.cantidad : p.cantidad - 1);
  const copias = Array.from({ length: p.cantidad }, (_, i): Copia => {
    if (i === 0) return { giro: [...IDENTIDAD], mover: [0, 0, 0] };
    const col = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => girarAlrededor(e, eje, paso * i));
    const giro = [0, 1, 2].flatMap((f) => col.map((c) => c[f]!));
    // El centro no se mueve: c = giro · c + mover. Sin girar, la copia va a donde el giro lleva su centro.
    const d = p.sinGirarDesdeMm;
    if (d) return { giro: [...IDENTIDAD], mover: sub(sumar(girar(giro, sub(d, p.centroMm)), p.centroMm), d) };
    return { giro, mover: sub(p.centroMm, girar(giro, p.centroMm)) };
  });
  return { ok: true, copias };
}

/** Las copias de un patrón. Pura. */
export const copiasDe = (p: Patron): ResultadoCopias => (p.clase === 'fila' ? copiasEnFila(p) : copiasEnCirculo(p));

/** Una malla llevada a su copia, en mm enteros y con los mismos ids. Un giro que no es de 90° redondea cada vértice al mm. Pura. */
export function mallaEnCopia(m: MallaPieza, c: Copia): MallaPieza {
  return { version: m.version, vertices: m.vertices.map((v) => ({ id: v.id, p: redondearMm(enCopia(c, v.p)) })), caras: m.caras.map((x) => ({ id: x.id, v: [...x.v] })), siguienteId: m.siguienteId };
}

/** Repite un cuerpo, o la pieza misma, según un patrón. Pura. */
export function repetir(malla: MallaPieza, pedido: PedidoRepetir): ResultadoOperacion {
  const c = copiasDe(pedido.patron);
  if (!c.ok) return c;
  if (pedido.cuerpo) return repetirEnPieza(malla, pedido.cuerpo, c.copias, pedido.tipo);
  return pedido.tipo === 'unir' ? repetirEnPieza(malla, malla, c.copias.slice(1), 'unir') : no(MOTIVOS_REPETIR.siMisma);
}

/**
 * Suma (`unir`) o quita (`restar`) un cuerpo en cada copia. `cuerpo` está en el marco de la pieza, en el lugar de la original. Si una copia no sirve, no se aplica ninguna y el motivo dice cuál. Quitar
 * cuerpos por una cara inclinada depende de la booleana y a veces no cierra (lo dice): para agujeros y grabados conviene `repetirRasgo`, que no la usa. Pura.
 */
export function repetirEnPieza(base: MallaPieza, cuerpo: MallaPieza, copias: readonly Copia[], tipo: Exclude<TipoBooleana, 'intersecar'>): ResultadoOperacion {
  if (copias.length === 0) return no(MOTIVOS_REPETIR.cantidad);
  if (copias.length > MAX_COPIAS) return no(MOTIVOS_REPETIR.muchas);
  const enSuLugar = copias.map((c) => mallaEnCopia(cuerpo, c));
  const falla = (i: number, r: Extract<ResultadoOperacion, { ok: false }>): ResultadoOperacion => ({ ...r, motivo: `la copia ${i + 1} de ${copias.length} no se puede: ${r.motivo}` });
  const suelta = enSuLugar.findIndex((m) => !seTocanLasCajas(base, m));
  // Al sumar, una copia puede apoyarse en la anterior y no en la pieza: eso lo dice la booleana.
  if (suelta >= 0 && tipo === 'restar') return falla(suelta, { ok: false, motivo: 'no toca la pieza', codigo: 'se-cruza' });

  // Todas de una vez si no se tocan entre ellas: el redondeo al mm llega una sola vez y no se junta de copia en copia.
  if (enSuLugar.every((m, i) => enSuLugar.slice(i + 1).every((o) => !seTocanLasCajas(m, o)))) {
    // Del cuerpo a cada copia en decimales; si el cálculo no cierra, con las copias en mm enteros (y sus reintentos).
    const partes = mallaAPoligonos(cuerpo);
    const juntas = copias.flatMap((c) => {
      const enM: Copia = { giro: c.giro, mover: c.mover.map((x) => x / MM_POR_M) as Vec3 };
      return partes.flatMap((p) => poligono(p.vertices.map((v) => enCopia(enM, v))) ?? []);
    });
    let r = booleanaConSolido(base, tipo, juntas);
    if (!r.ok) r = operarBooleana(base, { tipo, otra: juntarMallas(enSuLugar) });
    if (r.ok) return dentroDelTope(r);
  }
  // De a una: para copias que se enciman, y para decir cuál es la que no sirve.
  let malla = base;
  for (const [i, otra] of enSuLugar.entries()) {
    const r = operarBooleana(malla, { tipo, otra });
    if (!r.ok) return falla(i, r);
    malla = r.malla;
    const t = dentroDelTope(r);
    if (!t.ok) return falla(i, t);
  }
  return { ok: true, malla, nuevas: idsNuevos(base, malla) };
}

function dentroDelTope(r: Extract<ResultadoOperacion, { ok: true }>): ResultadoOperacion {
  const n = triangulosDeMalla(r.malla);
  return n <= TOPE_TRIANGULOS_MALLA ? r : { ok: false, motivo: `la pieza tendría ${n} triángulos, el tope es ${TOPE_TRIANGULOS_MALLA}`, problema: 'tope', codigo: 'no-cabe' };
}

/** Varias mallas sueltas en una sola lista de vértices y caras: solo para dársela a la booleana. */
function juntarMallas(ms: readonly MallaPieza[]): MallaPieza {
  let id = 0;
  const vertices: MallaPieza['vertices'] = [];
  const caras: MallaPieza['caras'] = [];
  for (const m of ms) {
    const nuevo = new Map(m.vertices.map((v) => [v.id, id++]));
    for (const v of m.vertices) vertices.push({ id: nuevo.get(v.id)!, p: v.p });
    for (const c of m.caras) caras.push({ id: id++, v: c.v.map((v) => nuevo.get(v)!) });
  }
  return { version: ms[0]!.version, vertices, caras, siguienteId: id };
}

function seTocanLasCajas(a: MallaPieza, b: MallaPieza): boolean {
  const [p, q] = [cajaDeMalla(a), cajaDeMalla(b)];
  return !!p && !!q && [0, 1, 2].every((e) => p.min[e]! <= q.max[e]! && q.min[e]! <= p.max[e]!);
}

/**
 * La lista de dibujos con `id` repetido en cada copia (la primera, la original, no se vuelve a poner). Cada copia es un dibujo más, con su id: se mueve, se cambia o
 * se borra como cualquiera. Una copia en la misma cara conserva su plano; una que cae en otra (alrededor de una pieza) lleva el suyo. Si alguna no cabe lo dice quien
 * rehace la malla (`aplicarRasgos`). Los dibujos hechos encima de este no se repiten. Pura.
 */
export function repetirRasgo(lista: readonly Rasgo[], id: string, copias: readonly Copia[]): { ok: true; lista: Rasgo[]; nuevos: string[] } | { ok: false; motivo: string } {
  const r = lista.find((x) => x.id === id);
  if (!r) return no(MOTIVOS_REPETIR.rasgo);
  const otras = copias.slice(1);
  if (otras.length === 0) return no(MOTIVOS_REPETIR.cantidad);
  if (lista.length + otras.length > MAX_RASGOS_POR_PIEZA) return no(MOTIVOS_REPETIR.muchosRasgos);
  const out = [...lista];
  const nuevos: string[] = [];
  for (const c of otras) {
    const plano = { origenMm: enCopia(c, r.plano.origenMm), normal: unitario(girar(c.giro, r.plano.normal)), ejeU: unitario(girar(c.giro, r.plano.ejeU)) };
    const nuevo: Rasgo = { ...structuredClone(r), id: idLibre(out), plano };
    const { alturaMm } = puntoEnCara(r.plano, plano.origenMm);
    if (dot(plano.normal, r.plano.normal) > 1 - 1e-9 && Math.abs(alturaMm) < 1e-3) {
      // Sigue en la misma cara: el giro y el lugar de la copia, contados en el plano de la original.
      const w = ejeVDe(plano);
      const centro = [0, 1, 2].map((e) => plano.origenMm[e]! + plano.ejeU[e]! * r.centroMm[0] + w[e]! * r.centroMm[1]) as Vec3;
      const g = r.giroGrados + (Math.atan2(dot(plano.ejeU, ejeVDe(r.plano)), dot(plano.ejeU, r.plano.ejeU)) * 180) / Math.PI;
      nuevo.plano = structuredClone(r.plano);
      nuevo.centroMm = puntoEnCara(r.plano, centro).uv;
      nuevo.giroGrados = enVuelta(g);
    }
    out.push(nuevo);
    nuevos.push(nuevo.id);
  }
  return { ok: true, lista: out, nuevos };
}

/** Un ángulo entre −180° y 180°, sin el polvo de los decimales. */
const enVuelta = (g: number) => Math.round((g - 360 * Math.round(g / 360)) * 1e6) / 1e6 || 0;

/** La posición (m) y el giro (grados XYZ) de una pieza en una copia calculada en el marco del vehículo, en mm. La marca `espejada` no cambia. Pura. */
export function poseRepetida(p: Pick<PiezaColocada, 'posicion' | 'rotacion'>, c: Copia): Pick<PiezaColocada, 'posicion' | 'rotacion'> {
  const posicion = sumar(girar(c.giro, p.posicion), c.mover.map((x) => x / MM_POR_M) as Vec3);
  if (c.giro.every((x, i) => x === IDENTIDAD[i])) return { posicion, rotacion: [...p.rotacion] };
  const r = matrizGiro(p.rotacion);
  const m = [0, 1, 2].flatMap((f) => [0, 1, 2].map((k) => c.giro[3 * f]! * r[k]! + c.giro[3 * f + 1]! * r[3 + k]! + c.giro[3 * f + 2]! * r[6 + k]!));
  // De la matriz a Euler XYZ, el inverso de `matrizGiro`. Con Y a ±90° sobra un ángulo: Z queda en 0.
  const tope = Math.abs(m[2]!) > 1 - 1e-9;
  const ang = [tope ? Math.atan2(m[7]!, m[4]!) : Math.atan2(-m[5]!, m[8]!), Math.asin(Math.max(-1, Math.min(1, m[2]!))), tope ? 0 : Math.atan2(-m[1]!, m[0]!)];
  return { posicion, rotacion: ang.map((x) => enVuelta((x * 180) / Math.PI)) as Vec3 };
}
