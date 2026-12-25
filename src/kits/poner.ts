// Nodo `kit-etapas` (F18, D-162): pone las piezas de un kit donde van en la referencia, con sus uniones, sus controles y su cable, y arregla la que está puesta y no cuenta.
// Cada función da un vehículo nuevo para un solo paso de Deshacer, o dice por qué no se puede. Las uniones se copian de la referencia: nunca se adivinan por contacto. Puro.
import type { Uid } from '../contratos/comunes';
import type { ComparacionKit, PiezaKit, SitioKit } from '../contratos/kit';
import type { ConjuntoPiezas, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { chocanPiezas, conQueChoca } from '../editor/candidata';
import { conArticulo, nombreCortoDe } from '../editor/conectores/nombres';
import type { SitioPose } from '../editor/conectores/mano';
import { llevarGiro, llevarPunto } from '../editor/mesa/conjuntos';
import type { BuscarDef } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { llevarPieza, llevarUnion, nombreEnFrase, type MarcoKit } from './comparar';

/** Todo lo que hace falta para poner: la referencia, lo armado y cómo van una contra otra (`Comparador.comparar`). */
export interface KitEnCurso {
  referencia: GrafoVehiculo;
  armado: GrafoVehiculo;
  comparacion: ComparacionKit;
  marco: MarcoKit;
  /** El conjunto abierto en la mesa, que reciben las piezas de un conjunto. */
  mesa?: string | null;
}

export type ResultadoPoner = { ok: true; grafo: GrafoVehiculo; nombre: string; piezas: Uid[] } | { ok: false; motivo: string; choca: Uid | null };
const no = (motivo: string, choca: Uid | null = null): Extract<ResultadoPoner, { ok: false }> => ({ ok: false, motivo, choca });

const piezasDeKit = (c: ComparacionKit): PiezaKit[] => c.etapas.flatMap((e) => e.piezas);
export const piezaDeKit = (c: ComparacionKit, uid: Uid): PiezaKit | undefined => piezasDeKit(c).find((p) => p.pieza === uid);

/** Qué pieza armada hace de cada una de la referencia; con `enLugar`, solo las que están donde van. */
function puestasDe(c: ComparacionKit, enLugar: boolean): Map<Uid, Uid> {
  return new Map(piezasDeKit(c).flatMap((p) => (p.puesta !== null && (!enLugar || p.estado === 'hecha' || p.estado === 'sin-unir') ? [[p.pieza, p.puesta] as const] : [])));
}

/** Ese uid si está libre en el vehículo; si no, uno nuevo con la misma letra. `mas`: otros que ya se van a usar. */
function uidLibre(g: GrafoVehiculo, uid: Uid, mas: readonly { uid: Uid }[] = []): Uid {
  const usado = [...g.piezas, ...g.uniones, ...g.cables, ...mas].some((x) => x.uid === uid);
  return usado ? nuevoUid({ ...g, piezas: [...g.piezas, ...(mas as PiezaColocada[])] }, uid.replace(/\d+$/, '') || 'p') : uid;
}

/**
 * El sitio de una pieza del kit en lo armado (D-162): su pose, sus uniones con las que ya están en su lugar, sus controles y los cables que con ella tienen sus dos extremos.
 * null si la referencia no la tiene. Pura.
 */
export function sitioDeKit(k: KitEnCurso, def: BuscarDef, uid: Uid): SitioKit | null {
  const { referencia, armado, comparacion, marco } = k;
  const original = referencia.piezas.find((p) => p.uid === uid);
  const d = original && def(original.tipo);
  if (!original || !d) return null;
  const enLugar = puestasDe(comparacion, true);
  const todas = puestasDe(comparacion, false);
  const { gemela, conjunto, nombre, ...resto } = llevarPieza(marco, original);
  const suyo = conjunto === undefined ? undefined : (k.mesa ?? conjunto);
  const pareja = gemela && enLugar.get(gemela);
  const pieza: PiezaColocada = {
    ...structuredClone(resto),
    uid: uidLibre(armado, uid),
    ...(nombre !== undefined && !armado.piezas.some((p) => p.nombre === nombre) ? { nombre } : {}),
    ...(suyo !== undefined ? { conjunto: suyo } : {}),
    ...(pareja ? { gemela: pareja } : {}),
  };
  const uniones: Union[] = [];
  for (const u of referencia.uniones) {
    if (u.rota || (u.a.pieza !== uid && u.b.pieza !== uid)) continue;
    const vecina = enLugar.get(u.a.pieza === uid ? u.b.pieza : u.a.pieza);
    if (vecina === undefined) continue;
    const de = (x: Uid) => (x === uid ? pieza.uid : vecina);
    const llevada = llevarUnion(marco, structuredClone(u));
    uniones.push({ ...llevada, uid: uidLibre(armado, u.uid, [pieza, ...uniones]), a: { ...llevada.a, pieza: de(u.a.pieza) }, b: { ...llevada.b, pieza: de(u.b.pieza) } });
  }
  const cables: SitioKit['cables'] = [];
  for (const c of referencia.cables) {
    if (c.desde !== uid && c.hasta !== uid) continue;
    const otra = todas.get(c.desde === uid ? c.hasta : c.desde);
    if (otra === undefined) continue;
    cables.push({ uid: uidLibre(armado, c.uid, [pieza, ...uniones, ...cables]), desde: c.desde === uid ? pieza.uid : otra, hasta: c.hasta === uid ? pieza.uid : otra });
  }
  // Con las que se cruza en la referencia (el pistón va dentro del bloque), también se cruza aquí.
  const ignorar = referencia.piezas.flatMap((p) => {
    const puesta = p.uid === uid ? undefined : todas.get(p.uid);
    const od = puesta === undefined ? undefined : def(p.tipo);
    return od && chocanPiezas(d, original, od, p) ? [puesta!] : [];
  });
  return { pieza, uniones, controles: referencia.controles.filter((c) => c.pieza === uid).map((c) => ({ ...c, pieza: pieza.uid })), cables, ignorar };
}

/** El mismo sitio, para la pieza en la mano: sale ya en su lugar y espera a que la dejen (`BuscarLugar`). El cable no pasa por la mano: lo suma quien la coloca. */
export function sitioDeMano(s: SitioKit, armado: GrafoVehiculo): SitioPose {
  const afuera = armado.piezas.filter((p) => p.conjunto !== s.pieza.conjunto).map((p) => p.uid);
  const vecinas = s.uniones.map((u) => (u.a.pieza === s.pieza.uid ? u.b.pieza : u.a.pieza));
  return { tipo: 'pose', pieza: vecinas[0] ?? null, colocada: s.pieza, uniones: s.uniones, controles: s.controles, ignorar: s.ignorar, afuera: afuera.filter((u) => vecinas.includes(u)) };
}

const frase = (def: BuscarDef, p: PiezaColocada): string => nombreEnFrase(def(p.tipo), p);
const chocaCon = (k: KitEnCurso, def: BuscarDef, choca: Uid): string => `chocaría con ${conArticulo(nombreCortoDe(k.armado, def, choca))}: muévela o quítala`;

/** El conjunto de la referencia, con su marco donde se arma y el id con que está aquí. */
function conjuntoDe(k: KitEnCurso, original: PiezaColocada): ConjuntoPiezas[] {
  const id = k.mesa ?? original.conjunto;
  if (original.conjunto === undefined || k.armado.conjuntos?.some((c) => c.id === id)) return k.armado.conjuntos ?? [];
  const suyo = k.referencia.conjuntos?.find((c) => c.id === original.conjunto);
  return [...(k.armado.conjuntos ?? []), ...(suyo ? [{ ...suyo, id: id!, posicion: llevarPunto(k.marco, suyo.posicion), rotacion: llevarGiro(k.marco, suyo.rotacion) }] : [])];
}

/** `s` dentro del vehículo. */
function aplicarSitio(k: KitEnCurso, original: PiezaColocada, s: SitioKit): GrafoVehiculo {
  const g = k.armado;
  const conjuntos = conjuntoDe(k, original);
  return {
    ...g,
    piezas: [...g.piezas.map((p) => (p.uid === s.pieza.gemela ? { ...p, gemela: s.pieza.uid } : p)), s.pieza],
    uniones: [...g.uniones, ...s.uniones],
    controles: [...g.controles, ...s.controles],
    cables: [...g.cables, ...s.cables],
    ...(conjuntos.length ? { conjuntos } : {}),
  };
}

/** Las reglas de Lógica de la referencia, con los uids de lo armado. */
function logicaPara(k: KitEnCurso, puestas: ReadonlyMap<Uid, Uid>): GrafoVehiculo['logica'] {
  const l = k.referencia.logica;
  if (!l) return undefined;
  const bloques = l.bloques.map((b) => {
    const p = b.parametros as { pieza?: Uid };
    return p.pieza === undefined ? b : ({ ...b, parametros: { ...p, pieza: puestas.get(p.pieza) ?? p.pieza } } as typeof b);
  });
  return structuredClone({ ...l, bloques });
}

/** Con la última pieza entran las reglas y el ancla del banco, que nombran a las demás. `van`: cómo quedan las piezas del kit. */
function alCerrar(k: KitEnCurso, g: GrafoVehiculo, van: ReadonlyMap<Uid, Uid>): GrafoVehiculo {
  if (piezasDeKit(k.comparacion).some((p) => !van.has(p.pieza))) return g;
  const logica = g.logica ? undefined : logicaPara(k, van);
  const ancla = g.anclaBanco === undefined && k.referencia.anclaBanco !== undefined ? van.get(k.referencia.anclaBanco) : undefined;
  return { ...g, ...(logica ? { logica } : {}), ...(ancla !== undefined ? { anclaBanco: ancla } : {}) };
}

/** Las hechas, y `nuevas` como si ya lo estuvieran. */
const conNuevas = (c: ComparacionKit, nuevas: readonly (readonly [Uid, Uid])[]): Map<Uid, Uid> =>
  new Map([...piezasDeKit(c).flatMap((p) => (p.estado === 'hecha' ? [[p.pieza, p.puesta!] as const] : [])), ...nuevas]);

/** La comparación después de poner `uid`, sin volver a compararlo todo: así «Completar» pone varias seguidas. */
function despuesDePoner(k: KitEnCurso, grafo: GrafoVehiculo, uid: Uid, puesta: Uid): KitEnCurso {
  const etapas = k.comparacion.etapas.map((e) => ({ ...e, piezas: e.piezas.map((p): PiezaKit => (p.pieza === uid ? { pieza: uid, firma: p.firma, estado: 'hecha', puesta, motivo: null } : p)) }));
  return { ...k, armado: grafo, comparacion: { ...k.comparacion, etapas } };
}

function poner(k: KitEnCurso, def: BuscarDef, uid: Uid): { ok: true; k: KitEnCurso; puesta: Uid; original: PiezaColocada } | Extract<ResultadoPoner, { ok: false }> {
  const original = k.referencia.piezas.find((p) => p.uid === uid);
  const s = sitioDeKit(k, def, uid);
  if (!original || !s) return no('esa pieza no es de este kit');
  if (piezaDeKit(k.comparacion, uid)?.puesta != null) return no('esa pieza ya está puesta');
  const choca = conQueChoca(k.armado, def, s.pieza, new Set(s.ignorar));
  if (choca) return no(`${frase(def, original)} ${chocaCon(k, def, choca)}`, choca);
  return { ok: true, k: despuesDePoner(k, aplicarSitio(k, original, s), uid, s.pieza.uid), puesta: s.pieza.uid, original };
}

/** Pone una pieza del kit en su lugar, unida y con su cable. Si choca, no la pone y dice con qué. Pura. */
export function ponerPieza(k: KitEnCurso, def: BuscarDef, uid: Uid): ResultadoPoner {
  const r = poner(k, def, uid);
  if (!r.ok) return r;
  return { ok: true, grafo: alCerrar(k, r.k.armado, conNuevas(k.comparacion, [[uid, r.puesta]])), nombre: `Poner ${frase(def, r.original)}`, piezas: [r.puesta] };
}

/** «Completar la etapa»: pone todo lo que falta de ella, o nada. Con algo mal puesto, pide arreglarlo antes. Pura. */
export function completarEtapa(k: KitEnCurso, def: BuscarDef, etapa: number): ResultadoPoner {
  const suyas = k.comparacion.etapas[etapa]?.piezas ?? [];
  const mal = suyas.find((p) => (p.estado !== 'hecha' && p.estado !== 'falta') || p.detalle?.tipo === 'ocupado');
  if (mal) return no(`arregla antes ${frase(def, k.referencia.piezas.find((p) => p.uid === mal.pieza)!)}: ${mal.motivo!.replace(/\.$/, '').replace(/^\p{Lu}/u, (x) => x.toLowerCase())}`, mal.puesta);
  const faltan = suyas.filter((p) => p.estado === 'falta');
  if (!faltan.length) return no('la etapa ya está completa');
  let ahora = k;
  const nuevas: [Uid, Uid][] = [];
  for (const p of faltan) {
    const r = poner(ahora, def, p.pieza);
    if (!r.ok) return r;
    ahora = r.k;
    nuevas.push([p.pieza, r.puesta]);
  }
  return { ok: true, grafo: alCerrar(k, ahora.armado, conNuevas(k.comparacion, nuevas)), nombre: `Completar la etapa ${etapa + 1}`, piezas: nuevas.map((x) => x[1]) };
}

const sinPieza = (g: GrafoVehiculo, uid: Uid): GrafoVehiculo => {
  const { anclaBanco, ...resto } = g;
  const sinGemela = ({ gemela: _g, ...p }: PiezaColocada): PiezaColocada => p;
  return {
    ...resto,
    ...(anclaBanco !== undefined && anclaBanco !== uid ? { anclaBanco } : {}),
    piezas: g.piezas.filter((p) => p.uid !== uid).map((p) => (p.gemela === uid ? sinGemela(p) : p)),
    uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid),
    cables: g.cables.filter((c) => c.desde !== uid && c.hasta !== uid),
    controles: g.controles.filter((c) => c.pieza !== uid),
  };
};

/**
 * Arregla la pieza que está puesta y no cuenta: la une, le pone la medida del kit o la lleva a su lugar. Es la misma pieza: conserva su uid, su nombre, su material y lo que
 * lleve unido de más, si no se mueve. Con otra en su sitio, la cambia por ella. Pura.
 */
export function arreglarPieza(k: KitEnCurso, def: BuscarDef, uid: Uid): ResultadoPoner {
  const p = piezaDeKit(k.comparacion, uid);
  const original = k.referencia.piezas.find((x) => x.uid === uid);
  if (!p || !original || p.estado === 'hecha') return no('esa pieza no tiene nada que arreglar');
  const nombre = frase(def, original);
  if (p.estado === 'falta') {
    if (p.detalle?.tipo !== 'ocupado') return ponerPieza(k, def, uid);
    const r = ponerPieza({ ...k, armado: sinPieza(k.armado, p.detalle.pieza) }, def, uid);
    return r.ok ? { ...r, nombre: `Cambiar por ${nombre}` } : r;
  }
  const suya = p.puesta!;
  const era = k.armado.piezas.find((x) => x.uid === suya)!;
  // Sin ella, el sitio es el de una pieza que falta; después vuelve con lo que es suyo.
  const g = { ...k.armado, piezas: k.armado.piezas.filter((x) => x.uid !== suya) };
  const s = sitioDeKit({ ...k, armado: g }, def, uid)!;
  const seMueve = p.estado !== 'sin-unir';
  if (seMueve) {
    const choca = conQueChoca(g, def, s.pieza, new Set(s.ignorar));
    if (choca) return no(`${nombre} ${chocaCon(k, def, choca)}`, choca);
  }
  const { uid: _u, conjunto: _c, nombre: _n, gemela: _g, material: _m, ...forma } = s.pieza;
  const pieza: PiezaColocada = seMueve
    ? { ...forma, uid: suya, ...(era.nombre !== undefined ? { nombre: era.nombre } : {}), ...(era.conjunto !== undefined ? { conjunto: era.conjunto } : {}), ...(era.gemela !== undefined ? { gemela: era.gemela } : {}), ...(era.material !== undefined ? { material: era.material } : s.pieza.material !== undefined ? { material: s.pieza.material } : {}) }
    : era;
  // Las uniones con las demás del kit pasan a ser las de la referencia; una que ya estaba bien se queda como está.
  const vecinas = new Set(puestasDe(k.comparacion, true).values());
  const otra = (u: Union) => (u.a.pieza === suya ? u.b.pieza : u.b.pieza === suya ? u.a.pieza : null);
  const conSuUid = (x: Uid) => (x === s.pieza.uid ? suya : x);
  const suyas = s.uniones.map((u) => ({ ...u, a: { ...u.a, pieza: conSuUid(u.a.pieza) }, b: { ...u.b, pieza: conSuUid(u.b.pieza) } }));
  const queda = (u: Union): boolean => {
    const o = otra(u);
    if (o === null) return true;
    if (seMueve) return false;
    // Con una de más, o con una del kit que todavía no está en su lugar, sigue unida.
    if (!vecinas.has(o)) return true;
    return !u.rota && suyas.some((x) => otra(x) === o && x.tipo === u.tipo);
  };
  const quedan = k.armado.uniones.filter(queda);
  const uniones = [...quedan];
  for (const u of suyas) if (!quedan.some((x) => otra(x) === otra(u) && otra(u) !== null && x.tipo === u.tipo)) uniones.push({ ...u, uid: uidLibre({ ...g, piezas: k.armado.piezas, uniones }, u.uid) });
  const cables = [...k.armado.cables];
  for (const c of s.cables) {
    const [desde, hasta] = [conSuUid(c.desde), conSuUid(c.hasta)];
    if (!cables.some((x) => (x.desde === desde && x.hasta === hasta) || (x.desde === hasta && x.hasta === desde))) cables.push({ uid: uidLibre({ ...k.armado, uniones, cables }, c.uid), desde, hasta });
  }
  const grafo: GrafoVehiculo = { ...k.armado, piezas: k.armado.piezas.map((x) => (x.uid === suya ? pieza : x)), uniones, cables };
  const verbo = { 'sin-unir': 'Unir', 'otra-medida': 'Ajustar', 'fuera-de-lugar': 'Llevar a su lugar' }[p.estado];
  return { ok: true, grafo: alCerrar(k, grafo, conNuevas(k.comparacion, [[uid, suya]])), nombre: `${verbo} ${nombre}`, piezas: [suya] };
}
