// Nodo `relaciones-posicion` (F22, D-187, D-193, D-194, contrato visual `RelacionesPosicion.md` v1.1): lo que decide «Relacionar» antes de pintar nada: qué se toca bajo el dedo y en qué
// orden, cuál de las dos piezas se mueve, dónde queda y qué lo impide. Las cuentas son de `src/relaciones/`. Puro: recibe un grafo y devuelve el nuevo; no toca el modelo ni la escena.
import { Box3, Quaternion, Ray, Sphere, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import {
  anguloMaxGrados,
  DISTANCIA_MAX_M,
  MAX_RELACIONES,
  relacionesPosibles,
  type ClaseReferencia,
  type EstadoRelacion,
  type Libertad,
  type Pose,
  type Referencia,
  type RelacionPosicion,
  type TipoRelacion,
} from '../contratos/relaciones';
import { CONECTORES_MOTOR, papelDeTipo, type PapelMotor } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { choquesDe } from '../medir/choques';
import { formaDePieza, type FormaPieza } from '../relaciones/forma';
import { ponerReferencia, referenciasDe, tocar, type ReferenciaPuesta } from '../relaciones/referencia';
import { crearRelacion, estadoDeRelaciones, libertadConLosSuyos, libertadDondeEsta, loQueSeAcomoda, piezasEnPoses, resolverJuntas, resolverRelaciones, type Evita } from '../relaciones/resolver';
import { esPuntoMovil, gruposFijos } from '../fisica/puras';
import { cuaternionDe, v3, type BuscarDef } from '../vehiculo/geometria';
import { nucleoUnido, partesUnidas, piezasSinUnir } from '../vehiculo/unido';
import { nombreCortoDe } from './conectores/nombres';
import { conectoresPuestos, DONDE_ENTRA } from './conectores/puestos';
import { conVivasNuevas } from './taller/vivos';
import { gradosDelGiro } from './conectores/cuadricula';
import type { RayoVehiculo } from './encaje-superficie';
import { llevarUniones, unionQueCierra, unirDondeEsta } from './grupo';

/** Solo caras y ejes: un borde o una esquina no se ofrecen con el dedo. */
const CLASES: readonly ClaseReferencia[] = ['cara', 'eje'];

// — Qué se toca —

/** Algo que se puede tocar. */
export interface Tocable extends ReferenciaPuesta {
  /** Tapado por otra cosa: solo se llega con «Lo de atrás» o con Tab. */
  atras: boolean;
}

export interface OpcionesTocables {
  /** A menos de esto del borde de un círculo se toca su eje, en m. */
  imanM?: number;
  /** Lo que ya se tocó: con algo redondo, un hueco vacío de medida parecida gana a lo que se ve detrás. */
  conRedondo?: ReferenciaPuesta | null;
  /** El dedo atraviesa esa pieza y elige antes lo macizo. */
  transparente?: (uid: Uid) => boolean;
  /** Ni se ve ni se toca. */
  oculta?: (uid: Uid) => boolean;
  /** Ese punto se fue con el corte. */
  cortado?: (p: Vector3, uid: Uid) => boolean;
}

/** Dos radios se parecen si se apartan menos que esto, o un 15 %. */
const PARECIDO_M = 2e-3;
const seParecen = (a: ReferenciaPuesta, b: ReferenciaPuesta): boolean =>
  a.radioM !== undefined && b.radioM !== undefined && a.hueco !== b.hueco && Math.abs(a.radioM - b.radioM) <= Math.max(PARECIDO_M, 0.15 * a.radioM);

/** Un hueco y lo que entra en él, los dos conectores de su pieza: un apoyo y su eje, un agujero y su bulón, un cilindro y su pistón. */
export const seCorresponden = (a: ReferenciaPuesta, b: ReferenciaPuesta): boolean => a.ref.conector !== undefined && b.ref.conector !== undefined && a.ref.pieza !== b.ref.pieza && seParecen(a, b);

/** Las parejas de un motor: qué va con qué, cuando dos cosas miden lo mismo y solo una es la suya. */
const K = CONECTORES_MOTOR;
const PAREJAS_DE_MOTOR: readonly (readonly [PapelMotor, string, PapelMotor, string])[] = [
  ['ciguenal', K.ciguenal.munon, 'bloque', K.bloque.apoyo],
  ['biela', K.biela.pie, 'ciguenal', K.ciguenal.munequilla],
  ['piston', K.piston.bulon, 'biela', K.biela.cabeza],
  ['piston', K.piston.costado, 'bloque', K.bloque.cilindro],
];
/** Cuánto se corresponden dos cosas tocadas: 2, son pareja en un motor (la muñequilla y el agujero de abajo de la biela); 1, una cabe en la otra; 0, nada. */
export function cuantoSeCorresponden(grafo: Pick<GrafoVehiculo, 'piezas'>, a: ReferenciaPuesta, b: ReferenciaPuesta): 0 | 1 | 2 {
  if (!seCorresponden(a, b)) return 0;
  const es = (r: ReferenciaPuesta, papel: PapelMotor, id: string) => r.ref.conector === id && papelDeTipo(grafo.piezas.find((p) => p.uid === r.ref.pieza)?.tipo ?? '') === papel;
  return PAREJAS_DE_MOTOR.some(([pa, ca, pb, cb]) => (es(a, pa, ca) && es(b, pb, cb)) || (es(b, pa, ca) && es(a, pb, cb))) ? 2 : 1;
}

/** Los conectores que comparten eje con algo redondo de su pieza, él mismo primero: el cigüeñal suelto se toca por su costado, y lo que entra en el apoyo es su eje. */
function conectoresEnSuEje(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, r: ReferenciaPuesta): ReferenciaPuesta[] {
  if (r.ref.conector !== undefined || r.clase !== 'eje') return [r];
  const enLinea = (e: ReferenciaPuesta) => e.ref.conector !== undefined && Math.abs(e.direccion!.dot(r.direccion!)) > 0.9999 && aSuLinea(e.punto, r) < 1e-4;
  return [r, ...referenciasDe(grafo, def, r.ref.pieza, 'eje').filter(enLinea)];
}

/** Si lo tocado comparte eje con los conectores que encajan, la relación va con ellos: es el mismo eje, y además se sabe dónde centrar. */
function conLoQueEncaja(grafo: GrafoVehiculo, def: BuscarDef, p: PedidoDeRelacion): PedidoDeRelacion {
  const [a, b] = [ponerReferencia(grafo, def, p.a), ponerReferencia(grafo, def, p.b)];
  if (!a || !b || seCorresponden(a, b)) return p;
  for (const x of conectoresEnSuEje(grafo, def, a)) for (const y of conectoresEnSuEje(grafo, def, b)) if (seCorresponden(x, y)) return { ...p, a: x.ref, b: y.ref };
  return p;
}

const ESFERAS = new WeakMap<FormaPieza, Sphere>();
function esferaDe(f: FormaPieza): Sphere {
  let s = ESFERAS.get(f);
  if (!s) {
    const caja = new Box3();
    for (const t of f.tris) caja.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c);
    ESFERAS.set(f, (s = caja.getBoundingSphere(new Sphere())));
  }
  return s;
}

/** Dónde entra un rayo en las caras de una pieza que lo miran, de la más cercana a la más lejana, en m desde su origen. */
function entradas(def: BuscarDef, p: PiezaColocada, rayo: Ray): number[] {
  const d = def(p.tipo);
  if (!d) return [];
  const f = formaDePieza(d, p);
  const inv = cuaternionDe(p.rotacion).invert();
  const local = new Ray(rayo.origin.clone().sub(new Vector3(...p.posicion)).applyQuaternion(inv), rayo.direction.clone().applyQuaternion(inv));
  if (!local.intersectsSphere(esferaDe(f))) return [];
  const r: number[] = [];
  const en = new Vector3();
  for (const t of f.tris) if (local.intersectTriangle(t.a, t.b, t.c, true, en)) r.push(en.distanceTo(local.origin));
  return r.sort((a, b) => a - b).filter((x, i, l) => i === 0 || x - l[i - 1]! > 1e-5);
}

const claveDe = (r: ReferenciaPuesta): string => JSON.stringify([r.ref.pieza, r.ref.clase, r.ref.puntoMm, r.ref.direccion, r.ref.conector]);
export const mismaReferencia = (a: ReferenciaPuesta, b: ReferenciaPuesta): boolean => claveDe(a) === claveDe(b);

/** Cuánto pasa el rayo del eje, y a qué altura de su largo. */
function pasaCerca(rayo: Ray, r: ReferenciaPuesta): { lejosM: number; alturaM: number } {
  const [d, e] = [rayo.direction, r.direccion!];
  const w = rayo.origin.clone().sub(r.punto);
  const de = d.dot(e);
  const den = 1 - de * de;
  // Mirando a lo largo del eje, cualquier altura vale.
  if (den < 1e-9) return { lejosM: w.addScaledVector(e, -w.dot(e)).length(), alturaM: 0 };
  const t = (de * w.dot(e) - w.dot(d)) / den;
  const altura = w.dot(e) + t * de;
  return { lejosM: rayo.at(t, new Vector3()).distanceTo(r.punto.clone().addScaledVector(e, altura)), alturaM: altura };
}

/** Cuánto puede quedar adentro la punta de un perno y tocarse igual, en radios del costado: el bulón mide 1,6 radios de los 2 que cruza. */
const HUNDIDO = 0.25;

type AMedioArmar = Pick<GrafoVehiculo, 'piezas'> & Partial<Pick<GrafoVehiculo, 'relaciones' | 'uniones'>>;

interface Hallado {
  t: ReferenciaPuesta;
  s: number;
  transparente: boolean;
  /** Una superficie que tapa lo de atrás: ni la boca de un agujero, ni un eje que va por dentro. */
  tapa: boolean;
}

/**
 * Todo lo que el dedo puede querer decir en ese punto, de lo más probable a lo menos: lo macizo antes que lo transparente, lo de adelante antes que lo de atrás, y dentro de cada pieza,
 * también los ejes que lleva por dentro (el bulón de un pistón). «Lo de atrás» pasa al siguiente.
 */
export function tocables(grafo: AMedioArmar, def: BuscarDef, rayoVehiculo: RayoVehiculo, op: OpcionesTocables = {}): Tocable[] {
  const lista = bajoElDedo(grafo, def, rayoVehiculo, op);
  return op.conRedondo ? conSuPareja(grafo, def, lista, op.conRedondo, op) : lista;
}
/**
 * Con el agujero de abajo de la biela ya tocado, el cigüeñal se toca donde sea: gana su muñequilla, no el eje que mide lo mismo. Lo demás que podría ir con lo ya tocado sale siempre en «Lo de
 * atrás».
 */
function conSuPareja(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, lista: Tocable[], con: ReferenciaPuesta, op: OpcionesTocables): Tocable[] {
  const primero = lista[0];
  if (primero?.clase !== 'eje' || primero.ref.pieza === con.ref.pieza) return lista;
  const suyos = conectoresEnSuEje(grafo, def, con);
  const van = referenciasDe(grafo, def, primero.ref.pieza, 'eje')
    .map((t) => ({ t, n: Math.max(...suyos.map((x) => cuantoSeCorresponden(grafo, x, t))) }))
    .filter(({ t, n }) => n > 0 && !op.cortado?.(t.punto, t.ref.pieza));
  // Los agujeros iguales de una viga no son pareja de nadie: ahí manda el dedo.
  const pareja = van.find(({ t, n }) => n === 2 && (!t.hueco || vacio(grafo, def, t)));
  if (!pareja) return lista;
  const orden = [{ ...(lista.find((t) => mismaReferencia(t, pareja.t)) ?? pareja.t), atras: false }, ...lista.filter((t) => !mismaReferencia(t, pareja.t))];
  return [...orden, ...van.filter(({ t }) => !orden.some((x) => mismaReferencia(x, t))).map(({ t }) => ({ ...t, atras: true }))];
}
function bajoElDedo(grafo: AMedioArmar, def: BuscarDef, rayoVehiculo: RayoVehiculo, op: OpcionesTocables): Tocable[] {
  const dir = new Vector3(...rayoVehiculo.dir);
  if (dir.lengthSq() < 1e-12) return [];
  const rayo = new Ray(new Vector3(...rayoVehiculo.origen), dir.normalize());
  const hallados: Hallado[] = [];
  for (const p of grafo.piezas) {
    if (op.oculta?.(p.uid)) continue;
    const golpes = entradas(def, p, rayo).filter((s) => !op.cortado?.(rayo.at(s, new Vector3()), p.uid));
    if (!golpes.length) continue;
    const solo = { piezas: [p] };
    const transparente = op.transparente?.(p.uid) ?? false;
    const todos = referenciasDe(solo, def, p.uid, 'eje');
    const ejes = todos.filter((e) => {
      const c = pasaCerca(rayo, e);
      return c.lejosM <= e.radioM! && Math.abs(c.alturaM) <= e.largoM! / 2;
    });
    for (const [i, s] of golpes.entries()) {
      const desde = rayo.at(s - 1e-4, new Vector3());
      const t = tocar(solo, def, { origen: v3(desde) as Vec3, dir: v3(rayo.direction) as Vec3 }, { clases: CLASES, ...(op.imanM ? { imanM: op.imanM } : {}) });
      if (!t) continue;
      const boca = t.clase === 'eje' && t.hueco === true && Math.abs(t.direccion!.dot(rayo.direction)) > 0.3;
      // La punta de un perno que asoma por un costado redondo, o que queda un poco hundida en él: se quiso tocar el perno.
      const golpe = rayo.at(s, new Vector3());
      const enLaPunta = (e: ReferenciaPuesta): boolean => aSuLinea(golpe, e) <= e.radioM! && Math.abs(golpe.clone().sub(e.punto).dot(e.direccion!)) <= e.largoM! / 2 + t.radioM! * HUNDIDO;
      const punta = t.clase === 'eje' && !t.hueco ? todos.find((e) => !e.hueco && Math.abs(e.direccion!.dot(t.direccion!)) < 0.1 && enLaPunta(e)) : undefined;
      if (punta) hallados.push({ t: punta, s: s - 1e-6, transparente, tapa: false });
      hallados.push({ t, s, transparente, tapa: !transparente && !boca });
      if (i === 0) for (const e of ejes) hallados.push({ t: e, s: s + 1e-6, transparente, tapa: false });
    }
  }
  hallados.sort((a, b) => Number(a.transparente) - Number(b.transparente) || a.s - b.s);
  const vistos = new Set<string>();
  const r = hallados.filter(({ t }) => !vistos.has(claveDe(t)) && vistos.add(claveDe(t)));
  // Hasta aquí llega la vista: la primera superficie maciza que no es la boca de un agujero.
  const tapa = r.find((h) => h.tapa);
  const seVe = (h: Hallado) => !tapa || h.s <= tapa.s || h.t.ref.pieza === tapa.t.ref.pieza;
  if (op.conRedondo?.radioM !== undefined) {
    const con = op.conRedondo;
    const va = (t: ReferenciaPuesta): boolean => t.clase === 'eje' && t.ref.pieza !== con.ref.pieza && seParecen(con, t) && (!t.hueco || vacio(grafo, def, t));
    const i = r.findIndex((h) => seVe(h) && va(h.t));
    if (i > 0) r.unshift(...r.splice(i, 1));
    // Lo que le corresponde, aunque lo tape algo macizo: la muñequilla de un cigüeñal que ya está adentro de su bloque.
    const tapado = i < 0 ? loQueCorresponde(grafo, def, rayo, con, op) : undefined;
    if (tapado) return [{ ...tapado, atras: false }, ...r.filter((h) => claveDe(h.t) !== claveDe(tapado)).map((h) => ({ ...h.t, atras: !seVe(h) }))];
    // Mirando de lado, el dedo entra por la boca de un cilindro sin llegar al hueco que hay adentro: se quiso decir ese, y el cilindro queda en «Lo de atrás».
    const boca = i < 0 ? r.find((h) => seVe(h) && h.t.clase === 'eje' && h.t.hueco && h.t.ref.pieza !== con.ref.pieza) : undefined;
    const dentro = boca && grafo.piezas.filter((p) => p.uid !== boca.t.ref.pieza && !op.oculta?.(p.uid)).flatMap((p) => referenciasDe({ piezas: [p] }, def, p.uid, 'eje')).filter((t) => t.hueco && estaDentro(t, boca.t) && va(t));
    if (dentro?.length === 1) r.unshift({ t: dentro[0]!, s: boca!.s, transparente: false, tapa: false });
  }
  if (!op.conRedondo) {
    // Al empezar otra: lo que espera a su pareja adentro de algo macizo (el bulón de un pistón que ya está en su cilindro). La cara que lo tapa queda en «Lo de atrás».
    const espera = tapa && loQueEspera(grafo, def, rayo, tapa.t.ref.pieza, op);
    if (espera && !r.some((h) => seVe(h) && h.t.ref.pieza === espera.ref.pieza)) return [{ ...espera, atras: false }, ...r.filter((h) => claveDe(h.t) !== claveDe(espera)).map((h) => ({ ...h.t, atras: !seVe(h) }))];
  }
  return r.map((h, i) => ({ ...h.t, atras: i > 0 && !seVe(h) }));
}

/** El conector que le corresponde a lo ya tocado por donde pasa el dedo, el que pase más cerca. */
function loQueCorresponde(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, rayo: Ray, con: ReferenciaPuesta, op: OpcionesTocables): ReferenciaPuesta | undefined {
  const suyos = conectoresEnSuEje(grafo, def, con);
  const cerca = grafo.piezas
    .filter((p) => p.uid !== con.ref.pieza && !op.oculta?.(p.uid))
    .flatMap((p) => referenciasDe({ piezas: [p] }, def, p.uid, 'eje'))
    .flatMap((t) => {
      if (!suyos.some((x) => seCorresponden(x, t)) || op.cortado?.(t.punto, t.ref.pieza)) return [];
      const c = pasaCerca(rayo, t);
      const iman = op.imanM ?? 0;
      return c.lejosM <= t.radioM! + iman && Math.abs(c.alturaM) <= t.largoM! / 2 + iman && (!t.hueco || vacio(grafo, def, t)) ? [{ t, lejosM: c.lejosM }] : [];
    });
  const pareja = (t: ReferenciaPuesta) => Math.max(...suyos.map((x) => cuantoSeCorresponden(grafo, x, t)));
  return cerca.sort((a, b) => pareja(b.t) - pareja(a.t) || a.lejosM - b.lejosM)[0]?.t;
}

/** Por donde pasa el dedo, un conector de una pieza que ya se puso adentro de la que tapa, si le falta otra relación: hay uno que le corresponde en una pieza que todavía no va con ella. */
function loQueEspera(grafo: AMedioArmar, def: BuscarDef, rayo: Ray, dentroDe: Uid, op: OpcionesTocables): ReferenciaPuesta | undefined {
  const relaciones = grafo.relaciones?.filter((r) => !r.apagada) ?? [];
  if (!relaciones.length) return undefined;
  const vanJuntas = (x: Uid, y: Uid) => [...relaciones, ...(grafo.uniones ?? [])].some(({ a, b }) => (a.pieza === x && b.pieza === y) || (a.pieza === y && b.pieza === x));
  // Lo que llega por relaciones hasta la pieza que tapa: el pistón a su bloque, y la biela por el pistón. Una suelta que solo pasa por delante no cuenta.
  const cadena = [dentroDe];
  for (const u of cadena) for (const { a, b } of relaciones) for (const [x, y] of [[a.pieza, b.pieza], [b.pieza, a.pieza]] as const) if (x === u && !cadena.includes(y)) cadena.push(y);
  const llegan = (u: Uid) => cadena.includes(u);
  const ejes = grafo.piezas.filter((p) => !op.oculta?.(p.uid)).flatMap((p) => referenciasDe({ piezas: [p] }, def, p.uid, 'eje')).filter((t) => t.ref.conector !== undefined);
  const iman = op.imanM ?? 0;
  return ejes
    .filter((t) => t.ref.pieza !== dentroDe && llegan(t.ref.pieza) && !op.cortado?.(t.punto, t.ref.pieza))
    .map((t) => ({ t, ...pasaCerca(rayo, t) }))
    .filter(({ t, lejosM, alturaM }) => lejosM <= t.radioM! + iman && Math.abs(alturaM) <= t.largoM! / 2 + iman && ejes.some((y) => seCorresponden(t, y) && !vanJuntas(t.ref.pieza, y.ref.pieza)))
    .sort((x, y) => x.lejosM - y.lejosM)[0]?.t;
}

const aSuLinea = (p: Vector3, e: ReferenciaPuesta): number => {
  const w = p.clone().sub(e.punto);
  return w.addScaledVector(e.direccion!, -w.dot(e.direccion!)).length();
};

/** ¿El centro de una referencia cae dentro de un hueco? */
const estaDentro = (t: ReferenciaPuesta, hueco: ReferenciaPuesta): boolean => aSuLinea(t.punto, hueco) < hueco.radioM! && Math.abs(t.punto.clone().sub(hueco.punto).dot(hueco.direccion!)) <= hueco.largoM! / 2;

/** ¿Un agujero sin nada adentro? */
function vacio(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, hueco: ReferenciaPuesta): boolean {
  return !grafo.piezas.some(
    (p) =>
      p.uid !== hueco.ref.pieza &&
      new Vector3(...p.posicion).distanceTo(hueco.punto) < 2 + hueco.largoM! &&
      referenciasDe({ piezas: [p] }, def, p.uid, 'eje').some(
        (e) =>
          !e.hueco &&
          e.radioM! <= hueco.radioM! + PARECIDO_M &&
          Math.abs(e.direccion!.dot(hueco.direccion!)) > 0.999 &&
          aSuLinea(e.punto, hueco) < PARECIDO_M &&
          Math.abs(e.punto.clone().sub(hueco.punto).dot(hueco.direccion!)) < (e.largoM! + hueco.largoM!) / 2 - 1e-3,
      ),
  );
}

/**
 * Lo que recorre Tab: las caras y los ejes a la vista, del más cercano a `ojo` al más lejano; después, lo tapado, que con el dedo sale con «Lo de atrás». `enPantalla` dice si un punto cae
 * dentro de lo que se ve.
 */
export function tocablesALaVista(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, ojo: Vector3, enPantalla: (p: Vector3) => boolean, op: Pick<OpcionesTocables, 'transparente' | 'oculta' | 'cortado'> = {}): Tocable[] {
  const r: (Tocable & { lejosM: number })[] = [];
  const quedan = grafo.piezas.filter((p) => !op.oculta?.(p.uid));
  for (const p of quedan) {
    for (const clase of CLASES) {
      for (const t of referenciasDe({ piezas: [p] }, def, p.uid, clase)) {
        if (!enPantalla(t.punto) || op.cortado?.(t.punto, p.uid)) continue;
        const lejosM = ojo.distanceTo(t.punto);
        const rayo = new Ray(ojo.clone(), t.punto.clone().sub(ojo).normalize());
        const deEspaldas = clase === 'cara' && t.direccion!.dot(rayo.direction) >= 0;
        const atras =
          deEspaldas ||
          quedan.some((q) => {
            if ((q === p && clase === 'eje') || op.transparente?.(q.uid)) return false;
            return entradas(def, q, rayo).some((s) => s < lejosM - 1e-3 && !op.cortado?.(rayo.at(s, new Vector3()), q.uid) && !entraPorUnaBoca(def, q, rayo, s));
          });
        r.push({ ...t, atras, lejosM });
      }
    }
  }
  return r.sort((a, b) => Number(a.atras) - Number(b.atras) || a.lejosM - b.lejosM).map(({ lejosM: _, ...t }) => t);
}
function entraPorUnaBoca(def: BuscarDef, p: PiezaColocada, rayo: Ray, s: number): boolean {
  const t = tocar({ piezas: [p] }, def, { origen: v3(rayo.at(s - 1e-4, new Vector3())) as Vec3, dir: v3(rayo.direction) as Vec3 }, { clases: ['eje'] });
  return t?.hueco === true;
}

// — Cuál se mueve —

/** Ya está armada: va unida al vehículo, o sus relaciones no la dejan moverse. */
export function estaQuieta(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  return vaConElVehiculo(grafo, def, uid) || libertadConLoSuelto(grafo, def, uid).libertad.total === 0;
}
function vaConElVehiculo(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  if (piezasSinUnir(grafo, def).has(uid)) return false;
  // Con todo suelto no hay vehículo: la más pesada también se puede mover.
  const partes = partesUnidas(grafo);
  return grafo.piezas.some((p) => p.uid !== uid && partes.get(p.uid) === partes.get(uid));
}

const SUELTA: Libertad = { total: 6, giros: 3, avances: 3 };
/** Cuánto se puede mover todavía una pieza que no está unida, con las relaciones que cumple ahora y las demás piezas donde están. */
export function libertadDe(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Libertad {
  if (!grafo.relaciones?.length) return SUELTA;
  const mueve = loQueSeAcomoda(grafo, uid);
  const estados = estadoDeRelaciones(grafo, def, grafo.relaciones);
  const suyas = grafo.relaciones.filter((x) => estados.get(x.id) === 'cumple' && mueve.includes(x.a.pieza) !== mueve.includes(x.b.pieza));
  if (!suyas.length) return SUELTA;
  const r = resolverRelaciones(grafo, def, suyas, { mueve });
  // Cumplidas de a una, juntas pueden no cerrar por décimas (otra pieza que se relacionó con esta): sigue tan sujeta como está.
  return r.ok ? r.libertad : libertadDondeEsta(grafo, def, suyas, mueve);
}
/** Lo mismo, pero con lo suelto que está relacionado con ella moviéndose también. `sola`: ninguna de esas relaciones llega a algo que las sostenga. */
function libertadConLoSuelto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): { libertad: Libertad; sola: boolean; con: Uid[]; sostienen: Uid[] } {
  const estados = estadoDeRelaciones(grafo, def, grafo.relaciones ?? []);
  const cumplen = (grafo.relaciones ?? []).filter((x) => estados.get(x.id) === 'cumple');
  const grupos = losQueVanConElla(grafo, def, cumplen, uid);
  const van = new Set(grupos.flat());
  const suyas = cumplen.filter((x) => van.has(x.a.pieza) || van.has(x.b.pieza));
  const mias = grupos[0]!;
  const con = [...new Set(suyas.flatMap(({ a, b }) => (mias.includes(a.pieza) === mias.includes(b.pieza) ? [] : [mias.includes(a.pieza) ? b.pieza : a.pieza])))];
  return { libertad: suyas.length ? libertadConLosSuyos(grafo, def, suyas, grupos) : SUELTA, sola: suyas.every((x) => van.has(x.a.pieza) && van.has(x.b.pieza)), con, sostienen: suyas.flatMap((x) => [x.a.pieza, x.b.pieza]).filter((u) => !van.has(u)) };
}

/** Cuántos cuerpos se acomodan a la vez, con el que se pidió. Lo que queda más lejos en la cadena no se mueve. */
const CUERPOS_MAX = 8;
/**
 * Los cuerpos sueltos que van con una pieza por sus relaciones, el suyo primero y los demás del más cercano al más lejano, sin importar cuál se tocó antes. Lo que va unido al vehículo y su
 * pieza más pesada los sostienen: no cuentan, ni se pasa por ellos.
 */
function losQueVanConElla(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], pieza: Uid): Uid[][] {
  const grupos = [loQueSeAcomoda(grafo, pieza)];
  const nucleo = nucleoUnido(grafo, def);
  const sostiene = new Map<Uid, boolean>();
  const seQueda = (u: Uid): boolean => {
    if (!sostiene.has(u)) sostiene.set(u, u === nucleo || vaConElVehiculo(grafo, def, u));
    return sostiene.get(u)!;
  };
  for (const grupo of grupos)
    for (const x of relaciones)
      for (const [de, a] of [[x.a.pieza, x.b.pieza], [x.b.pieza, x.a.pieza]] as const)
        if (grupos.length < CUERPOS_MAX && grupo.includes(de) && !grupos.some((l) => l.includes(a)) && !seQueda(a)) grupos.push(loQueSeAcomoda(grafo, a));
  return grupos;
}

type QuienSeMueve = { ok: true; a: Referencia; b: Referencia } | { ok: false; codigo: 'quietas' | 'misma-pieza'; motivo: string };
/** Quién se mueve de las dos que se tocaron: la primera, salvo que ya esté armada. Dos ya unidas a un mecanismo que se mueve se pueden acercar moviéndolo entero. */
export function quienSeMueve(grafo: GrafoVehiculo, def: BuscarDef, primera: Referencia, segunda: Referencia): QuienSeMueve {
  const r = cualDeLasDos(grafo, def, primera, segunda);
  if (r.ok || primera.pieza === segunda.pieza) return r;
  const flojo = aflojar(grafo, def, grafo.relaciones ?? [])?.grafo;
  const otra = flojo && cualDeLasDos(flojo, def, primera, segunda, nucleoUnido(grafo, def));
  return otra?.ok ? otra : r;
}
function cualDeLasDos(grafo: GrafoVehiculo, def: BuscarDef, primera: Referencia, segunda: Referencia, nucleo: Uid | null = null): QuienSeMueve {
  if (primera.pieza === segunda.pieza) return { ok: false, codigo: 'misma-pieza', motivo: 'Las dos son de la misma pieza. Toca algo de otra.' };
  const quietas = [primera, segunda].map((r) => (nucleo !== null && loQueSeAcomoda(grafo, r.pieza).includes(nucleo)) || estaQuieta(grafo, def, r.pieza));
  if (quietas[0] && quietas[1]) return { ok: false, codigo: 'quietas', motivo: 'Las dos ya están armadas. Toca primero la pieza que quieres mover.' };
  if (loQueSeAcomoda(grafo, primera.pieza).includes(segunda.pieza)) return { ok: false, codigo: 'misma-pieza', motivo: 'Esas dos ya van unidas. Sepáralas para acomodar una con la otra.' };
  return quietas[0] ? { ok: true, a: segunda, b: primera } : { ok: true, a: primera, b: segunda };
}

// — Dónde queda —

export const PASO_DISTANCIA_M = 0.005;
export const PASO_ANGULO_GRADOS = 15;

/** Los tipos que se ofrecen, con el más probable primero. Entre un eje y una cara no hay distancia: «Tocando» ya la fija. */
export function tiposQueSeOfrecen(a: ClaseReferencia, b: ClaseReferencia): TipoRelacion[] {
  const tipos = relacionesPosibles(a, b);
  return (a === 'cara') !== (b === 'cara') ? tipos.filter((t) => t !== 'distancia') : tipos;
}

export interface PedidoDeRelacion {
  tipo: TipoRelacion;
  /** De la pieza que se mueve. */
  a: Referencia;
  b: Referencia;
  /** «Voltear»: media vuelta a la pieza. */
  volteada?: boolean;
  distanciaM?: number;
  anguloGrados?: number;
  /** Las que se apagan en el mismo paso («Apagar la otra»). */
  apagar?: readonly string[];
  /** La que se cambia en vez de poner una nueva («Tocar otra»). */
  cambia?: string;
}

export interface Acomodada {
  ok: true;
  /** El vehículo con todo puesto, listo para guardar en un solo paso. */
  grafo: GrafoVehiculo;
  relacion: RelacionPosicion;
  poses: ReadonlyMap<Uid, Pose>;
  libertad: Libertad;
  /** Las piezas ajenas en las que se mete. */
  seMeteEn: Uid[];
  /** Se pidió voltear y las otras relaciones no dejan. */
  noVoltea: boolean;
  /** Lo que no queda como debe aunque cumpla lo que se pidió: hay que decirlo. */
  aviso?: string;
}
export interface NoSePuede {
  ok: false;
  motivo: string;
  /** La relación que lo impide, si es una: se ofrece apagarla. */
  con?: string;
}

/** Acomoda lo que se mueve para cumplir la relación nueva y las que ya tenía. No cambia `grafo`. */
export function acomodar(grafo: GrafoVehiculo, def: BuscarDef, pedido: PedidoDeRelacion): Acomodada | NoSePuede {
  const p = pedido.tipo === 'concentrica' ? conLoQueEncaja(grafo, def, pedido) : pedido;
  const previas = (grafo.relaciones ?? []).map((r) => (p.apagar?.includes(r.id) ? { ...r, apagada: true as const } : r));
  const cambia = p.cambia === undefined ? undefined : previas.find((r) => r.id === p.cambia);
  if (!cambia && previas.length >= MAX_RELACIONES) return { ok: false, motivo: `Un vehículo lleva hasta ${MAX_RELACIONES} relaciones` };
  const medida = { ...(p.distanciaM === undefined ? {} : { distanciaM: p.distanciaM }), ...(p.anguloGrados === undefined ? {} : { anguloGrados: p.anguloGrados }) };
  const nueva = crearRelacion(grafo, def, cambia?.id ?? idLibre(previas), p.tipo, p.a, p.b, medida);
  if (!nueva.ok) return { ok: false, motivo: frase(nueva.motivo) };
  const relacion = nueva.relacion;
  // Sin medida pedida, la de ahora en pasos redondos.
  if (relacion.distanciaM !== undefined && p.distanciaM === undefined) relacion.distanciaM = Math.min(DISTANCIA_MAX_M, aPasos(relacion.distanciaM, PASO_DISTANCIA_M));
  if (relacion.anguloGrados !== undefined && p.anguloGrados === undefined) relacion.anguloGrados = Math.min(anguloMaxGrados(p.a.clase, p.b.clase), aPasos(relacion.anguloGrados, PASO_ANGULO_GRADOS));
  const deTraves = (p.a.clase === 'cara') !== (p.b.clase === 'cara');
  let desde = grafo;
  if (p.volteada && deTraves) desde = conMediaVuelta(grafo, def, p.a, p.b);
  const [pa, pb] = [ponerReferencia(grafo, def, p.a), ponerReferencia(grafo, def, p.b)];
  const encajan = p.tipo === 'concentrica' && !!pa && !!pb && entraUnoEnOtro(grafo, def, pa, pb);
  // Un pistón entra con la cabeza hacia la culata, esté como esté al tocarlo.
  const piston = encajan && pistonEnCilindro(grafo, def, pa, pb) !== null;
  if (piston) relacion.sentido = 1;
  const otras = previas.filter((x) => x.id !== relacion.id);
  const llevar = (sentido: 1 | -1) => llevarASuSitio(grafo, def, [...otras, { ...relacion, sentido }], relacion.a.pieza, desde, !encajan || !seCentran(pa, pb) ? 'no' : esperaALaVista(grafo, def, pa, pb) ? 'si-hace-falta' : 'si');
  const alReves = relacion.sentido === 1 ? -1 : 1;
  let r = llevar(relacion.sentido);
  // De través, un sentido queda tan cerca como el otro: el que deja la pieza al derecho.
  if (encajan && !piston && Math.abs(pa.direccion!.dot(pb.direccion!)) < DE_TRAVES) {
    const otra = llevar(alReves);
    if (otra.ok && (!r.ok || alDerecho(otra, relacion.a.pieza) > alDerecho(r, relacion.a.pieza) + 0.1)) r = otra;
  }
  // «Voltear» es lo contrario de lo que se ve sin él.
  if (p.volteada && !deTraves) r = llevar(r.ok ? (r.grafo.relaciones!.find((x) => x.id === relacion.id)!.sentido === 1 ? -1 : 1) : alReves);
  if (!r.ok) return r;
  if (cambia) r.grafo.relaciones = previas.map((x) => r.grafo.relaciones!.find((y) => y.id === x.id)!);
  return { ...r, relacion: r.grafo.relaciones!.find((x) => x.id === relacion.id)!, noVoltea: !!p.volteada && !deTraves && r.volteadas.includes(relacion.id) };
}

/** Enciende una apagada, o vuelve a cumplir una que se rompió al mover la pieza a mano. Si ya se cumple donde está, no mueve nada. */
export function volverACumplir(grafo: GrafoVehiculo, def: BuscarDef, id: string): Acomodada | NoSePuede {
  const suya = grafo.relaciones?.find((r) => r.id === id);
  if (!suya) return { ok: false, motivo: 'Esa relación ya no está' };
  const { apagada: _, ...relacion } = suya;
  const relaciones = grafo.relaciones!.map((r) => (r.id === id ? relacion : r));
  const estado = estadoDeRelaciones(grafo, def, [relacion]).get(id);
  if (estado === 'perdida') return { ok: false, motivo: 'Ya no está la cara que usaba' };
  const nada = { ok: true as const, relacion, poses: new Map<Uid, Pose>(), seMeteEn: [], noVoltea: false };
  if (estado === 'cumple') return { ...nada, grafo: { ...grafo, relaciones }, libertad: libertadDe({ ...grafo, relaciones }, def, relacion.a.pieza) };
  if (loQueSeAcomoda(grafo, relacion.a.pieza).includes(relacion.b.pieza)) return { ok: false, motivo: 'Esas dos ya van unidas. Sepáralas para acomodar una con la otra.' };
  const mueve = [relacion.a.pieza, relacion.b.pieza].find((u) => !vaConElVehiculo(grafo, def, u));
  if (!mueve) return { ok: false, motivo: 'Las dos ya están armadas' };
  const r = llevarASuSitio(grafo, def, [...relaciones.filter((x) => x.id !== id), relacion], mueve, grafo);
  if (!r.ok) return r;
  // En su lugar de la lista.
  r.grafo.relaciones = relaciones.map((x) => r.grafo.relaciones!.find((y) => y.id === x.id)!);
  return { ...r, relacion: r.grafo.relaciones.find((x) => x.id === id)!, noVoltea: false };
}

type Llevada = Omit<Acomodada, 'relacion' | 'noVoltea'> & { volteadas: string[] };

const DE_TRAVES = 0.02;
const alDerecho = (r: Llevada, pieza: Uid): number => new Vector3(0, 1, 0).applyQuaternion(cuaternionDe(r.grafo.piezas.find((p) => p.uid === pieza)!.rotacion)).y;

/** ¿Son un eje y el agujero donde entra, o un pistón y su cilindro? */
function entraUnoEnOtro(grafo: GrafoVehiculo, def: BuscarDef, a: ReferenciaPuesta, b: ReferenciaPuesta): boolean {
  if (!seCorresponden(a, b)) return false;
  const [ca, cb] = [a, b].map((r) => {
    const p = grafo.piezas.find((x) => x.uid === r.ref.pieza)!;
    return conectoresPuestos(def(p.tipo)!, p).pasantes.find((c) => c.id === r.ref.conector)?.clase;
  });
  return !!ca && !!cb && [[ca, cb], [cb, ca]].some(([entra, recibe]) => DONDE_ENTRA[entra!] === recibe);
}
/** Los medios juntos: en un par de largos parecidos, siempre; en uno corto sobre una varilla larga, solo si todavía no pasa por él. */
function seCentran(a: ReferenciaPuesta, b: ReferenciaPuesta): boolean {
  const [corto, largo] = [Math.min(a.largoM!, b.largoM!), Math.max(a.largoM!, b.largoM!)];
  return corto >= 0.4 * largo || Math.abs(a.punto.clone().sub(b.punto).dot(b.direccion!)) >= (corto + largo) / 2 - 1e-3;
}

/** Un pistón y el cilindro donde entra, entre dos cosas que encajan; null si no es esa pareja. */
function pistonEnCilindro(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, a: ReferenciaPuesta, b: ReferenciaPuesta): { piston: ReferenciaPuesta; cilindro: ReferenciaPuesta; culata: Vector3 } | null {
  const clase = (r: ReferenciaPuesta) => {
    const p = grafo.piezas.find((x) => x.uid === r.ref.pieza)!;
    return conectoresPuestos(def(p.tipo)!, p).pasantes.find((c) => c.id === r.ref.conector)?.clase;
  };
  const [ca, cb] = [clase(a), clase(b)];
  const [piston, cilindro] = ca === 'embolo' && cb === DONDE_ENTRA.embolo ? [a, b] : cb === 'embolo' && ca === DONDE_ENTRA.embolo ? [b, a] : [null, null];
  if (!piston || !cilindro) return null;
  const bloque = grafo.piezas.find((x) => x.uid === cilindro.ref.pieza)!;
  const culata = cilindro.direccion!.clone();
  if (cilindro.punto.clone().sub(new Vector3(...bloque.posicion)).dot(culata) < 0) culata.negate();
  return { piston, cilindro, culata };
}
/** Un pistón que está del lado de la culata se queda ahí, donde se ve: su altura la da la biela. Del lado del cigüeñal quedaría mal puesto, y entra en su cilindro. */
function esperaALaVista(grafo: GrafoVehiculo, def: BuscarDef, a: ReferenciaPuesta, b: ReferenciaPuesta): boolean {
  const x = pistonEnCilindro(grafo, def, a, b);
  return !!x && x.piston.punto.clone().sub(x.cilindro.punto).dot(x.culata) > 0;
}
/** Lo que no puede pasar aunque las relaciones se cumplan: un pistón que se sale de su cilindro por el lado del cigüeñal, o que se da vuelta solo. undefined si no hay ninguno. */
function pistonPorDebajo(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[]): { evita: Evita; firmes: string[] } | undefined {
  const pares = relaciones.flatMap((r) => {
    if (r.tipo !== 'concentrica' || r.a.conector === undefined || r.b.conector === undefined) return [];
    const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
    const par = a && b && pistonEnCilindro(grafo, def, a, b);
    return par ? { ...par, id: r.id } : [];
  });
  if (!pares.length) return undefined;
  const evita: Evita = (donde) =>
    pares.filter(({ piston, cilindro, culata }) => {
      const centro = donde(cilindro.ref.pieza, cilindro.punto);
      const hacia = donde(cilindro.ref.pieza, cilindro.punto.clone().add(culata)).clone().sub(centro);
      return donde(piston.ref.pieza, piston.punto).clone().sub(centro).dot(hacia) < -cilindro.largoM! / 2;
    }).length;
  return { evita, firmes: pares.map((x) => x.id) };
}

/** Con los medios de las dos cosas juntos, a esto: así se guardó al relacionarlas. */
const CENTRADA_M = 5e-4;
/** Un eje en su agujero con los medios juntos: al mover una de las dos, siguen juntos. Un pistón no: se desliza en su cilindro. */
function estaCentrada(grafo: GrafoVehiculo, def: BuscarDef, r: RelacionPosicion): boolean {
  if (r.tipo !== 'concentrica') return false;
  const [a, b] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
  return !!a && !!b && a.punto.distanceTo(b.punto) < CENTRADA_M && entraUnoEnOtro(grafo, def, a, b) && !pistonEnCilindro(grafo, def, a, b);
}

/** Si lo que se pide además se centra: `si-hace-falta`, solo cuando de otro modo un pistón quedaría por debajo de su cilindro. */
type Centrar = 'si' | 'si-hace-falta' | 'no';
interface Sitio {
  poses: Map<Uid, Pose>;
  volteadas: string[];
  grupos: Uid[][];
  /** Un pistón se sale por debajo de su cilindro. */
  mal: boolean;
}
/**
 * Dónde queda todo para cumplir `relaciones` (la última es la que se pide ahora), o null si no hay cómo. Prueba de lo que menos mueve a lo que más: la pieza sola; con lo suelto que ya va con
 * ella, entero; doblando ese mecanismo; lo mismo con lo suelto del otro lado; y todo a la vez. Las parejas que estaban centradas siguen centradas mientras se pueda.
 */
function buscarSitio(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], pieza: Uid, desde: GrafoVehiculo, centrar: Centrar): Sitio | null {
  const pedida = relaciones[relaciones.length - 1]!;
  const previas = relaciones.slice(0, -1);
  const suyos = losQueVanConElla(grafo, def, previas, pieza);
  const otra = pedida.a.pieza === pieza || suyos[0]!.includes(pedida.a.pieza) ? pedida.b.pieza : pedida.a.pieza;
  const seQueda = otra === nucleoUnido(grafo, def) || vaConElVehiculo(grafo, def, otra) || suyos.some((l) => l.includes(otra));
  const delOtro = seQueda ? [] : losQueVanConElla(grafo, def, previas, otra).filter((l) => !suyos.some((m) => m.includes(l[0]!)));
  const pistones = pistonPorDebajo(desde, def, relaciones);
  type Manera = (rs: readonly RelacionPosicion[], de: GrafoVehiculo, centra: string[]) => Omit<Sitio, 'mal'> | null;
  const enteros = (grupos: Uid[][]): Manera => (rs, de, centra) => {
    const r = resolverRelaciones(de, def, rs, { mueve: grupos.flat(), centra, ...pistones });
    return r.ok ? { poses: r.poses, volteadas: r.volteadas, grupos } : null;
  };
  const doblando = (grupos: Uid[][]): Manera => (rs, de, centra) => {
    const r = resolverJuntas(de, def, rs, grupos, { centra, ...pistones });
    return r && { ...r, grupos };
  };
  const todos = [...suyos, ...delOtro].slice(0, CUERPOS_MAX);
  const maneras = [enteros([suyos[0]!]), ...(suyos.length > 1 ? [enteros(suyos)] : []), ...(delOtro.length ? [enteros(delOtro)] : [])];
  if (suyos.length > 1) maneras.push(...suyos.slice(1).map((l) => doblando([suyos[0]!, l])));
  if (suyos.length > 2) maneras.push(doblando(suyos));
  if (delOtro.length) maneras.push(doblando(todos));

  const centradas = previas.filter((r) => estaCentrada(grafo, def, r)).map((r) => r.id);
  const todas = [...centradas, pedida.id];
  const pedidas = [...(centrar === 'si' ? [todas] : []), ...(centradas.length ? [centradas] : []), [], ...(centrar === 'si-hace-falta' ? [todas, [pedida.id]] : [])];
  /** Con las posiciones ya redondeadas, como se guardan: o se cumplen todas, o no vale. */
  const prueba = (manera: Manera, rs: readonly RelacionPosicion[], de: GrafoVehiculo, centra: string[]): (Sitio & { de: GrafoVehiculo; rs: RelacionPosicion[] }) | null => {
    const r = manera(rs, de, centra);
    if (!r) return null;
    const puestas = rs.map((x) => (r.volteadas.includes(x.id) ? alContrario(x) : x));
    const queda = { ...de, piezas: piezasEnPoses(de, r.poses) };
    if ([...estadoDeRelaciones(queda, def, puestas).values()].some((e) => e !== 'cumple')) return null;
    return { ...r, mal: !!pistones && pistones.evita(aDonde(de, r.poses)) > 0, de: queda, rs: puestas };
  };
  let peor: Sitio | null = null;
  for (const centra of pedidas) {
    for (const manera of maneras) {
      const r = prueba(manera, relaciones, desde, centra);
      if (r?.mal) peor ??= r;
      if (!r || r.mal) continue;
      // Ya armado, centrar es solo correr cada pieza a lo largo de su eje: si antes no se halló cómo, desde aquí sale.
      const mejor = centra.length < pedidas[0]!.length ? prueba(doblando(todos), r.rs, r.de, pedidas[0]!) : null;
      if (!mejor || mejor.mal) return r;
      const volteadas = relaciones.filter((x, i) => x.sentido !== mejor.rs[i]!.sentido).map((x) => x.id);
      return { poses: new Map([...r.poses, ...mejor.poses]), volteadas, grupos: [...r.grupos, ...todos.filter((l) => !r.grupos.some((m) => m.includes(l[0]!)))], mal: false };
    }
  }
  return peor;
}
const alContrario = (x: RelacionPosicion): RelacionPosicion => ({ ...x, sentido: x.sentido === 1 ? -1 : 1 });
function aDonde(g: GrafoVehiculo, poses: ReadonlyMap<Uid, Pose>): Parameters<Evita>[0] {
  return (uid, punto) => {
    const n = poses.get(uid);
    if (!n) return punto;
    const p = g.piezas.find((x) => x.uid === uid)!;
    return punto.clone().sub(new Vector3(...p.posicion)).applyQuaternion(cuaternionDe(p.rotacion).invert()).applyQuaternion(new Quaternion(...n.giro)).add(new Vector3(...n.posicion));
  };
}

/** La pieza ya unida que no deja: sin sus uniones, todo cabría. Se busca en las que la pedida y lo suyo tocan por una relación. */
function unidaQueEstorba(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[], pieza: Uid, centrar: Centrar): Uid | null {
  const nucleo = nucleoUnido(grafo, def);
  const pedida = relaciones[relaciones.length - 1]!;
  // Solo si lo pedido tiene sentido: dos cosas que encajan.
  const [pa, pb] = [ponerReferencia(grafo, def, pedida.a), ponerReferencia(grafo, def, pedida.b)];
  if (!pa || !pb || !entraUnoEnOtro(grafo, def, pa, pb)) return null;
  const cerca = [pedida.b.pieza, pedida.a.pieza];
  for (const u of cerca) for (const { a, b } of relaciones) for (const [x, y] of [[a.pieza, b.pieza], [b.pieza, a.pieza]] as const) if (x === u && !cerca.includes(y)) cerca.push(y);
  for (const u of cerca) {
    if (u === nucleo || !grafo.uniones.some((x) => x.a.pieza === u || x.b.pieza === u)) continue;
    const g = { ...grafo, uniones: grafo.uniones.filter((x) => x.a.pieza !== u && x.b.pieza !== u) };
    if (loQueSeAcomoda(g, pedida.a.pieza).includes(pedida.b.pieza)) continue;
    const r = buscarSitio(g, def, relaciones, pieza, g, centrar);
    if (r && !r.mal) return u;
  }
  return null;
}

// — El mecanismo ya unido —

/**
 * El vehículo sin las uniones que giran o deslizan y que acompañan a un «Mismo eje» que se cumple: la relación sujeta lo mismo que la unión, así que se puede acomodar todo sin ella y volver a
 * ponerla donde quedó. null si no hay ninguna.
 */
function aflojar(grafo: GrafoVehiculo, def: BuscarDef, relaciones: readonly RelacionPosicion[]): { grafo: GrafoVehiculo; quitadas: Union[] } | null {
  const movil = (u: Union) => u.tipo !== 'fija' && u.conector !== undefined && !u.rota;
  if (!relaciones.length || !grafo.uniones.some(movil)) return null;
  const estados = estadoDeRelaciones(grafo, def, relaciones);
  const pareja = (u: Union | RelacionPosicion) => [u.a.pieza, u.b.pieza].sort().join('|');
  const sujetas = new Set(relaciones.filter((r) => r.tipo === 'concentrica' && estados.get(r.id) === 'cumple').map(pareja));
  const quitadas = grafo.uniones.filter((u) => movil(u) && sujetas.has(pareja(u)));
  return quitadas.length ? { grafo: { ...grafo, uniones: grafo.uniones.filter((u) => !quitadas.includes(u)) }, quitadas } : null;
}
/** Vuelve a poner las uniones aflojadas, en el mismo orden y con su nombre, donde quedaron sus piezas. null si alguna ya no coincide: entonces no vale. */
function apretar(antes: GrafoVehiculo, flojo: GrafoVehiculo, def: BuscarDef, quitadas: readonly Union[], movidas: ReadonlyMap<Uid, Pose>): GrafoVehiculo | null {
  const puestas = new Map(flojo.uniones.map((u) => [u.uid, u]));
  for (const u of quitadas) {
    if (!movidas.has(u.a.pieza) && !movidas.has(u.b.pieza)) {
      puestas.set(u.uid, u);
      continue;
    }
    const nueva = unionQueCierra(flojo, def, u.b.pieza, u.a.pieza)?.find((x) => x.tipo === u.tipo);
    if (!nueva) return null;
    puestas.set(u.uid, { ...nueva, uid: u.uid, ...(u.viva ? { viva: true as const } : {}) });
  }
  return { ...flojo, uniones: antes.uniones.map((u) => puestas.get(u.uid)!) };
}

/**
 * Resuelve con `relaciones` (la última es la que se pide ahora) y arma el vehículo como queda. Si con las uniones puestas no llega, prueba moviendo el mecanismo ya unido: gira el cigüeñal y
 * la biela hasta recibir el pistón, y siguen unidos.
 */
function llevarASuSitio(grafo: GrafoVehiculo, def: BuscarDef, relaciones: RelacionPosicion[], pieza: Uid, desde: GrafoVehiculo, centrar: Centrar = 'no'): Llevada | NoSePuede {
  const r = llevarTalCual(grafo, def, relaciones, pieza, desde, centrar);
  if (r.ok && !r.aviso) return r;
  const flojo = aflojar(grafo, def, relaciones.slice(0, -1));
  if (!flojo) return r;
  const s = llevarTalCual(flojo.grafo, def, relaciones, pieza, { ...desde, uniones: flojo.grafo.uniones }, centrar);
  // Lo que sostiene al vehículo no se mueve por esto.
  if (!s.ok || s.aviso || s.poses.has(nucleoUnido(grafo, def)!)) return r;
  const g = apretar(grafo, s.grafo, def, flojo.quitadas, s.poses);
  return g ? { ...s, grafo: g, libertad: libertadDe(g, def, pieza) } : r;
}

/**
 * Lo mismo con las uniones como están. `desde`: desde dónde se busca. `centrar`: la última, además, con sus medios juntos si cabe. O quedan en su sitio todas las relacionadas, o no se mueve
 * nada y se dice qué lo impide.
 */
function llevarTalCual(grafo: GrafoVehiculo, def: BuscarDef, relaciones: RelacionPosicion[], pieza: Uid, desde: GrafoVehiculo, centrar: Centrar): Llevada | NoSePuede {
  const mueve = loQueSeAcomoda(grafo, pieza);
  // Una que ya no se cumplía (se movió a mano) no estorba a la nueva: sigue marcada como «choca».
  const estados = estadoDeRelaciones(grafo, def, relaciones.slice(0, -1));
  const cuentan = relaciones.filter((r, i) => i === relaciones.length - 1 || estados.get(r.id) === 'cumple');
  const sitio = buscarSitio(grafo, def, cuentan, pieza, desde, centrar);
  if (!sitio || sitio.mal) {
    const estorba = unidaQueEstorba(grafo, def, cuentan, pieza, centrar);
    if (estorba) return { ok: false, motivo: `No se puede: ${nombreCortoDe(grafo, def, estorba)} ya está unida y así no llega. Suelta esa pieza y prueba otra vez.` };
  }
  if (!sitio) {
    const r = resolverRelaciones(desde, def, cuentan, { mueve });
    if (!r.ok && r.codigo !== 'contradice') return { ok: false, motivo: frase(r.motivo) };
    const suyas = cuentan.slice(0, -1).filter((x) => mueve.includes(x.a.pieza) !== mueve.includes(x.b.pieza));
    const con = (r.ok ? undefined : r.con?.[0]) ?? (suyas.length === 1 ? suyas[0]!.id : undefined);
    const otra = con === undefined ? undefined : cuentan.find((x) => x.id === con);
    if (!otra) return { ok: false, motivo: suyas.length ? `No se puede: no cumple a la vez con sus otras ${suyas.length} relaciones` : 'No se puede: esas dos no llegan a quedar así' };
    return { ok: false, con: otra.id, motivo: `No se puede: no cumple a la vez con «${nombreDeRelacion(grafo, def, otra, pieza)}»` };
  }
  const nuevo = conPoses(grafo, relaciones, sitio, sitio.grupos);
  return {
    ok: true,
    grafo: nuevo,
    poses: sitio.poses,
    libertad: libertadDe(nuevo, def, pieza),
    seMeteEn: dondeSeMete(nuevo, def, sitio.poses),
    volteadas: sitio.volteadas,
    ...(sitio.mal ? { aviso: 'El pistón queda fuera de su cilindro: con estas medidas no llega' } : {}),
  };
}

/** El vehículo con cada grupo en su sitio nuevo, sus uniones de adentro llevadas con él y las relaciones puestas. */
function conPoses(grafo: GrafoVehiculo, relaciones: readonly RelacionPosicion[], r: { poses: ReadonlyMap<Uid, Pose>; volteadas: readonly string[] }, grupos: readonly (readonly Uid[])[]): GrafoVehiculo {
  const nuevo: GrafoVehiculo = {
    ...grafo,
    piezas: piezasEnPoses(grafo, r.poses),
    relaciones: relaciones.map((x) => (r.volteadas.includes(x.id) ? alContrario(x) : x)),
  };
  for (const grupo of grupos) {
    const antes = grafo.piezas.find((p) => p.uid === grupo[0])!;
    const ahora = r.poses.get(antes.uid)!;
    const q = new Quaternion(...ahora.giro).multiply(cuaternionDe(antes.rotacion).invert());
    const punto = (v: Vec3) => v3(new Vector3(...v).sub(new Vector3(...antes.posicion)).applyQuaternion(q).add(new Vector3(...ahora.posicion))).map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3;
    llevarUniones(nuevo, new Set(grupo), punto, q);
  }
  return nuevo;
}
function dondeSeMete(g: GrafoVehiculo, def: BuscarDef, poses: ReadonlyMap<Uid, Pose>): Uid[] {
  const suyas = new Set(poses.keys());
  return [...new Set(choquesDe(g, def, { solo: suyas }).filter((c) => suyas.has(c.a) !== suyas.has(c.b)).map((c) => (suyas.has(c.a) ? c.b : c.a)))];
}

/** Lo que se mueve, girado media vuelta por la cara: un eje contra una cara no tiene sentido que cambiar. */
function conMediaVuelta(grafo: GrafoVehiculo, def: BuscarDef, a: Referencia, b: Referencia): GrafoVehiculo {
  const [pa, pb] = [ponerReferencia(grafo, def, a), ponerReferencia(grafo, def, b)];
  if (!pa || !pb) return grafo;
  const cara = pa.clase === 'cara' ? pa : pb;
  // Un eje ya de través a la cara gira por la normal; uno que la atraviesa, por una dirección de la cara.
  const eje = pa.clase === 'cara' ? (pb.direccion ?? cara.direccion!) : cara.direccion!;
  const q = new Quaternion().setFromAxisAngle(eje, Math.PI);
  const mueve = new Set(loQueSeAcomoda(grafo, a.pieza));
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
  return {
    ...grafo,
    piezas: grafo.piezas.map((p) =>
      mueve.has(p.uid)
        ? { ...p, posicion: v3(new Vector3(...p.posicion).sub(pa.punto).applyQuaternion(q).add(pa.punto)).map(r4) as Vec3, rotacion: gradosDelGiro(q.clone().multiply(cuaternionDe(p.rotacion))) }
        : p,
    ),
  };
}

const aPasos = (x: number, paso: number): number => Math.round(Math.round(x / paso) * paso * 1e4) / 1e4;
function idLibre(relaciones: readonly RelacionPosicion[]): string {
  const usados = new Set(relaciones.map((r) => r.id));
  let n = 1;
  while (usados.has(`rel${n}`)) n++;
  return `rel${n}`;
}
const frase = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

// — Mover a mano —

/** Las que se cumplían y, con ese cambio del vehículo, ya no: la persona decide si vuelve a cumplirlas o las apaga. */
export function relacionesRotas(antes: GrafoVehiculo, despues: GrafoVehiculo, def: BuscarDef): RelacionPosicion[] {
  if (!antes.relaciones || !despues.relaciones) return [];
  const previas = new Map(antes.relaciones.map((r) => [r.id, r]));
  const siguen = despues.relaciones.filter((r) => previas.has(r.id));
  const ahora = estadoDeRelaciones(despues, def, siguen);
  const chocan = siguen.filter((r) => ahora.get(r.id) === 'choca');
  if (!chocan.length) return [];
  const eran = estadoDeRelaciones(antes, def, chocan.map((r) => previas.get(r.id)!));
  return chocan.filter((r) => eran.get(r.id) === 'cumple');
}

// — Unir aquí —

const seUnen = (g: GrafoVehiculo, a: Uid, b: Uid): boolean => g.uniones.some((u) => (u.a.pieza === a && u.b.pieza === b) || (u.a.pieza === b && u.b.pieza === a));
/**
 * Dos piezas relacionadas a las que les falta su unión: no van juntas, o van juntas por otro camino pero una entra en la otra y ahí nada las une (sin esa unión, el pistón no mueve al
 * cigüeñal). Dos caras que se tocan en algo que ya va junto no necesitan otra, y lo que va fijo entre sí, tampoco.
 */
function leFaltaUnion(grafo: GrafoVehiculo, def: BuscarDef, r: RelacionPosicion): boolean {
  if (r.apagada) return false;
  const [a, b] = [r.a.pieza, r.b.pieza];
  if (!loQueSeAcomoda(grafo, a).includes(b)) return true;
  if (r.tipo !== 'concentrica' || seUnen(grafo, a, b)) return false;
  const [pa, pb] = [ponerReferencia(grafo, def, r.a), ponerReferencia(grafo, def, r.b)];
  if (!pa || !pb || !entraUnoEnOtro(grafo, def, pa, pb)) return false;
  return !gruposFijos(grafo, def).some((l) => l.includes(a) && l.includes(b)) && unionQueCierra(grafo, def, a, b) !== null;
}
/** Lo que le falta para no soltarse al probar: sus piezas relacionadas con las que todavía no va unida. Vacío: no hace falta el botón. */
export function sinUnirConLoSuyo(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Uid[] {
  const suyas = (grafo.relaciones ?? []).filter((r) => (r.a.pieza === uid || r.b.pieza === uid) && leFaltaUnion(grafo, def, r));
  return [...new Set(suyas.map((r) => (r.a.pieza === uid ? r.b.pieza : r.a.pieza)))];
}

/** Cómo quedó una pieza al unirla: `gira` y `desliza`, contra lo que la sostiene. */
export type ComoQuedo = 'gira' | 'desliza' | 'fija';
export interface PiezaUnida {
  uid: Uid;
  como: ComoQuedo;
  /** Con quiénes. */
  con: Uid[];
  /** La bisagra con motor o el pistón que toca por el lado que no se mueve. */
  enLaBase?: Uid;
}

/** ¿Cuelga esta unión del lado que se mueve de una bisagra con motor o de un pistón? El mecanismo, o undefined. */
const cuelgaDe = (g: GrafoVehiculo, def: BuscarDef, u: Union): Uid | undefined => (u.tipo !== 'fija' ? undefined : [u.a, u.b].find((e) => esPuntoMovil(def, g, e.pieza, e.punto))?.pieza);

function comoQuedo(g: GrafoVehiculo, def: BuscarDef, uid: Uid, nuevas: readonly Union[]): PiezaUnida {
  const cuerpos = gruposFijos(g, def);
  const de = (u: Uid) => cuerpos.findIndex((l) => l.includes(u));
  const suyas = nuevas.filter((u) => u.a.pieza === uid || u.b.pieza === uid);
  // Una unión que mueve entre dos que otra ya dejó fijas no mueve nada.
  const libres = suyas.filter((u) => de(u.a.pieza) !== de(u.b.pieza));
  const mecanismo = (u: Union) => def(g.piezas.find((p) => p.uid === cuelgaDe(g, def, u))?.tipo ?? '')?.actuador?.tipo;
  const como: ComoQuedo = libres.some((u) => u.tipo === 'corredera' || mecanismo(u) === 'piston') ? 'desliza' : libres.some((u) => u.tipo === 'bisagra' || u.tipo === 'rotula' || mecanismo(u) === 'bisagra-motor') ? 'gira' : 'fija';
  const enLaBase = como !== 'fija' ? undefined : suyas.flatMap((u) => [u.a, u.b]).find((e) => e.pieza !== uid && e.punto === 'base' && def(g.piezas.find((p) => p.uid === e.pieza)!.tipo)?.actuador)?.pieza;
  return { uid, como, con: [...new Set(suyas.map((u) => (u.a.pieza === uid ? u.b.pieza : u.a.pieza)))], ...(enLaBase ? { enLaBase } : {}) };
}

/** Las piezas que llegan hasta esa por relaciones que se cumplen, ella primero: el motor entero, si se armó relacionando. */
function yaPuestas(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Uid[] {
  const estados = estadoDeRelaciones(grafo, def, grafo.relaciones ?? []);
  const r = [uid];
  for (const u of r) {
    const juntas = loQueSeAcomoda(grafo, u);
    for (const x of grafo.relaciones ?? []) {
      if (estados.get(x.id) !== 'cumple') continue;
      for (const [de, a] of [[x.a.pieza, x.b.pieza], [x.b.pieza, x.a.pieza]] as const) if (juntas.includes(de) && !r.includes(a)) r.push(a);
    }
  }
  return r;
}

/** Dos piezas relacionadas que «Unir aquí» no unió. */
export interface SinUnir {
  uid: Uid;
  con: Uid;
  porque: string;
}
/** De todo lo que llega hasta esa pieza por relaciones encendidas, las parejas que siguen sin su unión, y por qué. */
function loQueQuedoFuera(g: GrafoVehiculo, def: BuscarDef, uid: Uid): SinUnir[] {
  const relaciones = (g.relaciones ?? []).filter((r) => !r.apagada);
  const llegan = [uid];
  for (const u of llegan) {
    const juntas = loQueSeAcomoda(g, u);
    for (const { a, b } of relaciones) for (const [de, al] of [[a.pieza, b.pieza], [b.pieza, a.pieza]] as const) if (juntas.includes(de) && !llegan.includes(al)) llegan.push(al);
  }
  const estados = estadoDeRelaciones(g, def, relaciones);
  const van = new Set(llegan.flatMap((u) => loQueSeAcomoda(g, u)));
  const grande = loQueSeAcomoda(g, uid);
  const fuera = new Map<string, SinUnir>();
  // Primero la que no se cumple: es el porqué de verdad.
  for (const r of [...relaciones].sort((x, y) => Number(estados.get(x.id) === 'cumple') - Number(estados.get(y.id) === 'cumple'))) {
    if (!van.has(r.a.pieza) || !leFaltaUnion(g, def, r)) continue;
    // La que se quedó atrás es la que no va con la elegida; si ninguna va, la que se tocó para moverla.
    const [u, con] = grande.includes(r.a.pieza) ? [r.b.pieza, r.a.pieza] : [r.a.pieza, r.b.pieza];
    const clave = [u, con].sort().join('|');
    if (fuera.has(clave)) continue;
    const estado = estados.get(r.id);
    const [a, b] = [ponerReferencia(g, def, r.a), ponerReferencia(g, def, r.b)];
    const lejos = a && b ? Math.round(a.punto.distanceTo(b.punto) * 1000) : 0;
    const porque = estado === 'perdida' ? 'ya no está lo que se tocó' : estado !== 'cumple' ? `no cumple «${nombreDeRelacion(g, def, r, u)}»` : lejos > 0 && r.tipo === 'concentrica' ? `está corrida ${lejos} mm a lo largo de su eje` : 'no se tocan';
    fuera.set(clave, { uid: u, con, porque });
  }
  return [...fuera.values()];
}
const fueraEnPalabras = (g: GrafoVehiculo, def: BuscarDef, fuera: readonly SinUnir[]): string => fuera.map((x) => `${nombreCortoDe(g, def, x.uid)}: sin unir a ${nombreCortoDe(g, def, x.con)}, ${x.porque}.`).join(' ');

/**
 * «Unir aquí»: une la pieza donde está con lo que toca, sin moverla, y con ella las demás que ya están en su sitio por una relación y siguen sin unir. Lo que puede girar o deslizar, se mueve
 * también al manejar. Anota en cada relación la unión que la acompaña.
 */
export function unirAqui(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): { ok: true; grafo: GrafoVehiculo; con: Uid[]; piezas: PiezaUnida[]; fuera: SinUnir[] } | { ok: false; motivo: string } {
  let g = grafo;
  const nuevas: Union[] = [];
  const unidas: Uid[] = [];
  for (const u of yaPuestas(grafo, def, uid)) {
    const faltan = sinUnirConLoSuyo(g, def, u);
    if (!faltan.length) continue;
    const juntas = new Set(loQueSeAcomoda(g, u));
    const r = faltan.every((x) => juntas.has(x)) ? { grafo: g, nuevas: [] } : unirDondeEsta(g, def, [u], faltan);
    g = r.grafo;
    const suyas = [...r.nuevas];
    // Lo que ya iba junto por otro camino, o quedó junto ahora: la unión que cierra el lazo.
    for (const con of sinUnirConLoSuyo(g, def, u)) {
      if (!loQueSeAcomoda(g, u).includes(con)) continue;
      const cierra = unionQueCierra(g, def, u, con) ?? [];
      g = { ...g, uniones: [...g.uniones, ...cierra] };
      suyas.push(...cierra);
    }
    if (!suyas.length) continue;
    nuevas.push(...suyas);
    unidas.push(u);
  }
  const fuera = loQueQuedoFuera(g, def, uid);
  if (!nuevas.length) return { ok: false, motivo: ['No se unió nada: no toca ninguna pieza. Acércala con otra relación.', fueraEnPalabras(g, def, fuera)].filter(Boolean).join(' ') };
  g = conVivasNuevas(grafo, g, def);
  const relaciones = g.relaciones?.map((r) => {
    const suya = nuevas.find((u) => [u.a.pieza, u.b.pieza].every((x) => x === r.a.pieza || x === r.b.pieza));
    return suya && r.union === undefined ? { ...r, union: suya.uid } : r;
  });
  g = { ...g, ...(relaciones ? { relaciones } : {}) };
  // Se cuenta de lo que se movió para llegar ahí; de lo que lo esperaba (el bloque), no.
  const llego = (u: Uid) => u === uid || !!grafo.relaciones?.some((r) => !r.apagada && r.a.pieza === u);
  const llegaron = [...new Set([...unidas, ...nuevas.flatMap((u) => [u.a.pieza, u.b.pieza])])].filter(llego);
  // Pedido desde el bloque: las que se mueven son las otras.
  const nucleo = nucleoUnido(g, def);
  const tocadas = llegaron.length > 1 ? llegaron.filter((u) => u !== nucleo) : llegaron;
  const mias = new Set(loQueSeAcomoda(grafo, uid));
  return {
    ok: true,
    grafo: g,
    con: [...new Set(nuevas.filter((u) => mias.has(u.a.pieza) !== mias.has(u.b.pieza)).map((u) => (mias.has(u.a.pieza) ? u.b.pieza : u.a.pieza)))],
    piezas: tocadas.map((u) => comoQuedo(g, def, u, nuevas)),
    fuera,
  };
}

/** Lo mismo para dos piezas que dice otro (la guía del motor), tengan o no relaciones guardadas: con ellas une de paso todo lo que está en su sitio, salvo que se pidan `solas`. null si no se tocan donde se unen. */
export function unirLasDosAqui(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, con: Uid, solas = false): { grafo: GrafoVehiculo; piezas: PiezaUnida[]; fuera: SinUnir[] } | null {
  const van = (g: GrafoVehiculo) => g.uniones.some((u) => (u.a.pieza === uid && u.b.pieza === con) || (u.a.pieza === con && u.b.pieza === uid));
  if (van(grafo)) return null;
  const todas = !solas && grafo.relaciones?.length ? unirAqui(grafo, def, uid) : null;
  if (todas?.ok && van(todas.grafo)) return todas;
  const todoLoQueToca = loQueSeAcomoda(grafo, uid).includes(con) ? (unionQueCierra(grafo, def, uid, con) ?? []) : unirDondeEsta(grafo, def, [uid], [con]).nuevas;
  const nuevas = solas ? todoLoQueToca.filter((u) => u.a.pieza === con || u.b.pieza === con) : todoLoQueToca;
  if (!nuevas.length) return null;
  const g = conVivasNuevas(grafo, { ...grafo, uniones: [...grafo.uniones, ...nuevas] }, def);
  return { grafo: g, piezas: [comoQuedo(g, def, uid, nuevas)], fuera: [] };
}

const COMO_QUEDO: Record<ComoQuedo, string> = { gira: 'gira', desliza: 'se desliza', fija: 'fija' };
/** «Unida, gira. Con Bloque de motor.» De varias a la vez: «Cigüeñal: unida, gira. Pistón de motor: unida, se desliza.» */
export function unidaEnPalabras(g: GrafoVehiculo, def: BuscarDef, piezas: readonly PiezaUnida[], fuera: readonly SinUnir[] = []): string {
  const nombre = (u: Uid) => nombreCortoDe(g, def, u);
  const una = piezas.length === 1 ? piezas[0]! : null;
  const dicho = una ? `Unida, ${COMO_QUEDO[una.como]}. Con ${una.con.map(nombre).join(' y ')}.` : piezas.map((x) => `${nombre(x.uid)}: unida, ${COMO_QUEDO[x.como]}.`).join(' ');
  const bases = [...new Set(piezas.flatMap((x) => x.enLaBase ?? []))].map((uid) => {
    const p = g.piezas.find((x) => x.uid === uid)!;
    const d = def(p.tipo)!;
    const mueve = d.puntosUnion.find((x) => x.id !== 'base')!;
    return `Toca el lado quieto de ${nombre(uid)}: lo que ${d.actuador!.tipo === 'piston' ? 'se desliza' : 'gira'} es su ${caraEnPalabras(p, mueve.normal).toLowerCase()}.`;
  });
  return [dicho, ...bases, fueraEnPalabras(g, def, fuera)].filter(Boolean).join(' ');
}

// — En palabras —

/** «Mismo eje», «Pegadas»… Entre un eje y una cara, la primera es «Tocando». */
export function nombreDeTipo(tipo: TipoRelacion, a: ClaseReferencia, b: ClaseReferencia): string {
  if (tipo === 'coincidente') return a === 'cara' && b === 'cara' ? 'Pegadas' : 'Tocando';
  return { concentrica: 'Mismo eje', distancia: 'A distancia', paralela: 'Paralelas', angulo: 'En ángulo' }[tipo];
}
export const medidaEnTexto = (r: Pick<RelacionPosicion, 'tipo' | 'distanciaM' | 'anguloGrados'>): string =>
  r.tipo === 'distancia' ? `${numero(r.distanciaM! * 1000)} mm` : r.tipo === 'angulo' ? `${numero(r.anguloGrados!)}°` : '';
const numero = (x: number): string => String(Math.round(x * 10) / 10).replace('.', ',');

/** Cómo está una relación, en una palabra; vacío si cumple. */
export const NOTA_DE_ESTADO: Record<EstadoRelacion, string> = { cumple: '', apagada: 'apagada', perdida: 'perdida', choca: 'movida' };

/** «Mismo eje · Bloque del motor»: la relación vista desde `pieza`, o desde la que se movió. */
export function nombreDeRelacion(grafo: GrafoVehiculo, def: BuscarDef, r: RelacionPosicion, pieza?: Uid): string {
  return `${nombreDeTipo(r.tipo, r.a.clase, r.b.clase)} · ${nombreCortoDe(grafo, def, r.b.pieza === pieza ? r.a.pieza : r.b.pieza)}`;
}

const DE_CONECTOR: Record<string, string> = { cilindro: 'Cilindro', bulon: 'Bulón', costado: 'Costado redondo', munon: 'Eje', munequilla: 'Muñequilla', apoyo: 'Apoyo', cabeza: 'Agujero de arriba', pie: 'Agujero de abajo' };
/** «Bulón · Pistón», «Cara de arriba · Bloque»: lo tocado y su pieza. */
export function nombreDeReferencia(grafo: GrafoVehiculo, def: BuscarDef, x: Referencia, hueco = false): string {
  const p = grafo.piezas.find((q) => q.uid === x.pieza);
  const que = x.clase === 'eje' ? (DE_CONECTOR[x.conector ?? ''] ?? (hueco ? 'Agujero' : x.conector === undefined ? 'Costado redondo' : 'Eje')) : x.clase === 'cara' && p ? caraEnPalabras(p, x.direccion!) : 'Cara';
  return `${que} · ${nombreCortoDe(grafo, def, x.pieza)}`;
}
/** Hacia dónde mira ahora en el vehículo: X a su izquierda, Y arriba, Z adelante. */
function caraEnPalabras(p: PiezaColocada, direccion: Vec3): string {
  const n = new Vector3(...direccion).applyQuaternion(cuaternionDe(p.rotacion));
  const lados: [number, string][] = [[n.y, 'de arriba'], [-n.y, 'de abajo'], [n.z, 'de adelante'], [-n.z, 'de atrás'], [n.x, 'izquierda'], [-n.x, 'derecha']];
  const [cuanto, lado] = lados.reduce((m, l) => (l[0] > m[0] ? l : m));
  return cuanto > 0.9 ? `Cara ${lado}` : 'Cara inclinada';
}

const AVANCES = ['', 'se desliza en una línea', 'se desliza en una cara', 'se mueve a cualquier lado'];
const GIROS = ['', 'gira en un eje', 'se inclina a dos lados', 'gira a cualquier lado'];
/** Lo que le queda libre, en palabras. */
export function libertadEnPalabras(l: Libertad): string {
  if (l.total === 0) return 'Fija: ya no se mueve';
  if (l.total >= 6) return 'Suelta: se mueve a cualquier lado';
  return `Todavía ${[AVANCES[Math.min(3, l.avances)], GIROS[Math.min(3, l.giros)]].filter(Boolean).join(' y ')}`;
}
/** La placa del panel para una pieza, y lo que dice la barra antes de guardar. «Fija» y «Armada», solo si cumple todo lo suyo y ninguna de sus piezas relacionadas quedó afuera. */
export function comoEsta(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): { nivel: 'bien' | 'falta'; texto: string } {
  const nombres = (l: Uid[]) => enLista(l.map((u) => nombreCortoDe(grafo, def, u)));
  const rota = relacionesDePiezas(grafo, def, [uid]).find((x) => x.estado === 'choca' || x.estado === 'perdida');
  if (rota) return { nivel: 'falta', texto: `Fuera de su sitio: no cumple «${nombreDeRelacion(grafo, def, rota.r, uid)}»` };
  if (vaConElVehiculo(grafo, def, uid)) {
    const fuera = sinUnirConLoSuyo(grafo, def, uid);
    if (fuera.length) return { nivel: 'falta', texto: `Unida, pero no con ${nombres(fuera)}` };
    const movil = grafo.uniones.some((u) => (u.tipo !== 'fija' || ![undefined, uid].includes(cuelgaDe(grafo, def, u))) && (u.a.pieza === uid || u.b.pieza === uid));
    return { nivel: 'bien', texto: movil ? 'Armada: se mueve con lo que la sostiene' : 'Armada: va fija a lo demás' };
  }
  const { libertad, sola, con, sostienen } = libertadConLoSuelto(grafo, def, uid);
  if (sola && con.length) return { nivel: 'falta', texto: `Va con ${nombres(con)}, pero todavía nada las sostiene` };
  // Entre las otras no le queda por dónde moverse, y todas juntas sí: un mecanismo que gira.
  if (libertad.total > 0 && libertadDe(grafo, def, uid).total === 0) return { nivel: 'bien', texto: `En su sitio: se mueve con ${nombres(con)}` };
  // Tampoco le queda por dónde moverse, pero lo que la sostiene (un cigüeñal ya unido) sí gira: no está fija.
  if (libertad.total === 0) {
    const quieto = gruposFijos(grafo, def).find((l) => l.includes(nucleoUnido(grafo, def)!));
    if (sostienen.some((u) => !quieto?.includes(u))) return { nivel: 'bien', texto: `En su sitio: se mueve con ${nombres(con)}` };
  }
  return { nivel: libertad.total === 0 ? 'bien' : 'falta', texto: libertadEnPalabras(libertad) };
}
const enLista = (l: string[]): string => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);

/** Las relaciones que tocan alguna de esas piezas, con cómo está cada una. */
export function relacionesDePiezas(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): { r: RelacionPosicion; estado: EstadoRelacion }[] {
  const son = new Set(uids);
  const suyas = (grafo.relaciones ?? []).filter((r) => son.has(r.a.pieza) || son.has(r.b.pieza));
  const estados = estadoDeRelaciones(grafo, def, suyas);
  return suyas.map((r) => ({ r, estado: estados.get(r.id)! }));
}
