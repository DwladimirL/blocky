// Nodo `encaje-conectores` (F16, D-138): los conectores de una pieza ya puesta, en el marco del vehículo, y si dos piezas están una dentro de la otra porque
// un eje pasa por un agujero. Con memoria por pieza: el encaje los lee en cada movimiento del dedo. Puro.
import { Vector3 } from 'three';
import { carasDePieza, lugarDeBoton, pasantesDePieza, type CaraPlana } from '../../catalogo/conectores';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { TOLERANCIA_RADIO_M, type ClaseConector } from '../../contratos/conectores';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { cuaternionDe } from '../../vehiculo/geometria';

/** Un eje, un pasador o un agujero de una pieza puesta. */
export interface PasantePuesto {
  pieza: Uid;
  id: string;
  clase: ClaseConector;
  punto: string;
  radioM: number;
  largoM: number;
  /** A la mitad de su largo, en el marco del vehículo. */
  posicion: Vector3;
  eje: Vector3;
  /** Un eje de la pieza perpendicular al suyo: con él se alinea lo que entra. */
  guia: Vector3;
}

/** Una cara con cuadrícula de una pieza puesta, en el marco del vehículo. */
export interface CaraPuesta {
  pieza: Uid;
  cara: CaraPlana;
  centro: Vector3;
  normal: Vector3;
  u: Vector3;
  v: Vector3;
}

export interface ConectoresPuestos {
  pasantes: PasantePuesto[];
  caras: CaraPuesta[];
}

interface Recuerdo {
  def: DefinicionPieza;
  clave: string;
  malla: unknown;
  esculpido: unknown;
  puestos: ConectoresPuestos;
}
const RECUERDOS = new WeakMap<PiezaColocada, Recuerdo>();

/** Un vector unitario de la pieza perpendicular a `eje` (marco local). */
export function guiaDe(eje: Vec3): Vector3 {
  const e = new Vector3(...eje);
  const g = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].find((x) => Math.abs(x.dot(e)) < 0.5)!;
  return g.addScaledVector(e, -g.dot(e)).normalize();
}

/** Los conectores de una pieza puesta (de la memoria si no cambió). */
export function conectoresPuestos(d: DefinicionPieza, p: PiezaColocada): ConectoresPuestos {
  const clave = JSON.stringify([p.uid, p.posicion, p.rotacion, p.parametros ?? null, p.espejada ?? false, p.medidas ?? null]);
  const previo = RECUERDOS.get(p);
  if (previo && previo.def === d && previo.clave === clave && previo.malla === p.malla && previo.esculpido === p.esculpido) return previo.puestos;
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  const sx = p.espejada ? -1 : 1;
  const dir = (v: Vec3 | Vector3) => (Array.isArray(v) ? new Vector3(...v) : v.clone()).multiply(new Vector3(sx, 1, 1)).applyQuaternion(q);
  const puestos: ConectoresPuestos = {
    pasantes: pasantesDePieza(d, p).map((c) => ({ pieza: p.uid, id: c.id, clase: c.clase, punto: c.punto, radioM: c.radioM, largoM: c.largoM, posicion: dir(c.posicion).add(o), eje: dir(c.eje).normalize(), guia: dir(guiaDe(c.eje)).normalize() })),
    caras: carasDePieza(d, p).map((cara) => ({ pieza: p.uid, cara, centro: dir(cara.centro).add(o), normal: dir(cara.normal).normalize(), u: dir(cara.u).normalize(), v: dir(cara.v).normalize() })),
  };
  RECUERDOS.set(p, { def: d, clave, malla: p.malla, esculpido: p.esculpido, puestos });
  return puestos;
}

/** El centro de un botón de una cara puesta, en el marco del vehículo. */
export function botonPuesto(c: CaraPuesta, lugar: number): Vector3 {
  const local = new Vector3(...lugarDeBoton(c.cara, lugar)).sub(new Vector3(...c.cara.centro));
  return c.centro.clone().addScaledVector(c.u, local.dot(new Vector3(...c.cara.u))).addScaledVector(c.v, local.dot(new Vector3(...c.cara.v)));
}

/** Cuánto se pueden apartar dos ejes para contar como el mismo, en m. */
const COAXIAL_M = 2e-3;

/** En qué clase entra cada una de las que entran: un eje o un pasador, en un agujero; el émbolo de un pistón, en la camisa de un cilindro (F17, D-151). */
export const DONDE_ENTRA: Partial<Record<ClaseConector, ClaseConector>> = { eje: 'agujero', pasador: 'agujero', embolo: 'camisa' };
/** ¿Recibe a otra pieza dentro? */
export const recibe = (c: { clase: ClaseConector }): boolean => c.clase === 'agujero' || c.clase === 'camisa';

/** ¿Está `entra` (eje, pasador o émbolo) dentro de `agujero` (o de la camisa)? Mismo eje, cabe y comparten un tramo. */
export function pasaPor(entra: PasantePuesto, agujero: PasantePuesto): boolean {
  if (DONDE_ENTRA[entra.clase] !== agujero.clase) return false;
  if (entra.radioM > agujero.radioM + TOLERANCIA_RADIO_M || Math.abs(entra.eje.dot(agujero.eje)) < 0.9999) return false;
  const dif = entra.posicion.clone().sub(agujero.posicion);
  const largo = dif.dot(agujero.eje);
  if (Math.abs(largo) >= (entra.largoM + agujero.largoM) / 2 - 1e-3) return false;
  return dif.addScaledVector(agujero.eje, -largo).length() <= COAXIAL_M;
}

/** Las parejas eje–agujero y émbolo–camisa que forman dos piezas, con cuál es de cada una. */
export function parejasPasantes(a: ConectoresPuestos, b: ConectoresPuestos): { a: PasantePuesto; b: PasantePuesto }[] {
  const r: { a: PasantePuesto; b: PasantePuesto }[] = [];
  for (const x of a.pasantes) for (const y of b.pasantes) if (pasaPor(x, y) || pasaPor(y, x)) r.push({ a: x, b: y });
  return r;
}
