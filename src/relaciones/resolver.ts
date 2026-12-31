// Nodo `relaciones` (F22): acomoda una pieza, o todo lo que va unido a ella, para que cumpla sus relaciones de posición. O cumple todas o no mueve nada, y dice cuál lo impide.
// Puro: devuelve poses; no cambia el vehículo ni crea uniones.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { gradosDelGiro } from '../editor/conectores/cuadricula';
import { conectadas } from '../editor/grupo';
import { cuaternionDe, type BuscarDef } from '../vehiculo/geometria';
import { deTraves, filasDe, type Lado, type Pedido } from './ecuaciones';
import { autovectores, errorDe, rangoYLibres, resolverMinimos, type Fila } from './nucleo/minimos';
import { ponerReferencia, type ReferenciaPuesta } from './referencia';
import { anguloMaxGrados, DISTANCIA_MAX_M, relacionesPosibles, type EstadoRelacion, type Libertad, type Pose, type Referencia, type RelacionPosicion, type TipoRelacion } from './tipos';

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
  const tope = anguloMaxGrados(r.a.clase, r.b.clase);
  return esFinito(r.anguloGrados) && r.anguloGrados >= 0 && r.anguloGrados <= tope ? null : `el ángulo va de 0 a ${tope}°`;
}

/** Lo que se mueve al acomodar una pieza: ella y todo lo que va unido a ella. */
export const loQueSeAcomoda = (grafo: GrafoVehiculo, pieza: Uid): Uid[] => conectadas(grafo, [pieza]);

/**
 * Una relación nueva entre dos cosas tocadas: `a`, de la pieza que se va a acomodar; `b`, de la que se queda. Comprueba que combinen y elige el sentido: dos caras pegadas quedan
 * enfrentadas; en lo demás, como ya miran (dos caras de través, enfrentadas). En `distancia` y `angulo`, sin medida toma la que hay ahora.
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
  const alReves = dosCaras ? tipo === 'coincidente' || coseno < 1e-3 : coseno < -1e-9;
  const sentido: 1 | -1 = alReves ? -1 : 1;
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
function poseEn(m: Movimiento, p: PiezaColocada): Pose {
  const v = llevar(m, new Vector3(...p.posicion));
  const q = m.q.clone().multiply(cuaternionDe(p.rotacion)).normalize();
  return { posicion: [v.x, v.y, v.z], giro: [q.x, q.y, q.z, q.w] };
}
/** El movimiento después de un cambio `[avance / escalaM, giro]`. Gira alrededor del centro de lo que se mueve, donde esté ahora. */
function avanzado(m: Movimiento, x: readonly number[], centro: Vector3, escalaM: number): Movimiento {
  const giro = new Vector3(x[3], x[4], x[5]);
  const angulo = giro.length();
  const dq = angulo > 1e-15 ? new Quaternion().setFromAxisAngle(giro.divideScalar(angulo), angulo) : new Quaternion();
  const c = llevar(m, centro);
  return { q: dq.clone().multiply(m.q).normalize(), t: m.t.clone().sub(c).applyQuaternion(dq).add(c).add(new Vector3(x[0], x[1], x[2]).multiplyScalar(escalaM)) };
}

export interface OpcionesResolver {
  /** Las piezas que se mueven juntas. Sin esto, la pieza `a` de la última relación y todo lo que va unido a ella. */
  mueve?: readonly Uid[];
  /** Las relaciones «Mismo eje» que además dejan las dos cosas a la misma altura de su largo: o todas, o nada. No las cambia: el largo sigue libre. */
  centra?: readonly string[];
  /** Cuánto se evita una postura que cumple: 0, nada. Entre dos que cumplen gana la que menos se evita, y después la que menos mueve. */
  evita?: Evita;
  /** Las que guardan su `sentido` pase lo que pase: un pistón no entra de cabeza para que quepa otra cosa. */
  firmes?: readonly string[];
}
/** `donde`: a dónde va a parar un punto de una pieza, dado en el marco del vehículo como está ahora. */
export type Evita = (donde: (pieza: Uid, punto: Vector3) => Vector3) => number;
/** Lo que se evita pesa más que cualquier recorrido. */
const PESO_EVITA = 1e3;

/** Lo que pide centrar dos ejes a lo largo: el medio de uno, en el plano de través al otro que pasa por su medio. */
const pedidoDeCentrar = (p: Pedido): Pedido => ({ tipo: 'coincidente', a: { ...p.a, clase: 'punto', direccion: null }, b: { ...p.b, clase: 'cara' }, sentido: 1, distanciaM: 0, anguloGrados: 0 });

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
  const centradas = pedidos.filter((x) => op.centra?.includes(x.id)).map((x) => pedidoDeCentrar(x.p));
  const evita = op.evita && ((m: Movimiento) => op.evita!((u, v) => (mueve.has(u) ? llevar(m, v) : v)));
  const hallado = buscarVolteando(pedidos, centro, escalaM, centradas, evita, op.firmes);
  if (!hallado) {
    if (centradas.length) return { ok: false, codigo: 'contradice', motivo: 'no caben centradas', relacion: ultima.id, con: [] };
    const culpable = pedidos[pedidos.length - 1]!;
    const con = pedidos.slice(0, -1).filter((q) => buscarVolteando(pedidos.filter((x) => x !== q), centro, escalaM, [], undefined, op.firmes)).map((x) => x.id);
    const motivo = pedidos.length === 1 ? 'no se puede cumplir esa relación' : 'no se puede cumplir junto con las relaciones que ya tiene';
    return { ok: false, codigo: 'contradice', motivo, relacion: culpable.id, con };
  }

  const { m, volteadas } = hallado;
  const poses = new Map<Uid, Pose>();
  for (const p of piezas) poses.set(p.uid, poseEn(m, p));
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

/**
 * Lo mismo que `resolverRelaciones` cuando la pieza sola no llega y lo que la espera también se puede mover: el pistón no alcanza una biela inclinada, y la biela gira para recibirlo.
 * `grupos`: lo que se mueve, cada grupo como un cuerpo; el primero es el que se pidió. Todas las relaciones que tocan un grupo cuentan, y la última es la que se pide. null si no hay cómo.
 */
export function resolverJuntas(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], grupos: readonly (readonly Uid[])[], op: Pick<OpcionesResolver, 'centra' | 'evita' | 'firmes'> = {}): { poses: Map<Uid, Pose>; volteadas: string[] } | null {
  const grupoDe = new Map(grupos.flatMap((l, i) => l.map((u) => [u, i] as const)));
  const pedidos: { p: Pedido; a: number; b: number }[] = [];
  let ultimo: { id: string; p: Pedido; a: number; b: number } | null = null;
  for (const r of relaciones) {
    const [ga, gb] = [grupoDe.get(r.a.pieza) ?? -1, grupoDe.get(r.b.pieza) ?? -1];
    if (r.apagada || ga === gb) continue;
    const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
    if (!a || !b) continue;
    const suyo = { id: r.id, p: pedidoDe(r, a, b, true), a: ga, b: gb };
    ultimo = suyo;
    pedidos.push(suyo);
    if (op.centra?.includes(r.id)) pedidos.push({ p: pedidoDeCentrar(suyo.p), a: ga, b: gb });
  }
  const final = ultimo as { id: string; p: Pedido; a: number; b: number } | null;
  if (!final) return null;
  const piezas = grupos.map((l) => grafo.piezas.filter((p) => l.includes(p.uid)));
  const centros = piezas.map((l) => l.reduce((c, p) => c.add(new Vector3(...p.posicion)), new Vector3()).divideScalar(l.length));
  const escalaM = Math.max(0.01, ...pedidos.flatMap(({ p, a, b }) => [a < 0 ? 0 : p.a.punto.distanceTo(centros[a]!), b < 0 ? 0 : p.b.punto.distanceTo(centros[b]!)]));
  const n = 6 * grupos.length;
  const quieto: Movimiento = { q: new Quaternion(), t: new Vector3() };
  const ecuaciones = (alReves: boolean) => (ms: Movimiento[]): Fila[] =>
    pedidos.flatMap((x) => {
      const p = alReves && x.p === final.p ? { ...x.p, sentido: x.p.sentido === 1 ? (-1 as const) : (1 as const) } : x.p;
      const mover = (l: Lado, g: number): Lado => (g < 0 ? l : { ...l, punto: llevar(ms[g]!, l.punto), direccion: l.direccion ? l.direccion.clone().applyQuaternion(ms[g]!.q) : null });
      const [a, b] = [mover(p.a, x.a), mover(p.b, x.b)];
      const filas: Fila[] = [];
      for (const [g, deA] of [[x.a, true], [x.b, false]] as const) {
        if (g < 0) continue;
        filasDe({ ...p, a: { ...a, movil: deA }, b: { ...b, movil: !deA } }, llevar(ms[g]!, centros[g]!), escalaM).forEach((f, i) => {
          const fila = (filas[i] ??= { r: f.r, j: new Array<number>(n).fill(0) });
          f.j.forEach((v, k) => (fila.j[6 * g + k] = v));
        });
      }
      return filas;
    });
  const sumar = (ms: Movimiento[], x: readonly number[]): Movimiento[] => ms.map((m, g) => avanzado(m, x.slice(6 * g, 6 * g + 6), centros[g]!, escalaM));
  // Desde donde están; con la primera ya orientada; y con cada una de las otras girada a un lado y al otro de su eje: en su punto muerto no se sabe hacia dónde.
  const primeros = inicios([{ ...final.p, a: { ...final.p.a, movil: final.a === 0 }, b: { ...final.p.b, movil: final.a !== 0 } }]);
  const salidas = [...primeros.map((m) => [m, ...grupos.slice(1).map(() => quieto)])];
  for (let g = 1; g < grupos.length; g++) {
    const suya = pedidos.find((x) => x !== final && x.p.tipo === 'concentrica' && (x.a === g || x.b === g) && x.a !== 0 && x.b !== 0);
    if (!suya) continue;
    for (const lado of [0.7, -0.7]) {
      const q = new Quaternion().setFromAxisAngle(suya.p.b.direccion!, lado);
      const punto = suya.p.b.punto;
      salidas.push(grupos.map((_, i) => (i === g ? { q, t: punto.clone().sub(punto.clone().applyQuaternion(q)) } : i ? quieto : primeros[1] ?? quieto)));
    }
  }
  // Y con todo lo que ya iba junto llevado entero hasta el otro lado, girado alrededor de lo que se pide: desde ahí solo falta doblar el mecanismo.
  const lejanas: Movimiento[][] = [];
  const { a: ga, b: gb } = final;
  for (const [suyo, otro, deA] of [[ga, gb, true], [gb, ga, false]] as const) {
    if (suyo < 0) continue;
    const van = grupos.map((_, g) => g === suyo);
    for (let sigue = true; sigue; ) {
      sigue = false;
      for (const x of pedidos)
        for (const [de, al] of [[x.a, x.b], [x.b, x.a]] as const) if (x !== final && x.p !== final.p && de >= 0 && al >= 0 && al !== otro && van[de] && !van[al]) sigue = van[al] = true;
    }
    const [mio, fijo] = deA ? [final.p.a, final.p.b] : [final.p.b, final.p.a];
    for (const { q } of inicios([{ ...final.p, a: { ...final.p.a, movil: deA }, b: { ...final.p.b, movil: !deA } }]).slice(1)) {
      for (let k = 0; k < (fijo.direccion ? VUELTAS : 1); k++) {
        const giro = fijo.direccion ? new Quaternion().setFromAxisAngle(fijo.direccion, (2 * Math.PI * k) / VUELTAS).multiply(q) : q;
        const m: Movimiento = { q: giro, t: fijo.punto.clone().sub(mio.punto.clone().applyQuaternion(giro)) };
        lejanas.push(grupos.map((_, g) => (van[g] ? m : quieto)));
      }
    }
  }
  const evitar = (ms: Movimiento[]) => op.evita?.((u, v) => (grupoDe.has(u) ? llevar(ms[grupoDe.get(u)!]!, v) : v)) ?? 0;
  let mejor: { ms: Movimiento[]; costo: number; evita: number; alReves: boolean } | null = null;
  const bien = () => mejor !== null && mejor.evita === 0;
  const probar = (inicio: Movimiento[], alReves: boolean): void => {
    const r = resolverMinimos(inicio, n, ecuaciones(alReves), sumar, { tolerancia: TOLERANCIA, rendirse: true, iteraciones: 25, amortiguacion: 1e-6, pasoMax: Array.from({ length: n }, (_, k) => (k % 6 < 3 ? Infinity : 0.5)) });
    if (!r.ok) return;
    // Lo que ya estaba puesto pesa más que lo que se está poniendo; a igual costo, lo que queda más arriba.
    const evita = evitar(r.estado);
    const costo = r.estado.reduce((s, m, g) => {
      const c = llevar(m, centros[g]!);
      return s + (2 * Math.acos(Math.min(1, Math.abs(m.q.w))) + c.distanceTo(centros[g]!) / escalaM) * (g ? 1 : 0.1) - 1e-2 * (c.y / escalaM);
    }, evita * PESO_EVITA);
    if (!mejor || costo < mejor.costo - 1e-6) mejor = { ms: r.estado, costo, evita, alReves };
  };
  const sentidos = final.p.tipo === 'concentrica' && !op.firmes?.includes(final.id) ? [false, true] : [false];
  for (const alReves of sentidos) {
    for (const inicio of salidas) probar(inicio, alReves);
    if (bien()) break;
  }
  for (const alReves of sentidos) for (const inicio of lejanas) if (!bien()) probar(inicio, alReves);
  mejor = mejor as { ms: Movimiento[]; costo: number; evita: number; alReves: boolean } | null;
  if (!mejor) return null;
  const { ms, alReves } = mejor;
  return { poses: new Map(piezas.flatMap((l, g) => l.map((p) => [p.uid, poseEn(ms[g]!, p)] as const))), volteadas: alReves ? [final.id] : [] };
}

/** Desde cuántos lados se prueba a meter un mecanismo a medio armar. */
const VUELTAS = 6;

/** Cuánto le queda libre a lo que se mueve, donde está ahora: sin acomodarlo. Con piezas guardadas en décimas de milímetro, dos relaciones cumplidas pueden no caber al micrómetro. */
export function libertadDondeEsta(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], mueve: readonly Uid[]): Libertad {
  const pedidos = relaciones.flatMap((r) => {
    const va = mueve.includes(r.a.pieza);
    const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
    return r.apagada || va === mueve.includes(r.b.pieza) || !a || !b ? [] : [pedidoDe(r, a, b, va)];
  });
  const piezas = grafo.piezas.filter((p) => mueve.includes(p.uid));
  const centro = piezas.reduce((c, p) => c.add(new Vector3(...p.posicion)), new Vector3()).divideScalar(Math.max(1, piezas.length));
  const escalaM = Math.max(0.01, ...pedidos.map((p) => (p.a.movil ? p.a : p.b).punto.distanceTo(centro)));
  return libertadDe(rangoYLibres(pedidos.flatMap((p) => filasDe(p, centro, escalaM)), 6, CASI_NADA).libres);
}
/**
 * Cuánto se puede mover el primero de `grupos` si los demás también se mueven: el giro de una biela que lleva consigo a su cigüeñal cuenta. Lo que no está en ningún grupo, quieto.
 */
export function libertadConLosSuyos(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], grupos: readonly (readonly Uid[])[]): Libertad {
  const de = (u: Uid) => grupos.findIndex((l) => l.includes(u));
  const pedidos = relaciones.flatMap((r) => {
    const [ga, gb] = [de(r.a.pieza), de(r.b.pieza)];
    const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
    return r.apagada || ga === gb || !a || !b ? [] : [{ p: pedidoDe(r, a, b, true), ga, gb }];
  });
  const primera = grafo.piezas.find((p) => p.uid === grupos[0]![0])!;
  // Una sola escala y un solo centro: solo se cuentan direcciones.
  const centro = new Vector3(...primera.posicion);
  const escalaM = Math.max(0.01, ...pedidos.flatMap(({ p }) => [p.a.punto.distanceTo(centro), p.b.punto.distanceTo(centro)]));
  const n = 6 * grupos.length;
  const quietos: Movimiento[] = grupos.map(() => ({ q: new Quaternion(), t: new Vector3() }));
  const mover = (l: Lado, m: Movimiento | undefined): Lado => (m ? { ...l, punto: llevar(m, l.punto), direccion: l.direccion ? l.direccion.clone().applyQuaternion(m.q) : null } : l);
  const filasCon = (ms: readonly Movimiento[]) => pedidos.flatMap(({ p, ga, gb }) => {
    const suyas: Fila[] = [];
    const [a, b] = [mover(p.a, ms[ga]), mover(p.b, ms[gb])];
    for (const [g, deA] of [[ga, true], [gb, false]] as const) {
      if (g < 0) continue;
      filasDe({ ...p, a: { ...a, movil: deA }, b: { ...b, movil: !deA } }, centro, escalaM).forEach((f, i) => {
        const fila = (suyas[i] ??= { r: 0, j: new Array<number>(n).fill(0) });
        f.j.forEach((v, k) => (fila.j[6 * g + k] = v));
      });
    }
    return suyas;
  });
  /** Las direcciones en que se mueve todo, y las que se notan en el primero. */
  const mirar = (ms: readonly Movimiento[]) => {
    const { libres } = rangoYLibres(filasCon(ms), n, CASI_NADA);
    const suyas = autovectores(Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (__, k) => libres.reduce((s, l) => s + l[i]! * l[k]!, 0))));
    return { libres, suyas: suyas.vectores.filter((_, i) => suyas.valores[i]! > NOTA_MOVERSE) };
  };
  const aqui = mirar(quietos);
  if (aqui.suyas.length) return libertadDe(aqui.suyas);
  // En su punto muerto (el pistón arriba del todo) por un instante no se mueve aunque los demás giren: se mira un poco más allá.
  for (const l of aqui.libres) {
    const alli = mirar(quietos.map((m, g) => avanzado(m, l.slice(6 * g, 6 * g + 6).map((x) => x * POCO_MAS_ALLA), centro, escalaM)));
    if (alli.suyas.length) return libertadDe(alli.suyas);
  }
  return libertadDe([]);
}
const POCO_MAS_ALLA = 0.1;
/** Una pieza que se mueve menos que esto (al cuadrado, contra todo lo que se mueve con ella) está quieta. */
const NOTA_MOVERSE = 1e-6;

/** Con las piezas en su sitio a medio milímetro o 0,1°, lo que las ecuaciones se apartan entre sí no llega a esto. */
const CASI_NADA = 2e-2;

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
function buscarVolteando(pedidos: readonly PedidoDe[], centro: Vector3, escalaM: number, ademas: readonly Pedido[] = [], evita?: (m: Movimiento) => number, firmes: readonly string[] = []): { m: Movimiento; volteadas: string[] } | null {
  const lineas = pedidos.filter(({ id, p }) => !firmes.includes(id) && p.tipo !== 'angulo' && p.a.direccion && p.b.direccion && p.a.clase !== 'cara' && p.b.clase !== 'cara');
  let peor: { m: Movimiento; volteadas: string[]; evita: number } | null = null;
  for (const cuales of [[], ...(lineas.length ? [lineas] : []), ...(lineas.length > 1 ? lineas.map((x) => [x]) : [])]) {
    const m = buscar([...ademas, ...pedidos.map((x): Pedido => (cuales.includes(x) ? { ...x.p, sentido: x.p.sentido === 1 ? -1 : 1 } : x.p))], centro, escalaM, evita);
    if (!m) continue;
    const este = { m, volteadas: cuales.map((x) => x.id), evita: evita?.(m) ?? 0 };
    if (este.evita === 0) return este;
    if (!peor || este.evita < peor.evita) peor = este;
  }
  return peor;
}

/** El movimiento que cumple todos los pedidos, o null. Prueba desde donde está, desde la orientación que pide la última y desde sus medias vueltas, y se queda con el más corto. */
function buscar(pedidos: readonly Pedido[], centro: Vector3, escalaM: number, evita?: (m: Movimiento) => number): Movimiento | null {
  const sumar = (m: Movimiento, x: readonly number[]) => avanzado(m, x, centro, escalaM);
  let mejor: { m: Movimiento; costo: number } | null = null;
  for (const inicio of inicios(pedidos)) {
    const r = resolverMinimos(inicio, 6, (m) => filasEn(pedidos, m, centro, escalaM), sumar, { tolerancia: TOLERANCIA, rendirse: true, iteraciones: 80, pasoMax: [Infinity, Infinity, Infinity, 0.8, 0.8, 0.8] });
    if (!r.ok) continue;
    // Una vuelta de 1 rad cuesta como avanzar el tamaño de la pieza.
    const costo = 2 * Math.acos(Math.min(1, Math.abs(r.estado.q.w))) + llevar(r.estado, centro).distanceTo(centro) / escalaM + (evita?.(r.estado) ?? 0) * PESO_EVITA;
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
  // Varias relaciones con la misma cara piden lo mismo: un arranque basta.
  const vistos = new Set<string>();
  return r.filter(({ q, t }) => {
    const signo = q.w < 0 ? -1 : 1;
    const clave = [q.x * signo, q.y * signo, q.z * signo, q.w * signo, t.x, t.y, t.z].map((x) => Math.round(x * 1e5)).join();
    return !vistos.has(clave) && vistos.add(clave);
  });
}

/** Las piezas del vehículo donde las dejó `poses`. `rotacion` en grados, con tres decimales. No rehace uniones: eso es de quien guarda el cambio. */
export function piezasEnPoses(grafo: Pick<GrafoVehiculo, 'piezas'>, poses: ReadonlyMap<Uid, Pose>): GrafoVehiculo['piezas'] {
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
  return grafo.piezas.map((p) => {
    const n = poses.get(p.uid);
    return n ? { ...p, posicion: n.posicion.map(r4) as Vec3, rotacion: gradosDelGiro(new Quaternion(...n.giro)), enGrilla: false } : p;
  });
}
