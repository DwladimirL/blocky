// Nodo `editor-construccion` (BL-MEC): la herramienta «Unir». Une dos piezas ya colocadas con una unión móvil (bisagra, corredera o rótula) en el punto que se tocó,
// o cambia el tipo de la unión que ya las junta. Así se cierran los lazos de un mecanismo (la biela al pistón, el pistón a su guía) sin mover ninguna pieza.
// Puro: devuelve el grafo nuevo y quien llama lo aplica con `ModeloVehiculo.aplicarCambio` (un solo paso de deshacer).
import { Vector3 } from 'three';
import type { TipoUnion } from '../contratos/catalogo';
import { admiteUnion, esUnionAcople, type TipoAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, Union } from '../contratos/vehiculo';
import { MAX_RECORRIDO_CORREDERA_M } from '../contratos/vehiculo';
import { puedeSerViva } from '../contratos/transmision';
import { esUnionDeMecanismo } from '../fisica/puras';
import { relacionAcople } from '../vehiculo/acoples';
import { puntosEnVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { clonarGrafo, nuevoUid } from '../vehiculo/modelo';

export type EjeVehiculo = 'x' | 'y' | 'z';
/** El nombre de cada tipo de unión en una frase («Unidas con bisagra»). */
export const NOMBRE_UNION: Record<TipoUnion, string> = { fija: 'fija', bisagra: 'bisagra', corredera: 'corredera', rotula: 'rótula', engranaje: 'engranaje', correa: 'correa', leva: 'leva' };
export const VECTOR_EJE: Record<EjeVehiculo, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** El paso con que se ajusta un recorrido de corredera, en m, y el que se le da a una nueva: de 0 a 0,5 m. */
export const PASO_RECORRIDO_M = 0.05;
export const RECORRIDO_INICIAL_M: [number, number] = [0, 0.5];
/** El ancla se redondea a este paso (en m): dos toques en el mismo sitio dan la misma unión. */
export const PASO_ANCLA_M = 0.05;

export interface OpcionesUnir {
  tipo: TipoUnion;
  /** Donde va el giro o el arranque de la corredera, en el marco del vehículo (m). Si falta, el punto de unión de `a` más cercano a `b`. */
  ancla?: Vec3;
  /** Eje de la bisagra o de la corredera, en el marco del vehículo. Si falta, el eje del vehículo más cercano a la normal del punto de `a`. */
  eje?: EjeVehiculo;
  /** Solo corredera: [mínimo, máximo] en m desde como se armó. Si falta, `RECORRIDO_INICIAL_M`. */
  recorrido?: [number, number];
}

export type ResultadoUnir = { ok: true; grafo: GrafoVehiculo; union: Union; cambiada: boolean; notas: string[] } | { ok: false; motivo: string };

const redondear = (x: number, paso: number) => Math.round(Math.round(x / paso) * paso * 10000) / 10000;

/** El eje del vehículo (X, Y o Z) más alineado con un vector. */
export function ejeMasCercano(v: Vector3 | Vec3): EjeVehiculo {
  const [x, y, z] = Array.isArray(v) ? v : [v.x, v.y, v.z];
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  return ax >= ay && ax >= az ? 'x' : ay >= az ? 'y' : 'z';
}

/** La unión que ya junta estas dos piezas (en cualquier orden), si hay. */
export function unionEntre(grafo: GrafoVehiculo, a: Uid, b: Uid): Union | undefined {
  return grafo.uniones.find((u) => (u.a.pieza === a && u.b.pieza === b) || (u.a.pieza === b && u.b.pieza === a));
}

/** Recorta un recorrido de corredera a [−10, 0] × [0, 10] m, en pasos de 0,05 m, con mínimo < máximo. Dice si hubo que corregir. */
export function acotarRecorrido(r: [number, number]): { recorrido: [number, number]; recortado: boolean } {
  let min = redondear(Math.min(0, Math.max(-MAX_RECORRIDO_CORREDERA_M, Number.isFinite(r[0]) ? r[0] : 0)), PASO_RECORRIDO_M);
  let max = redondear(Math.max(0, Math.min(MAX_RECORRIDO_CORREDERA_M, Number.isFinite(r[1]) ? r[1] : 0)), PASO_RECORRIDO_M);
  if (!(max > min)) max = Math.min(MAX_RECORRIDO_CORREDERA_M, min + PASO_RECORRIDO_M);
  if (!(max > min)) min = max - PASO_RECORRIDO_M;
  return { recorrido: [min, max], recortado: min !== r[0] || max !== r[1] };
}

/**
 * Une `a` con `b` con una unión móvil, o cambia la que ya las junta (BL-MEC). Comprueba que sean dos piezas distintas, que no estén soldadas juntas y que
 * algún punto de cada una admita el tipo (un punto que admite bisagra admite corredera y rótula). Los extremos de la unión son los puntos de cada pieza
 * más cercanos al ancla; el ancla y el eje quedan escritos en la unión. `fija` devuelve la unión a fija (sin ancla ni eje).
 */
export function unir(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid, op: OpcionesUnir): ResultadoUnir {
  if (a === b) return { ok: false, motivo: 'elige dos piezas distintas' };
  const pa = grafo.piezas.find((p) => p.uid === a);
  const pb = grafo.piezas.find((p) => p.uid === b);
  const da = pa && def(pa.tipo);
  const db = pb && def(pb.tipo);
  if (!pa || !pb || !da || !db) return { ok: false, motivo: 'una de las dos piezas no está en el vehículo' };
  if (pa.soldadura && pa.soldadura === pb.soldadura) return { ok: false, motivo: 'están soldadas en una sola pieza: sepáralas antes de unirlas con movimiento' };
  if (esUnionAcople(op.tipo)) return acoplar(grafo, def, a, b, op.tipo);
  const ptsA = puntosEnVehiculo(da, pa).filter((p) => admiteUnion(p.tipos, op.tipo));
  const ptsB = puntosEnVehiculo(db, pb).filter((p) => admiteUnion(p.tipos, op.tipo));
  const nombreTipo = op.tipo === 'fija' ? 'unión fija' : NOMBRE_UNION[op.tipo];
  if (ptsA.length === 0) return { ok: false, motivo: `${da.nombre} no admite ${nombreTipo}` };
  if (ptsB.length === 0) return { ok: false, motivo: `${db.nombre} no admite ${nombreTipo}` };
  const notas: string[] = [];
  const centroB = new Vector3(...pb.posicion);
  const cercano = <T extends { posicion: Vector3 }>(lista: T[], a2: Vector3) => lista.reduce((m, p) => (p.posicion.distanceTo(a2) < m.posicion.distanceTo(a2) ? p : m));
  const puntoA = cercano(ptsA, op.ancla ? new Vector3(...op.ancla) : centroB);
  const ancla = op.ancla ? new Vector3(...op.ancla) : puntoA.posicion.clone();
  const puntoB = cercano(ptsB, ancla);
  const g = clonarGrafo(grafo);
  const previa = unionEntre(g, a, b);
  const union: Union = { uid: previa?.uid ?? nuevoUid(g, 'u'), tipo: op.tipo, a: { pieza: a, punto: puntoA.id }, b: { pieza: b, punto: puntoB.id } };
  if (op.tipo !== 'fija') {
    union.ancla = ancla.toArray().map((x) => redondear(x, PASO_ANCLA_M)) as Vec3;
    if (op.tipo !== 'rotula') union.eje = [...VECTOR_EJE[op.eje ?? ejeMasCercano(puntoA.normal)]];
    if (op.tipo === 'corredera') {
      const r = acotarRecorrido(op.recorrido ?? RECORRIDO_INICIAL_M);
      if (r.recortado) notas.push(`El recorrido quedó en ${r.recorrido[0]} a ${r.recorrido[1]} m (de −${MAX_RECORRIDO_CORREDERA_M} a ${MAX_RECORRIDO_CORREDERA_M} m, en pasos de ${PASO_RECORRIDO_M} m).`);
      union.recorrido = r.recorrido;
    }
  }
  // F19 (D-178): lo que se une desde ahora se mueve al manejar. Cambiar una que el jugador puso rígida la deja rígida.
  const elegidaRigida = !!previa && puedeSerViva(previa) && !previa.viva && !!g.vivasDecididas;
  if (puedeSerViva(union) && !elegidaRigida && esUnionDeMecanismo(union, g, def)) union.viva = true;
  if (previa) g.uniones = g.uniones.map((u) => (u.uid === previa.uid ? union : u));
  else g.uniones.push(union);
  return { ok: true, grafo: g, union, cambiada: previa !== undefined, notas };
}

/**
 * BL-MEC parte 2 (D-40): acopla dos engranajes, dos poleas o un piñón con su cremallera. No mueve ni junta las piezas: cada una sigue girando (o deslizando) sobre
 * su propio eje, y la física acopla sus giros con la relación de `relacionAcople`. Si una de las dos todavía no gira sobre nada, lo dice en una nota.
 */
function acoplar(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid, tipo: TipoAcople): ResultadoUnir {
  const r = relacionAcople(grafo, def, a, b, tipo);
  if (!r.ok) return r;
  const g = clonarGrafo(grafo);
  const previa = unionEntre(g, a, b);
  const primerPunto = (uid: Uid) => {
    const p = g.piezas.find((x) => x.uid === uid)!;
    return def(p.tipo)!.puntosUnion[0]!.id;
  };
  const union: Union = { uid: previa?.uid ?? nuevoUid(g, 'u'), tipo, a: { pieza: a, punto: primerPunto(a) }, b: { pieza: b, punto: primerPunto(b) } };
  if (previa) g.uniones = g.uniones.map((u) => (u.uid === previa.uid ? union : u));
  else g.uniones.push(union);
  const notas = [r.texto];
  for (const [uid, desliza] of [[a, r.deslizaA], [b, r.deslizaB]] as const) {
    if (!tieneMovimiento(g, uid, desliza)) notas.push(`${def(g.piezas.find((x) => x.uid === uid)!.tipo)!.nombre} todavía no ${desliza ? 'desliza' : 'gira'}: ${desliza ? 'únela con corredera a su guía' : 'ponla en un agujero o únela con bisagra'}.`);
  }
  return { ok: true, grafo: g, union, cambiada: previa !== undefined, notas };
}

/**
 * ¿Gira (bisagra, rótula o la cara móvil de una bisagra con motor) o desliza (corredera, pistón) la pieza, o el cuerpo al que está pegada con uniones fijas?
 * Un engranaje pegado a otro que gira en un agujero también gira.
 */
export function tieneMovimiento(grafo: GrafoVehiculo, uid: Uid, desliza: boolean): boolean {
  // Las piezas de su mismo cuerpo: unidas con fija, sin pasar por un actuador (su cara móvil ya es otro cuerpo).
  const cuerpo = new Set([uid]);
  const pendientes = [uid];
  while (pendientes.length) {
    const x = pendientes.pop()!;
    for (const u of grafo.uniones) {
      if (u.tipo !== 'fija' || (u.a.pieza !== x && u.b.pieza !== x)) continue;
      const otro = u.a.pieza === x ? u.b.pieza : u.a.pieza;
      if (cuerpo.has(otro) || grafo.piezas.find((p) => p.uid === otro)?.actuador || grafo.piezas.find((p) => p.uid === x)?.actuador) continue;
      cuerpo.add(otro);
      pendientes.push(otro);
    }
  }
  return [...cuerpo].some((y) => mueveDirecto(grafo, y, desliza));
}

function mueveDirecto(grafo: GrafoVehiculo, uid: Uid, desliza: boolean): boolean {
  return grafo.uniones.some((u) => {
    if (u.a.pieza !== uid && u.b.pieza !== uid) return false;
    if (desliza ? u.tipo === 'corredera' : u.tipo === 'bisagra' || u.tipo === 'rotula') return true;
    // La cara móvil de un actuador: la pieza va colgada de él con una unión fija.
    if (u.tipo !== 'fija') return false;
    const [otro, puntoOtro] = u.a.pieza === uid ? [u.b.pieza, u.b.punto] : [u.a.pieza, u.a.punto];
    const p = grafo.piezas.find((x) => x.uid === otro);
    return !!p?.actuador && puntoOtro !== 'base' && (desliza ? p.tipo === 'piston' : p.tipo === 'bisagra-motor');
  });
}

/** Quita la unión entre dos piezas (cualquier tipo). Las piezas quedan donde están; si una queda suelta, el taller la marca como siempre. */
export function desunir(grafo: GrafoVehiculo, a: Uid, b: Uid): { ok: true; grafo: GrafoVehiculo } | { ok: false; motivo: string } {
  const u = unionEntre(grafo, a, b);
  if (!u) return { ok: false, motivo: 'esas dos piezas no tienen una unión entre ellas' };
  const g = clonarGrafo(grafo);
  g.uniones = g.uniones.filter((x) => x.uid !== u.uid);
  return { ok: true, grafo: g };
}
