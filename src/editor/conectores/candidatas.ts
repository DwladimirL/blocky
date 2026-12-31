// Nodo `encaje-conectores` (F16, D-138, D-139): la pieza en la mano puesta en un conector o en la cuadrícula, con sus uniones. Cada pareja se guarda como una de
// las uniones de siempre, entre puntos con nombre y con los conectores que se encajaron. Puro: no copia el grafo.
import { Quaternion, Vector3 } from 'three';
import { esChica } from '../../catalogo/chicas/comunes';
import { carasDePieza, pasantesDePieza, type CaraPlana } from '../../catalogo/conectores';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { PASO_CUADRICULA_FINO_M, parejaDeConectores, recorridoEnCamisa, type Conector, type NoEncaja } from '../../contratos/conectores';
import type { Giro } from '../../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { engranesDe, unionesDeEngrane, type Engrane } from '../../vehiculo/engranar';
import { colliderEscalado, defAjustada, esculpidaDe, medidasLocales } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { TIPO_BRIDA_CHICA } from '../../transmision/caja-armada';
import { conQueChoca, controlesDe, grafoCon, puntosUnionCon, type Candidata, type ExtrasPieza } from '../candidata';
import { alinearSobreEje, botonesQueAgarran, giroSobreCara, gradosDelGiro, posicionEnCelda, vecR4, type Celda } from './cuadricula';
import type { SitioConector } from './iman';
import { conectoresPuestos, guiaDe, parejasPasantes, recibe, type CaraPuesta, type ConectoresPuestos } from './puestos';

/** La pieza que el jugador lleva en la mano, sin colocar: sus conectores y sus caras en su propio marco. */
export interface PiezaEnLaMano {
  tipo: string;
  def: DefinicionPieza;
  extras?: ExtrasPieza;
  pasantes: Conector[];
  caras: CaraPlana[];
  /** F17: el lado corto de una pieza chica, en m: el imán va a su escala. null en las de siempre. */
  ladoCortoM: number | null;
  /** F17: el radio por fuera de un tubo chico (el casquillo), en m; null en lo demás. */
  tuboM: number | null;
}

export function piezaEnLaMano(def: BuscarDef, tipo: string, extras?: ExtrasPieza): PiezaEnLaMano | null {
  const d = def(tipo);
  if (!d) return null;
  const p: PiezaColocada = { ...(extras ?? {}), uid: '', tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true };
  const c = colliderEscalado(d, p);
  const chica = esChica(d);
  return {
    tipo,
    def: d,
    ...(extras ? { extras } : {}),
    pasantes: pasantesDePieza(d, p),
    caras: carasDePieza(d, p),
    ladoCortoM: chica ? Math.min(...medidasLocales(c)) : null,
    tuboM: chica && c.tipo === 'cilindro' && !d.acople && defAjustada(d, p).agujeros ? c.radio : null,
  };
}

/** Una candidata del encaje, con lo que la pantalla enseña. */
export interface CandidataMano extends Candidata {
  /** Por qué no cabe, o null. */
  noEncaja: NoEncaja | null;
  /** Los botones que se agarran (centro de cada uno), en el marco del vehículo. */
  agarrados: Vector3[];
  /** F17 (D-153): qué pasa con el engranaje que toca, si la pieza es un engranaje; null si no toca ninguno. */
  engrane: Engrane | null;
  /** F17 (BL-T17-GUIA): lo que se corre para que encaje (el pistón baja hasta donde llega la biela), como queda. Entra en el mismo paso de Deshacer. */
  mueve?: LoQueSeMueve;
}

/** Piezas ya puestas que cambian de sitio con la que se coloca, y sus uniones que cambian con ellas. */
export interface LoQueSeMueve {
  piezas: PiezaColocada[];
  uniones: Union[];
  /** F19 (D-173): las uniones de antes que deja la pieza nueva (la del motor con la caja, al poner el acople en medio). */
  sinUniones?: readonly Uid[];
  /** F19: los giros como quedan, todos. Ausente, los de antes. */
  giros?: Giro[];
}

/** El vehículo con lo que se corre ya en su sitio nuevo; el mismo si no se corre nada. Pura. */
export function conLoMovido(grafo: GrafoVehiculo, m: LoQueSeMueve | undefined): GrafoVehiculo {
  if (!m) return grafo;
  const cambia = <T extends { uid: Uid }>(todas: T[], nuevas: T[]) => todas.map((x) => nuevas.find((n) => n.uid === x.uid) ?? x);
  const { giros: antes, ...resto } = grafo;
  const giros = m.giros ?? antes;
  return { ...resto, ...(giros?.length ? { giros } : {}), piezas: cambia(grafo.piezas, m.piezas), uniones: cambia(grafo.uniones, m.uniones).filter((u) => !m.sinUniones?.includes(u.uid)) };
}

/** El vehículo con la pieza de la mano puesta y lo que se corrió para que encajara. Pura. */
export const grafoConMano = (grafo: GrafoVehiculo, c: Candidata): GrafoVehiculo => grafoCon(conLoMovido(grafo, (c as CandidataMano).mueve), c);

const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;

function piezaNueva(grafo: GrafoVehiculo, mano: PiezaEnLaMano, posicion: Vector3, q: Quaternion): PiezaColocada {
  const rotacion = gradosDelGiro(q);
  return { ...structuredClone(mano.extras ?? {}), uid: nuevoUid(grafo, mano.tipo === 'bloque' ? 'b' : mano.tipo.slice(0, 1)), tipo: mano.tipo, posicion: vecR4(posicion), rotacion, enGrilla: rotacion.every((g) => g % 15 === 0) };
}

/** Las uniones de la pieza nueva con las demás: cada eje que pasa por un agujero y cada cara que comparte botones. Primero la de `principal`. */
export function unionesDeConectores(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, principal: Uid): { uniones: Union[]; agarrados: Vector3[] } {
  const d = def(pieza.tipo);
  const uniones: Union[] = [];
  const agarrados: Vector3[] = [];
  if (!d) return { uniones, agarrados };
  const mias = conectoresPuestos(d, pieza);
  const nueva = (u: Omit<Union, 'uid'>) => uniones.push({ uid: nuevoUid({ ...grafo, uniones: [...grafo.uniones, ...uniones] }, 'u'), ...u });
  const otras = [...grafo.piezas].sort((a, b) => Number(b.uid === principal) - Number(a.uid === principal));
  // F17: con quiénes no se puede quedar fija por sus botones. Un volante en la punta del cigüeñal queda a ras del costado del bloque, y fijo a los dos trabaría el giro; un
  // cigüeñal gira en su bloque y sí se queda fijo al del tramo de al lado.
  const trabaria = new Set<Uid>();
  const suma = (de: Iterable<Uid>) => {
    for (const x of de) trabaria.add(x);
  };
  if (esChica(d)) {
    let gira = false;
    for (const otra of otras) {
      const od = def(otra.tipo);
      if (!od || otra.uid === pieza.uid || !parejasPasantes(mias, conectoresPuestos(od, otra)).some(({ a, b }) => seMueve(parejaDeConectores(a, b)))) continue;
      gira = true;
      suma(cuerpoDe(grafo, [otra.uid]));
    }
    if (!gira) suma(queGiranContra(grafo, principal));
  }
  for (const otra of otras) {
    const od = def(otra.tipo);
    if (!od || otra.uid === pieza.uid) continue;
    const suyas = conectoresPuestos(od, otra);
    for (const { a: mio, b: suyo } of parejasPasantes(mias, suyas)) {
      // F19 (D-177): el collarín y la brida chica giran con su eje.
      const fijoAlEje = [mio, suyo].some((c) => c.clase === 'eje') && [mio, suyo].some((c) => c.clase === 'agujero' && naceFijaAlEje(def, c === mio ? pieza.tipo : otra.tipo));
      const r = parejaDeConectores(mio, suyo, { fijoAlEje });
      if (!r.encaja) continue;
      const base = { a: { pieza: otra.uid, punto: suyo.punto }, b: { pieza: pieza.uid, punto: mio.punto }, conector: { a: { id: suyo.id, clase: suyo.clase }, b: { id: mio.id, clase: mio.clase }, ...(fijoAlEje ? { fijoAlEje: true as const } : {}) } };
      if (r.union === 'fija') nueva({ tipo: 'fija', ...base });
      else if (r.union === 'corredera') {
        // F17 (D-151): el pistón en su cilindro. La pieza de la mano es el extremo `b`: el recorrido es lo que se desliza ella respecto de la puesta.
        const [camisa, embolo] = r.deslizaEn === 'mano' ? [mio, suyo] : [suyo, mio];
        const corridoM = embolo.posicion.clone().sub(camisa.posicion).dot(camisa.eje);
        const recorrido = recorridoEnCamisa(camisa.largoM, embolo.largoM, corridoM, r.deslizaEn === 'mano' ? 'a' : 'b');
        nueva({ tipo: 'corredera', ...base, ancla: vecR4(camisa.posicion), eje: camisa.eje.toArray().map(r6) as Vec3, ...(recorrido ? { recorrido } : {}) });
      } else {
        const agujero = r.giraEn === 'mano' ? mio : suyo;
        nueva({ tipo: 'bisagra', ...base, ancla: vecR4(agujero.posicion), eje: agujero.eje.toArray().map(r6) as Vec3 });
      }
    }
    if (trabaria.has(otra.uid) || seRozan(grafo, def, pieza, otra)) continue;
    const comunes = compartenBotones(mias, suyas);
    if (comunes) {
      agarrados.push(...comunes.centros);
      nueva({ tipo: 'fija', a: { pieza: otra.uid, punto: comunes.suya.cara.punto }, b: { pieza: pieza.uid, punto: comunes.mia.cara.punto }, conector: { a: { id: comunes.ids[1], clase: 'boton' }, b: { id: comunes.ids[0], clase: 'boton' } } });
    }
  }
  return { uniones, agarrados };
}

/** F19 (D-177): las que nacen fijas al eje que las atraviesa: el collarín y la brida de una caja armada. */
export const naceFijaAlEje = (def: BuscarDef, tipo: string): boolean => !!def(tipo)?.collarin || tipo === TIPO_BRIDA_CHICA;

/**
 * F19 (D-177): dos vecinas en el mismo eje, y al menos una es un engranaje, un collarín o una brida. Se tocan por la cara, pero cada una gira por su lado: fijas por sus botones trabarían la
 * caja. Un engranaje se fija a su eje, no a la viga de al lado.
 */
function seRozan(grafo: GrafoVehiculo, def: BuscarDef, a: PiezaColocada, b: PiezaColocada): boolean {
  const deEje = (p: PiezaColocada) => def(p.tipo)?.acople?.clase === 'engranaje' || naceFijaAlEje(def, p.tipo);
  if (!deEje(a) && !deEje(b)) return false;
  const [ca, cb] = [conectoresPuestos(def(a.tipo)!, a), conectoresPuestos(def(b.tipo)!, b)];
  return grafo.piezas.some((e) => {
    const d = e.uid !== a.uid && e.uid !== b.uid && def(e.tipo)?.conectores?.some((c) => c.clase === 'eje') ? def(e.tipo) : undefined;
    if (!d) return false;
    const eje = conectoresPuestos(d, e);
    return parejasPasantes(ca, eje).length > 0 && parejasPasantes(cb, eje).length > 0;
  });
}

const seMueve = (r: ReturnType<typeof parejaDeConectores>): boolean => r.encaja && r.union !== 'fija';

/** Esas piezas y todas las que están fijas a ellas. */
function cuerpoDe(grafo: Pick<GrafoVehiculo, 'uniones'>, uids: Iterable<Uid>): Set<Uid> {
  const r = new Set(uids);
  for (let antes = -1; antes !== r.size; ) {
    antes = r.size;
    for (const u of grafo.uniones) if (u.tipo === 'fija' && r.has(u.a.pieza) !== r.has(u.b.pieza)) r.add(u.a.pieza).add(u.b.pieza);
  }
  return r;
}

/** Las piezas que se mueven respecto de `pieza` por una sola unión (bisagra, corredera o rótula) entre su cuerpo y el de ella. */
function queGiranContra(grafo: Pick<GrafoVehiculo, 'uniones'>, pieza: Uid): Set<Uid> {
  const suyo = cuerpoDe(grafo, [pieza]);
  const alOtroLado = grafo.uniones.filter((u) => u.tipo === 'bisagra' || u.tipo === 'corredera' || u.tipo === 'rotula').flatMap((u) => (suyo.has(u.a.pieza) === suyo.has(u.b.pieza) ? [] : suyo.has(u.a.pieza) ? [u.b.pieza] : [u.a.pieza]));
  const r = cuerpoDe(grafo, alOtroLado);
  for (const x of suyo) r.delete(x);
  return r;
}

function compartenBotones(mias: ConectoresPuestos, suyas: ConectoresPuestos): { mia: CaraPuesta; suya: CaraPuesta; ids: [string, string]; centros: Vector3[] } | null {
  for (const mia of mias.caras)
    for (const suya of suyas.caras) {
      const b = botonesQueAgarran(mia, suya);
      if (b.length) return { mia, suya, ids: [b[0]!.a, b[0]!.b], centros: b.map((x) => x.centro) };
    }
  return null;
}

function cerrar(grafo: GrafoVehiculo, def: BuscarDef, mano: PiezaEnLaMano, pieza: PiezaColocada, objetivo: { pieza: Uid; punto: string }, ignorar: ReadonlySet<Uid>): CandidataMano {
  const otra = conQueChoca(grafo, def, pieza, ignorar);
  const { uniones, agarrados } = unionesDeConectores(grafo, def, pieza, objetivo.pieza);
  const base = { pieza, uniones, controles: controlesDe(pieza, mano.def.categoria), objetivo, agarrados, engrane: null };
  if (otra) return { ...base, valida: false, motivo: 'choca con otra pieza', noEncaja: { encaja: false, codigo: 'choca', motivo: 'choca con otra pieza', con: otra } };
  return { ...base, ...conEngranes(grafo, def, { pieza, uniones }), valida: true, noEncaja: null };
}

/** F17 (D-153): la candidata con la unión `engranaje` de cada engranaje chico que toca, detrás de las suyas: todo entra en el mismo paso de Deshacer. */
export function conEngranes<C extends Pick<Candidata, 'pieza' | 'uniones'>>(grafo: GrafoVehiculo, def: BuscarDef, c: C): C & { engrane: Engrane | null } {
  const engranes = engranesDe(grafo, def, c.pieza);
  const uniones = [...c.uniones];
  for (const u of unionesDeEngrane(grafo, def, c.pieza, engranes)) uniones.push({ uid: nuevoUid({ ...grafo, uniones: [...grafo.uniones, ...uniones] }, 'u'), ...u });
  return { ...c, uniones, engrane: engranes[0] ?? null };
}

/** F17 (D-151): la pose de una pieza que cierra un lazo (una biela entre la muñequilla y el bulón), en el marco del vehículo. */
export interface PoseDeLazo {
  posicion: Vector3;
  giro: Quaternion;
  /** Piezas con las que no cuenta como choque: el pistón va dentro del bloque. */
  ignorar?: readonly Uid[];
  /** Lo que se corre para que cierre. */
  mueve?: LoQueSeMueve;
}

/**
 * F17 (D-151): dónde va la pieza en la mano para cerrar el lazo que empieza en este sitio; un `NoEncaja` si no puede (la medida que lo arregla va en su motivo); null si aquí
 * no hay lazo que cerrar y la pieza encaja como siempre. Pura: se llama en cada movimiento del dedo.
 */
export type CerrarLazo = (grafo: GrafoVehiculo, def: BuscarDef, mano: PiezaEnLaMano, sitio: SitioConector) => PoseDeLazo | NoEncaja<'lazo'> | null;

let cerrarLazo: CerrarLazo | null = null;
/** Quién cierra los lazos (el bloque MOTOR). Con la pose que da, la pieza se une por todos los conectores que coinciden, en un solo paso. null la quita. */
export function fijarCerrarLazo(f: CerrarLazo | null): void {
  cerrarLazo = f;
}

export interface OpcionesConector {
  /** Cómo lleva el jugador la pieza (giros de 90° con «Eje» de Más). */
  base: Quaternion;
  /** Giro sobre el eje del conector, en grados. */
  giroGrados: number;
  /** Cuánto se corrió a lo largo del eje con las flechas, en m desde el centro; null: donde quepa. */
  deslizM: number | null;
  /** De la pieza hacia la cámara: a igualdad, la varilla sale hacia el jugador. */
  haciaCamara: Vector3;
}

/** Hasta dónde se puede correr a lo largo del eje sin salirse del agujero, en m. */
export function recorridoM(s: Pick<SitioConector, 'mano' | 'puesta'>): number {
  return Math.max(0, Math.abs(s.puesta.largoM - s.mano.largoM) / 2);
}

/**
 * La pieza en un conector. Una varilla o un eje entra centrado en el agujero; si así choca, corrido hasta que su punta quede a ras del otro lado. Una pieza con
 * agujero entra en la varilla donde apunta el dedo (a pasos de 0,025 m) o en el hueco libre más cercano.
 */
export function candidataEnConector(grafo: GrafoVehiculo, def: BuscarDef, mano: PiezaEnLaMano, s: SitioConector, o: OpcionesConector): CandidataMano {
  const eje = s.puesta.eje;
  const mio = new Vector3(...s.mano.eje).applyQuaternion(o.base);
  const q0 = new Quaternion().setFromUnitVectors(mio, eje.clone().multiplyScalar(mio.dot(eje) < 0 ? -1 : 1)).multiply(o.base);
  const q = alinearSobreEje(q0, eje, guiaDe(s.mano.eje).applyQuaternion(q0), s.puesta.guia, o.giroGrados);
  const tope = recorridoM(s);
  // F19 (D-177): una brida chica pone sus tornillos hacia afuera del eje: por ahí se une con lo que sigue.
  const alReves = q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI));
  const girada = (t: number) => (mano.tipo === TIPO_BRIDA_CHICA && t * new Vector3(...s.mano.eje).applyQuaternion(q).dot(eje) < 0 ? alReves : q);
  const en = (t: number) => piezaNueva(grafo, mano, s.puesta.posicion.clone().addScaledVector(eje, t).sub(new Vector3(...s.mano.posicion).applyQuaternion(girada(t))), girada(t));
  const objetivo = { pieza: s.puesta.pieza, punto: s.puesta.punto };
  if (!s.resultado.encaja) {
    const pieza = en(0);
    return { pieza, uniones: [], controles: [], objetivo, valida: false, motivo: s.resultado.motivo, noEncaja: s.resultado, agarrados: [], engrane: null };
  }
  const lazo = cerrarLazo?.(grafo, def, mano, s) ?? null;
  if (lazo && 'encaja' in lazo) return { pieza: en(0), uniones: [], controles: [], objetivo, valida: false, motivo: lazo.motivo, noEncaja: lazo, agarrados: [], engrane: null };
  if (lazo) {
    const c = cerrar(conLoMovido(grafo, lazo.mueve), def, mano, piezaNueva(grafo, mano, lazo.posicion, lazo.giro), objetivo, new Set(lazo.ignorar));
    return lazo.mueve ? { ...c, mueve: lazo.mueve } : c;
  }
  const acotar = (t: number) => Math.min(tope, Math.max(-tope, t));
  let tramos: number[];
  if (o.deslizM !== null) tramos = [acotar(o.deslizM)];
  else if (recibe(s.mano)) {
    const paso = PASO_CUADRICULA_FINO_M;
    const desde = Math.round(acotar(s.tramoM) / paso) * paso;
    tramos = [acotar(desde)];
    for (let k = 1; k * paso <= 2 * tope + 1e-9; k++) for (const t of [desde + k * paso, desde - k * paso]) if (Math.abs(t) <= tope + 1e-9) tramos.push(t);
  } else {
    const lado = eje.dot(o.haciaCamara) < 0 ? -1 : 1;
    tramos = [0, lado * tope, -lado * tope];
  }
  for (const t of tramos) {
    const pieza = en(t);
    if (!conQueChoca(grafo, def, pieza)) return cerrar(grafo, def, mano, pieza, objetivo, new Set());
  }
  return cerrar(grafo, def, mano, en(tramos[0]!), objetivo, new Set());
}

/** La cara de la pieza en la mano que va contra una cara de normal `n`: la que ya mira hacia allá. null si por ahí no tiene botones (un costado curvo). */
export function caraDeLaMano(mano: PiezaEnLaMano, n: Vector3, base: Quaternion): CaraPlana | null {
  const contra = n.clone().negate();
  const puntos = puntosUnionCon(mano.def, mano.tipo, mano.extras)
    .filter((p) => p.tipos.includes('fija') && !p.id.startsWith('agujero-'))
    .map((p) => ({ id: p.id, hacia: new Vector3(...p.normal).applyQuaternion(base) }))
    .sort((a, b) => Math.round((b.hacia.dot(contra) - a.hacia.dot(contra)) * 1e3) || a.hacia.y - b.hacia.y);
  return mano.caras.find((c) => c.punto === puntos[0]?.id) ?? null;
}

/** La pieza en una celda de la cuadrícula de una cara puesta. null si no agarraría ningún botón. */
export function candidataEnCelda(grafo: GrafoVehiculo, def: BuscarDef, mano: PiezaEnLaMano, mia: CaraPlana, cara: CaraPuesta, celda: Celda, base: Quaternion, giroGrados: number): CandidataMano | null {
  const q = giroSobreCara(mia, cara, base, giroGrados);
  const pieza = piezaNueva(grafo, mano, posicionEnCelda(mia, q, cara, celda), q);
  const puesta = grafo.piezas.find((x) => x.uid === cara.pieza);
  const dp = puesta && def(puesta.tipo);
  // Como en la superficie: la caja de una pieza tallada no es su forma, y la nueva se apoya en su cara de verdad, por fuera.
  const ignorar = new Set(puesta && dp && (puesta.malla || esculpidaDe(dp, puesta)) ? [puesta.uid] : []);
  const c = cerrar(grafo, def, mano, pieza, { pieza: cara.pieza, punto: cara.cara.punto }, ignorar);
  return c.uniones.some((u) => u.tipo === 'fija' && u.a.pieza === cara.pieza) ? c : null;
}
