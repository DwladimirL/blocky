// Nodo `relaciones` (F22): acomoda una pieza, o todo lo que va unido a ella, para que cumpla sus relaciones de posición. O cumple todas o no mueve nada, y dice cuál lo impide.
// Puro: devuelve poses; no cambia el vehículo ni crea uniones.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { gradosDelGiro } from '../editor/conectores/cuadricula';
import { conectadas } from '../editor/grupo';
import { cuaternionDe, type BuscarDef } from '../vehiculo/geometria';
import { deTraves, filasDe, relacionesPosibles, type Lado, type Pedido } from './ecuaciones';
import { errorDe, rangoYLibres, resolverMinimos, type Fila } from './nucleo/minimos';
import { ponerReferencia, type ReferenciaPuesta } from './referencia';
import { DISTANCIA_MAX_M, type EstadoRelacion, type Libertad, type Pose, type Referencia, type RelacionPosicion, type TipoRelacion } from './tipos';

/** Con un error total por debajo de esto (relativo al tamaño de lo que se mueve) una relación se cumple. */
const TOLERANCIA = 1e-7;

export type CodigoRelacion =
  /** Esas dos cosas no admiten esa relación. */
  | 'no-combinan'
  /** Las dos son de la misma pieza, o de piezas que ya van unidas. */
  | 'misma-pieza'
  /** La medida no vale. */
  | 'medida'
  /** Lo que se tocó ya no está. */
  | 'perdida'
  /** No se puede cumplir junto con las demás. */
  | 'contradice'
  /** No hay nada que acomodar. */
  | 'nada';

export interface FallaRelacion {
  ok: false;
  codigo: CodigoRelacion;
  motivo: string;
  /** La relación que lo impide. En `contradice`, la última que se agregó. */
  relacion?: string;
  /** Solo `contradice`: las que chocan con ella; quitando una de estas, se cumple. Vacío si hacen falta varias. */
  con?: string[];
}

export interface RelacionesResueltas {
  ok: true;
  /** Dónde queda cada pieza que se acomoda. Las que no están aquí no se mueven. */
  poses: Map<Uid, Pose>;
  /** Cuánto le queda por mover a lo que se acomodó. */
  libertad: Libertad;
  /** Relaciones entre dos ejes o bordes que solo caben con las otras si miran al revés: hay que guardarlas con el `sentido` contrario. */
  volteadas: string[];
  /** Relaciones que no agregan nada: las demás ya obligaban a lo mismo. */
  sobran: string[];
  /** Relaciones apagadas solas porque lo que tocaban ya no está. No se borran. */
  perdidas: string[];
}
export type ResultadoRelaciones = RelacionesResueltas | FallaRelacion;

const MOTIVOS = {
  perdida: 'lo que tocaste ya no está en la pieza',
  mismaPieza: 'las dos son de la misma pieza: toca algo de otra',
  unidas: 'esas dos piezas ya van unidas: sepáralas para acomodar una con la otra',
  nada: 'no hay ninguna relación que acomode esta pieza',
} as const;
const COMO_SE_DICE: Record<TipoRelacion, string> = {
  concentrica: 'el mismo eje: hace falta un eje o un agujero',
  coincidente: 'pegadas',
  distancia: 'a una distancia',
  paralela: 'paralelas: un punto no mira a ningún lado',
  angulo: 'en ángulo: un punto no mira a ningún lado',
};

const esFinito = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function problemaDeMedida(r: Pick<RelacionPosicion, 'tipo' | 'a' | 'b' | 'distanciaM' | 'anguloGrados'>): string | null {
  if (r.tipo === 'distancia' && !(esFinito(r.distanciaM) && r.distanciaM >= 0 && r.distanciaM <= DISTANCIA_MAX_M)) return `la distancia va de 0 a ${DISTANCIA_MAX_M} m`;
  if (r.tipo !== 'angulo') return null;
  const tope = (r.a.clase === 'cara') !== (r.b.clase === 'cara') ? 90 : 180;
  return esFinito(r.anguloGrados) && r.anguloGrados >= 0 && r.anguloGrados <= tope ? null : `el ángulo va de 0 a ${tope}°`;
}

/** Lo que se mueve al acomodar una pieza: ella y todo lo que va unido a ella. */
export const loQueSeAcomoda = (grafo: GrafoVehiculo, pieza: Uid): Uid[] => conectadas(grafo, [pieza]);

/**
 * Una relación nueva entre dos cosas tocadas: `a`, de la pieza que se va a acomodar; `b`, de la que se queda. Comprueba que combinen y elige el sentido: dos caras quedan
 * enfrentadas; dos ejes o bordes, como estén más cerca. En `distancia` y `angulo`, sin medida toma la que hay ahora.
 */
export function crearRelacion(
  grafo: GrafoVehiculo,
  def: BuscarDef,
  id: string,
  tipo: TipoRelacion,
  a: Referencia,
  b: Referencia,
  medida: { distanciaM?: number; anguloGrados?: number } = {},
): { ok: true; relacion: RelacionPosicion } | FallaRelacion {
  if (a.pieza === b.pieza) return { ok: false, codigo: 'misma-pieza', motivo: MOTIVOS.mismaPieza };
  if (!relacionesPosibles(a.clase, b.clase).includes(tipo)) return { ok: false, codigo: 'no-combinan', motivo: `esas dos no se pueden poner ${COMO_SE_DICE[tipo]}` };
  const [pa, pb] = [ponerReferencia(grafo, def, a), ponerReferencia(grafo, def, b)];
  if (!pa || !pb) return { ok: false, codigo: 'perdida', motivo: MOTIVOS.perdida };
  const dosCaras = a.clase === 'cara' && b.clase === 'cara';
  const coseno = pa.direccion && pb.direccion ? pa.direccion.dot(pb.direccion) : 0;
  const sentido: 1 | -1 = dosCaras ? -1 : coseno < -1e-9 ? -1 : 1;
  const relacion: RelacionPosicion = { id, tipo, a: structuredClone(a), b: structuredClone(b), sentido };
  if (tipo === 'distancia') relacion.distanciaM = medida.distanciaM ?? Math.round(separacion(pa, pb) * 1e4) / 1e4;
  if (tipo === 'angulo') {
    const c = Math.min(1, Math.max(-1, coseno * sentido));
    const grados = ((a.clase === 'cara') !== (b.clase === 'cara') ? Math.asin(c) : Math.acos(c)) * (180 / Math.PI);
    relacion.anguloGrados = medida.anguloGrados ?? Math.round(grados * 100) / 100;
  }
  const problema = problemaDeMedida(relacion);
  return problema ? { ok: false, codigo: 'medida', motivo: problema } : { ok: true, relacion };
}

/** La distancia que mediría una relación de distancia entre las dos, sin acomodar nada. */
function separacion(a: ReferenciaPuesta, b: ReferenciaPuesta): number {
  const cara = b.clase === 'cara' ? b : a.clase === 'cara' ? a : null;
  const linea = b.direccion ? b : a.direccion ? a : null;
  const q = a.punto.clone().sub(b.punto);
  if (cara) return Math.abs(q.dot(cara.direccion!));
  return linea ? q.addScaledVector(linea.direccion!, -q.dot(linea.direccion!)).length() : q.length();
}

const ladoDe = (x: ReferenciaPuesta, movil: boolean): Lado => ({ clase: x.clase, punto: x.punto, direccion: x.direccion, movil });

/** La relación con sus dos cosas puestas; se mueve `a` o `b`. */
function pedidoDe(r: RelacionPosicion, a: ReferenciaPuesta, b: ReferenciaPuesta, mueveA: boolean): Pedido {
  const eje = a.clase === 'eje' ? a : b;
  // Un eje macizo toca una cara con su costado, no con su línea de en medio.
  const toca = r.tipo === 'coincidente' && (a.clase === 'cara') !== (b.clase === 'cara') && eje.clase === 'eje' && !eje.hueco ? eje.radioM! : 0;
  return { tipo: r.tipo, a: ladoDe(a, mueveA), b: ladoDe(b, !mueveA), sentido: r.sentido, distanciaM: r.tipo === 'distancia' ? r.distanciaM! : toca, anguloGrados: r.anguloGrados ?? 0 };
}

/** Un movimiento de cuerpo rígido: gira alrededor del origen del vehículo y después avanza. */
interface Movimiento {
  q: Quaternion;
  t: Vector3;
}
const llevar = (m: Movimiento, v: Vector3) => v.clone().applyQuaternion(m.q).add(m.t);

export interface OpcionesResolver {
  /** Las piezas que se mueven juntas. Sin esto, la pieza `a` de la última relación y todo lo que va unido a ella. */
  mueve?: readonly Uid[];
}

/**
 * Acomoda lo que se mueve para que cumpla todas las relaciones que lo atan al resto, con el movimiento más corto que encuentra. Las relaciones van en el orden en que se pusieron;
 * si no caben todas, la culpable es la última. Las apagadas, las perdidas y las que no tocan lo que se mueve no cuentan.
 */
export function resolverRelaciones(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], op: OpcionesResolver = {}): ResultadoRelaciones {
  const activas = relaciones.filter((r) => !r.apagada);
  const ultima = activas[activas.length - 1];
  if (!ultima) return { ok: false, codigo: 'nada', motivo: MOTIVOS.nada };
  const mueve = new Set(op.mueve ? grafo.piezas.map((p) => p.uid).filter((u) => op.mueve!.includes(u)) : loQueSeAcomoda(grafo, ultima.a.pieza));
  const perdidas: string[] = [];
  const pedidos: PedidoDe[] = [];
  for (const r of activas) {
    const [va, vb] = [mueve.has(r.a.pieza), mueve.has(r.b.pieza)];
    if (va === vb) {
      if (r === ultima && va) return { ok: false, codigo: 'misma-pieza', motivo: r.a.pieza === r.b.pieza ? MOTIVOS.mismaPieza : MOTIVOS.unidas, relacion: r.id };
      continue;
    }
    const medida = relacionesPosibles(r.a.clase, r.b.clase).includes(r.tipo) ? problemaDeMedida(r) : `esas dos no se pueden poner ${COMO_SE_DICE[r.tipo]}`;
    if (medida) return { ok: false, codigo: 'medida', motivo: medida, relacion: r.id };
    const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
    if (!a || !b) {
      if (r === ultima) return { ok: false, codigo: 'perdida', motivo: MOTIVOS.perdida, relacion: r.id };
      perdidas.push(r.id);
      continue;
    }
    pedidos.push({ id: r.id, p: pedidoDe(r, a, b, va) });
  }
  if (!pedidos.length) return { ok: false, codigo: 'nada', motivo: MOTIVOS.nada };

  const piezas = grafo.piezas.filter((p) => mueve.has(p.uid));
  const centro = piezas.reduce((c, p) => c.add(new Vector3(...p.posicion)), new Vector3()).divideScalar(piezas.length);
  // El tamaño del problema: hasta dónde llegan las referencias de lo que se mueve.
  const escalaM = Math.max(0.01, ...pedidos.map(({ p }) => (p.a.movil ? p.a : p.b).punto.distanceTo(centro)));
  const hallado = buscarVolteando(pedidos, centro, escalaM);
  if (!hallado) {
    const culpable = pedidos[pedidos.length - 1]!;
    const con = pedidos.slice(0, -1).filter((q) => buscarVolteando(pedidos.filter((x) => x !== q), centro, escalaM)).map((x) => x.id);
    const motivo = pedidos.length === 1 ? 'no se puede cumplir esa relación' : 'no se puede cumplir junto con las relaciones que ya tiene';
    return { ok: false, codigo: 'contradice', motivo, relacion: culpable.id, con };
  }

  const { m, volteadas } = hallado;
  const poses = new Map<Uid, Pose>();
  for (const p of piezas) {
    const v = llevar(m, new Vector3(...p.posicion));
    const q = m.q.clone().multiply(cuaternionDe(p.rotacion)).normalize();
    poses.set(p.uid, { posicion: [v.x, v.y, v.z], giro: [q.x, q.y, q.z, q.w] });
  }
  const filas = (cuales: readonly Pedido[]) => filasEn(cuales, m, centro, escalaM);
  const todas = rangoYLibres(filas(pedidos.map((x) => x.p)), 6);
  // De la más nueva a la más vieja: de dos que obligan a lo mismo, sobra la que llegó después.
  const sobran: string[] = [];
  let quedan = pedidos;
  for (const x of [...pedidos].reverse()) {
    const sin = quedan.filter((y) => y !== x);
    if (rangoYLibres(filas(sin.map((y) => y.p)), 6).rango === todas.rango) {
      sobran.unshift(x.id);
      quedan = sin;
    }
  }
  return { ok: true, poses, libertad: libertadDe(todas.libres), volteadas, sobran, perdidas };
}

/** Hasta aquí una relación se da por cumplida al mirarla: medio milímetro, o 0,1° (la posición de una pieza se guarda redondeada). */
const CUMPLE_M = 5e-4;
const CUMPLE_RAD = (0.1 * Math.PI) / 180;

/** Cómo está cada relación con las piezas donde están ahora. No mueve nada. */
export function estadoDeRelaciones(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, relaciones: readonly RelacionPosicion[]): Map<string, EstadoRelacion> {
  return new Map(relaciones.map((r) => [r.id, estadoDe(grafo, def, r)]));
}
function estadoDe(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, r: RelacionPosicion): EstadoRelacion {
  if (r.apagada) return 'apagada';
  const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
  if (!a || !b) return 'perdida';
  if (!relacionesPosibles(a.clase, b.clase).includes(r.tipo) || problemaDeMedida(r)) return 'choca';
  // Con esta escala, un error de `CUMPLE_M` pesa lo mismo que uno de `CUMPLE_RAD`.
  return errorDe(filasDe(pedidoDe(r, a, b, true), a.punto, CUMPLE_M / CUMPLE_RAD)) <= CUMPLE_RAD ? 'cumple' : 'choca';
}

/** Cuántos giros y cuántos avances hay en unas direcciones libres `[avance, giro]`. Un giro con su avance (una rosca) cuenta como un giro. */
export function libertadDe(libres: readonly (readonly number[])[]): Libertad {
  const giros = libres.length ? rangoYLibres([0, 1, 2].map((k): Fila => ({ r: 0, j: libres.map((l) => l[3 + k]!) })), libres.length, 1e-3, 1e-4).rango : 0;
  return { total: libres.length, giros, avances: libres.length - giros };
}

function enMovimiento(p: Pedido, m: Movimiento): Pedido {
  const mover = (l: Lado): Lado => (l.movil ? { ...l, punto: llevar(m, l.punto), direccion: l.direccion ? l.direccion.clone().applyQuaternion(m.q) : null } : l);
  return { ...p, a: mover(p.a), b: mover(p.b) };
}
const filasEn = (pedidos: readonly Pedido[], m: Movimiento, centro: Vector3, escalaM: number): Fila[] => {
  const c = llevar(m, centro);
  return pedidos.flatMap((p) => filasDe(enMovimiento(p, m), c, escalaM));
};

interface PedidoDe {
  id: string;
  p: Pedido;
}
/**
 * `buscar`, y si no caben, otra vez volteando ejes y bordes: su sentido lo eligió la cercanía, no la persona. Primero todos (la pieza entera al revés) y después de a uno. Deja
 * los pedidos como los recibió.
 */
function buscarVolteando(pedidos: readonly PedidoDe[], centro: Vector3, escalaM: number): { m: Movimiento; volteadas: string[] } | null {
  const lineas = pedidos.filter(({ p }) => p.tipo !== 'angulo' && p.a.direccion && p.b.direccion && p.a.clase !== 'cara' && p.b.clase !== 'cara');
  for (const cuales of [[], ...(lineas.length ? [lineas] : []), ...(lineas.length > 1 ? lineas.map((x) => [x]) : [])]) {
    const m = buscar(pedidos.map((x) => (cuales.includes(x) ? { ...x.p, sentido: x.p.sentido === 1 ? -1 : 1 } : x.p)), centro, escalaM);
    if (m) return { m, volteadas: cuales.map((x) => x.id) };
  }
  return null;
}

/** El movimiento que cumple todos los pedidos, o null. Prueba desde donde está, desde la orientación que pide la última y desde sus medias vueltas, y se queda con el más corto. */
function buscar(pedidos: readonly Pedido[], centro: Vector3, escalaM: number): Movimiento | null {
  const sumar = (m: Movimiento, x: readonly number[]): Movimiento => {
    const giro = new Vector3(x[3], x[4], x[5]);
    const angulo = giro.length();
    const dq = angulo > 1e-15 ? new Quaternion().setFromAxisAngle(giro.divideScalar(angulo), angulo) : new Quaternion();
    // Gira alrededor del centro de lo que se mueve, donde esté ahora.
    const c = llevar(m, centro);
    return { q: dq.clone().multiply(m.q).normalize(), t: m.t.clone().sub(c).applyQuaternion(dq).add(c).add(new Vector3(x[0], x[1], x[2]).multiplyScalar(escalaM)) };
  };
  let mejor: { m: Movimiento; costo: number } | null = null;
  for (const inicio of inicios(pedidos)) {
    const r = resolverMinimos(inicio, 6, (m) => filasEn(pedidos, m, centro, escalaM), sumar, { tolerancia: TOLERANCIA, iteraciones: 80, pasoMax: [Infinity, Infinity, Infinity, 0.8, 0.8, 0.8] });
    if (!r.ok) continue;
    // Una vuelta de 1 rad cuesta como avanzar el tamaño de la pieza.
    const costo = 2 * Math.acos(Math.min(1, Math.abs(r.estado.q.w))) + llevar(r.estado, centro).distanceTo(centro) / escalaM;
    if (!mejor || costo < mejor.costo - 1e-6) mejor = { m: r.estado, costo };
  }
  return mejor?.m ?? null;
}

function inicios(pedidos: readonly Pedido[]): Movimiento[] {
  const girar = (q: Quaternion, eje: Vector3, p: Vector3): Movimiento => ({ q, t: p.clone().sub(p.clone().applyQuaternion(q)) });
  const quieto: Movimiento = { q: new Quaternion(), t: new Vector3() };
  const r: Movimiento[] = [quieto];
  const media = (eje: Vector3) => new Quaternion().setFromAxisAngle(eje, Math.PI);
  for (const p of [...pedidos].reverse()) {
    const [mio, suyo] = p.a.movil ? [p.a, p.b] : [p.b, p.a];
    if (!mio.direccion || !suyo.direccion) continue;
    const mismaClase = (mio.clase === 'cara') === (suyo.clase === 'cara');
    // Entre una cara y una línea, la dirección que se busca es la de través a la otra que esté más cerca.
    const destino = mismaClase ? suyo.direccion.clone().multiplyScalar(p.sentido) : mio.direccion.clone().addScaledVector(suyo.direccion, -mio.direccion.dot(suyo.direccion));
    if (destino.lengthSq() < 1e-6) destino.copy(deTraves(suyo.direccion));
    destino.normalize();
    if (p.tipo === 'angulo') {
      // Inclinada lo que pide, hacia el lado en que ya está.
      const rad = (p.anguloGrados * Math.PI) / 180;
      const hacia = mismaClase ? mio.direccion.clone().addScaledVector(destino, -mio.direccion.dot(destino)) : suyo.direccion.clone().multiplyScalar(p.sentido);
      if (hacia.lengthSq() < 1e-6) hacia.copy(deTraves(destino));
      destino.multiplyScalar(Math.cos(rad)).addScaledVector(hacia.normalize(), Math.sin(rad)).normalize();
    }
    const alinear = new Quaternion().setFromUnitVectors(mio.direccion, destino);
    r.push(girar(alinear, destino, mio.punto));
    // Ya alineada, dos medias vueltas: sobre su dirección, y de través (la vuelta entera de la pieza).
    for (const eje of [destino, deTraves(destino)]) r.push(girar(media(eje).multiply(alinear), eje, mio.punto));
  }
  return r;
}

/** Las piezas del vehículo donde las dejó `poses`. `rotacion` en grados, con tres decimales. No rehace uniones: eso es de quien guarda el cambio. */
export function piezasEnPoses(grafo: Pick<GrafoVehiculo, 'piezas'>, poses: ReadonlyMap<Uid, Pose>): GrafoVehiculo['piezas'] {
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
  return grafo.piezas.map((p) => {
    const n = poses.get(p.uid);
    return n ? { ...p, posicion: n.posicion.map(r4) as Vec3, rotacion: gradosDelGiro(new Quaternion(...n.giro)), enGrilla: false } : p;
  });
}
