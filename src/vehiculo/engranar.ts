// Nodo `trenes-engranajes` (F17, D-153, BL-T17-KIT): dos engranajes chicos que se tocan engranan solos. Dice qué pasa entre dos engranajes por cómo están puestos:
// engranan (con su relación y su sentido), les faltan unos mm, o sus dientes no son del mismo tamaño. Los cuatro de siempre se siguen uniendo a mano, con «Unir». Puro.
import { Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import { dientesDeAcople, moduloDeAcopleM, radioAcopleM } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { motivoDeModulos, PARALELOS, relacionAcople, textoRelacion, toleranciaEngraneM, toleranciaPlanoM } from './acoples';
import { cuaternionDe, type BuscarDef } from './geometria';

/** Con un hueco menor que este entre los dientes se dice cuánto falta, en m: lo que agarra el imán con un engranaje chico en la mano (D-153). */
export const FALTA_POCO_M = 0.0125;

/** Qué pasa entre un engranaje ya puesto (`con`) y el que se coloca. `texto`: la línea de la placa. */
export type Engrane =
  /** `relacion`: cuánto gira el que se coloca por cada vuelta del puesto; negativa, al revés. */
  | { caso: 'engranan'; con: Uid; relacion: number; sentido: 'al revés' | 'igual'; texto: string }
  | { caso: 'faltan'; con: Uid; faltaMm: number; texto: string }
  | { caso: 'modulos'; con: Uid; modulosMm: [number, number]; texto: string };

const esEngranaje = (d: DefinicionPieza | undefined): d is DefinicionPieza & Required<Pick<DefinicionPieza, 'acople'>> => d?.acople?.clase === 'engranaje';
const ejeDe = (p: PiezaColocada) => new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(p.rotacion));
const una = (x: number) => (Math.round(x * 10) / 10).toLocaleString('es', { maximumFractionDigits: 1 });

/** «el de 32 gira a la mitad y al revés»: habla del que tiene más dientes, que es el que va más lento. */
function comoGira(dientesA: number, dientesB: number, sentido: 'al revés' | 'igual'): string {
  const lado = sentido === 'al revés' ? 'al revés' : 'hacia el mismo lado';
  if (dientesA === dientesB) return `giran igual de rápido y ${lado}`;
  const [chico, grande] = [Math.min(dientesA, dientesB), Math.max(dientesA, dientesB)];
  return `el de ${grande} gira ${grande === 2 * chico ? 'a la mitad' : `${una(grande / chico)} veces más lento`} y ${lado}`;
}

/**
 * Qué pasa entre `puesto` y `nuevo`; null si no son dos engranajes, si ninguno es de dientes ajustables, o si no están de frente en el mismo plano con sus dientes a
 * menos de `FALTA_POCO_M`. Los dos tienen que estar en `grafo`. Pura.
 */
export function engranar(grafo: GrafoVehiculo, def: BuscarDef, puesto: PiezaColocada, nuevo: PiezaColocada): Engrane | null {
  const [da, db] = [def(puesto.tipo), def(nuevo.tipo)];
  if (puesto.uid === nuevo.uid || !esEngranaje(da) || !esEngranaje(db)) return null;
  if (!da.acople.dientesAjustables && !db.acople.dientesAjustables) return null;
  const suma = radioAcopleM(da.acople, puesto)! + radioAcopleM(db.acople, nuevo)!;
  const d = new Vector3(...nuevo.posicion).sub(new Vector3(...puesto.posicion));
  // Lo más barato primero: se pregunta por cada engranaje del vehículo en cada movimiento del dedo.
  if (d.length() > suma + 0.1) return null;
  const eje = ejeDe(puesto);
  if (Math.abs(eje.dot(ejeDe(nuevo))) < PARALELOS) return null;
  const [ma, mb] = [moduloDeAcopleM(da.acople), moduloDeAcopleM(db.acople)];
  const alLado = d.dot(eje);
  if (Math.abs(alLado) > toleranciaPlanoM(Math.max(ma, mb))) return null;
  const hueco = d.addScaledVector(eje, -alLado).length() - suma;
  if (hueco > FALTA_POCO_M - 1e-6 || hueco < -FALTA_POCO_M) return null;
  const con = puesto.uid;
  if (ma !== mb) return { caso: 'modulos', con, modulosMm: [ma * 1000, mb * 1000], texto: `No engranan: ${motivoDeModulos(ma, mb)}` };
  if (hueco > toleranciaEngraneM(ma)) return { caso: 'faltan', con, faltaMm: Math.ceil(hueco * 1000 - 1e-6), texto: `Faltan ${Math.ceil(hueco * 1000 - 1e-6)} mm para que engranen` };
  const r = relacionAcople(grafo, def, con, nuevo.uid, 'engranaje');
  if (!r.ok) return null;
  const sentido = r.relacion < 0 ? 'al revés' : 'igual';
  return { caso: 'engranan', con, relacion: r.relacion, sentido, texto: `Engranan · ${textoRelacion(r.relacion)} · ${comoGira(dientesDeAcople(da.acople, puesto), dientesDeAcople(db.acople, nuevo), sentido)}` };
}

const ORDEN: Record<Engrane['caso'], number> = { engranan: 0, modulos: 1, faltan: 2 };

/** Lo que pasa entre un engranaje que se coloca y todos los puestos: primero con los que engrana. Vacío si la pieza no es un engranaje. Pura. */
export function engranesDe(grafo: GrafoVehiculo, def: BuscarDef, nuevo: PiezaColocada): Engrane[] {
  if (!esEngranaje(def(nuevo.tipo))) return [];
  const con: GrafoVehiculo = { ...grafo, piezas: [...grafo.piezas.filter((p) => p.uid !== nuevo.uid), nuevo] };
  return grafo.piezas.flatMap((p) => engranar(con, def, p, nuevo) ?? []).sort((a, b) => ORDEN[a.caso] - ORDEN[b.caso]);
}

/** Las uniones `engranaje` de esos engranes, sin uid: las mismas que hace «Unir». Pura. */
export function unionesDeEngrane(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, nuevo: PiezaColocada, engranes: readonly Engrane[]): Omit<Union, 'uid'>[] {
  const punto = (p: PiezaColocada) => def(p.tipo)!.puntosUnion[0]!.id;
  return engranes
    .filter((e) => e.caso === 'engranan')
    .map((e) => ({ tipo: 'engranaje', a: { pieza: e.con, punto: punto(grafo.piezas.find((p) => p.uid === e.con)!) }, b: { pieza: nuevo.uid, punto: punto(nuevo) } }));
}
