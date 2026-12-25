// Nodo `mesa-detalle` (F17, D-148): el conjunto entero en la mano. Va como una pieza: una de las suyas (la base) busca dónde encajar con `ManoEncaje`, y las demás la siguen
// sin moverse entre ellas. Solo ofrece lo que otra pieza suya no tapa. Puro: calcula el vehículo nuevo y no toca el modelo.
import { Box3, Vector3 } from 'three';
import { esChica } from '../../catalogo/chicas/comunes';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { PASO_CUADRICULA_FINO_M, type Conector } from '../../contratos/conectores';
import { papelDeTipo } from '../../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';
import { pasantesDePieza } from '../../catalogo/conectores';
import type { Engrane } from '../../vehiculo/engranar';
import { cajaPieza, cajaVehiculo, defAjustada, esculpidaDe, type BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { conQueChoca, type Candidata, type ExtrasPieza } from '../candidata';
import { botonPuesto, conectoresPuestos, pasaPor, recibe, type CaraPuesta } from '../conectores/puestos';
import { conLoMovido, type CandidataMano } from '../conectores/candidatas';
import { unirConAfuera } from './afuera';
import { llevarGiro, llevarPunto, rigidaEntre } from './conjuntos';

/** El «tipo» con que un conjunto va en la mano: no está en el catálogo ni llega nunca al vehículo. */
export const TIPO_CONJUNTO = 'conjunto-en-la-mano';

/** Cuánto por fuera de una cara se mira si otra pieza la tapa, en m. */
const FUERA_M = 0.004;

interface Puesta {
  p: PiezaColocada;
  d: DefinicionPieza;
}
const puestas = (piezas: readonly PiezaColocada[], def: BuscarDef): Puesta[] => piezas.flatMap((p) => {
  const d = def(p.tipo);
  return d ? [{ p, d }] : [];
});

/** Los conectores de `una` que ninguna de `otras` tapa ni ocupa: por ahí se une el conjunto con lo de afuera. */
export function conectoresLibres(una: Puesta, otras: readonly Puesta[]): { pasantes: Conector[]; caras: CaraPuesta[] } {
  const c = conectoresPuestos(una.d, una.p);
  const cerca = otras.filter((o) => o.p.uid !== una.p.uid).map((o) => ({ ...o, c: conectoresPuestos(o.d, o.p), caja: cajaPieza(o.d, o.p).expandByScalar(-1e-3) }));
  const libres = new Set(
    c.pasantes
      .filter((x) => {
        const suyos = cerca.flatMap((o) => o.c.pasantes).filter((y) => pasaPor(x, y) || pasaPor(y, x));
        // Un agujero con algo adentro está ocupado; un eje sigue sirviendo mientras le quede un tramo libre.
        return recibe(x) ? suyos.length === 0 : suyos.reduce((s, y) => s + y.largoM, 0) <= x.largoM - PASO_CUADRICULA_FINO_M + 1e-6;
      })
      .map((x) => x.id),
  );
  const tapado = (cara: CaraPuesta, lugar: number) => {
    const q = botonPuesto(cara, lugar).addScaledVector(cara.normal, FUERA_M);
    return cerca.some((o) => o.caja.containsPoint(q));
  };
  return { pasantes: pasantesDePieza(una.d, una.p).filter((x) => libres.has(x.id)), caras: c.caras.filter((x) => x.cara.lugares.some((l) => !tapado(x, l))) };
}

/** Las piezas de un conjunto. */
export const deConjunto = (grafo: Pick<GrafoVehiculo, 'piezas'>, id: string): Set<Uid> => new Set(grafo.piezas.filter((p) => p.conjunto === id).map((p) => p.uid));

/**
 * Las piezas del conjunto por las que puede montarse, de la mejor a la peor: el bloque de motor, que es su base; después, la que tiene más abajo una cara con botones libre;
 * y al final las que solo entran por un eje o un agujero.
 */
export const basesDeConjunto = (grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, id: string): Uid[] => basesDe(grafo, def, deConjunto(grafo, id));

/** Lo mismo con cualquier grupo de piezas (F18: lo que se separa va así en la mano). */
export function basesDe(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, uids: ReadonlySet<Uid>): Uid[] {
  const suyas = puestas(grafo.piezas.filter((p) => uids.has(p.uid)), def);
  return suyas
    .flatMap((x) => {
      const libres = conectoresLibres(x, suyas);
      const abajo = libres.caras.filter((c) => c.normal.y < -0.9).sort((a, b) => b.cara.lugares.length - a.cara.lugares.length)[0];
      if (!libres.caras.length && !libres.pasantes.length) return [];
      const bloque = papelDeTipo(x.p.tipo) === 'bloque';
      return [{ uid: x.p.uid, orden: abajo ? (bloque ? 0 : 1) : libres.caras.length ? 2 : 3, alto: abajo?.centro.y ?? x.p.posicion[1], botones: abajo?.cara.lugares.length ?? 0 }];
    })
    .sort((a, b) => a.orden - b.orden || (Math.abs(a.alto - b.alto) > 1e-3 ? a.alto - b.alto : b.botones - a.botones))
    .map((x) => x.uid);
}

/** La definición con que la base va en la mano: la suya con sus medidas puestas, el nombre del conjunto y solo los conectores libres. */
export function defEnLaMano(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, id: string | ReadonlySet<Uid>, base: Uid, nombre: string): { def: DefinicionPieza; extras: ExtrasPieza } | null {
  const uids = typeof id === 'string' ? deConjunto(grafo, id) : id;
  const suyas = puestas(grafo.piezas.filter((p) => uids.has(p.uid)), def);
  const una = suyas.find((x) => x.p.uid === base);
  if (!una) return null;
  const { segunMedidas: _s, ...d } = defAjustada(una.d, una.p);
  const extras: ExtrasPieza = {};
  if (una.p.parametros) extras.parametros = una.p.parametros;
  if (una.p.esculpido) extras.esculpido = una.p.esculpido;
  // Con una escala, los conectores declarados se vuelven a estirar: en ese caso van como los da la pieza.
  const conectores = extras.parametros || extras.esculpido ? d.conectores : conectoresLibres(una, suyas).pasantes;
  return { def: { ...d, nombre, ...(conectores ? { conectores } : {}) }, extras };
}

export interface MontajeConjunto {
  ok: boolean;
  /** El vehículo con el conjunto puesto ahí, unido si `ok`. */
  grafo: GrafoVehiculo;
  /** Sus piezas donde quedarían. */
  piezas: PiezaColocada[];
  motivo: 'base' | 'choca' | null;
  /** Con quién choca. */
  con: Uid | null;
  engrane: Engrane | null;
}

const cerrada = (caja: Box3) => caja.clone().expandByScalar(0.05);

/**
 * El conjunto con su base en la pose de `mano`. Se une por cada conector que coincide con lo de afuera; si no toca ninguno, no vale (`motivo: 'base'`), salvo `suelto`: entonces
 * se une donde la base se apoya. F18: también cualquier grupo (`id` son sus piezas); con `sueloM` se deja apoyado a esa altura, sin unirse a nada.
 */
export function montarConjunto(grafo: GrafoVehiculo, def: BuscarDef, id: string | ReadonlySet<Uid>, base: Uid, mano: Pick<Candidata, 'pieza' | 'uniones' | 'objetivo'>, op: { suelto?: boolean; sueloM?: number | null } = {}): MontajeConjunto {
  const original = grafo.piezas.find((p) => p.uid === base)!;
  const m = rigidaEntre(original, mano.pieza);
  const suyas = typeof id === 'string' ? deConjunto(grafo, id) : id;
  const enSuelo = typeof op.sueloM === 'number';
  const mover = (p: PiezaColocada): PiezaColocada =>
    p.uid === base ? { ...p, posicion: [...mano.pieza.posicion], rotacion: [...mano.pieza.rotacion], enGrilla: false } : { ...p, posicion: llevarPunto(m, p.posicion), rotacion: llevarGiro(m, p.rotacion), enGrilla: false };
  let todas = grafo.piezas.map((p) => (suyas.has(p.uid) ? mover(p) : p));
  if (enSuelo) {
    // La base se apoya; si otra de las suyas baja más, sube todo el grupo lo que haga falta.
    const sube = op.sueloM! - cajaVehiculo({ ...grafo, piezas: todas.filter((p) => suyas.has(p.uid)) }, def).min.y;
    m.t.y += sube;
    todas = todas.map((p) => (suyas.has(p.uid) ? { ...p, posicion: [p.posicion[0], Math.round((p.posicion[1] + sube) * 1e4) / 1e4, p.posicion[2]] } : p));
  }
  const piezas = todas.filter((p) => suyas.has(p.uid));
  const girar = (v: Vec3) => new Vector3(...v).applyQuaternion(m.q).toArray().map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
  const adentro = grafo.uniones
    .filter((u) => suyas.has(u.a.pieza) === suyas.has(u.b.pieza))
    .map((u): Union => {
      if (!suyas.has(u.a.pieza)) return u;
      const punta = (e: Union['a']) => (e.normal ? { ...e, normal: girar(e.normal) } : e);
      return { ...u, a: punta(u.a), b: punta(u.b), ...(u.ancla ? { ancla: llevarPunto(m, u.ancla) } : {}), ...(u.eje ? { eje: girar(u.eje) } : {}) };
    });
  const g: GrafoVehiculo = { ...grafo, piezas: todas, uniones: adentro };
  const mal = (motivo: 'base' | 'choca', con: Uid | null = null): MontajeConjunto => ({ ok: false, grafo: g, piezas, motivo, con, engrane: null });

  const caja = cerrada(cajaVehiculo({ ...g, piezas }, def));
  const cerca = todas.filter((p) => !suyas.has(p.uid) && def(p.tipo) && caja.intersectsBox(cajaPieza(def(p.tipo)!, p)));
  const objetivo = mano.objetivo?.pieza;
  const tallada = cerca.find((p) => p.uid === objetivo && (p.malla || esculpidaDe(def(p.tipo)!, p)));
  const ignorar = new Set(tallada ? [tallada.uid] : []);
  for (const p of piezas) {
    const con = conQueChoca({ piezas: cerca }, def, p, ignorar);
    if (con) return mal('choca', con);
  }
  if (enSuelo) return { ok: true, grafo: g, piezas, motivo: null, con: null, engrane: null };
  const { uniones: nuevas, engrane } = unirConAfuera(g, def, piezas, () => cerca);
  if (!nuevas.length) {
    if (!op.suelto || !mano.uniones.length) return mal('base');
    for (const u of mano.uniones) {
      const punta = (e: Union['a']) => (e.pieza === mano.pieza.uid ? { ...e, pieza: base } : e);
      nuevas.push({ ...structuredClone(u), uid: nuevoUid({ ...g, uniones: [...adentro, ...nuevas] }, 'u'), a: punta(u.a), b: punta(u.b) });
    }
  }
  return { ok: true, grafo: { ...g, uniones: [...adentro, ...nuevas] }, piezas, motivo: null, con: null, engrane };
}

/**
 * F18 (D-164): una pieza ya puesta, en la pose de `mano`: la misma pieza con sus cables y sus controles, unida solo por lo que encontró la mano. Va por su tipo de verdad, así el encaje
 * la trata como a una nueva (la biela cierra su lazo, un engranaje engrana). `mano` se calculó contra el vehículo sin ella y sin lo `escondido` (lo de afuera de la
 * mesa), que aquí solo cuenta para no chocar.
 */
export function montarPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, mano: Candidata & Partial<Pick<CandidataMano, 'mueve' | 'engrane' | 'noEncaja'>>, escondido: readonly PiezaColocada[] = []): MontajeConjunto {
  const vieja = grafo.piezas.find((p) => p.uid === uid)!;
  const pieza: PiezaColocada = { ...vieja, posicion: [...mano.pieza.posicion], rotacion: [...mano.pieza.rotacion], enGrilla: mano.pieza.enGrilla };
  const sin: GrafoVehiculo = { ...grafo, uniones: grafo.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) };
  const base = conLoMovido(sin, mano.mueve);
  const uniones = [...base.uniones];
  const punta = (e: Union['a']) => (e.pieza === mano.pieza.uid ? { ...e, pieza: uid } : e);
  for (const u of mano.uniones) uniones.push({ ...structuredClone(u), uid: nuevoUid({ ...base, uniones }, 'u'), a: punta(u.a), b: punta(u.b) });
  const g: GrafoVehiculo = { ...base, piezas: base.piezas.map((p) => (p.uid === uid ? pieza : p)), uniones };
  const con = mano.valida ? conQueChoca({ piezas: [...escondido] }, def, pieza) : (mano.noEncaja?.con ?? null);
  const ok = mano.valida && con === null;
  return { ok, grafo: ok ? g : { ...sin, piezas: g.piezas }, piezas: [pieza], motivo: ok ? null : 'choca', con, engrane: mano.engrane ?? null };
}

/** Por qué un conjunto no va ahí y qué hacer, en palabras del jugador. */
export function textoNoVaAhi(grafo: Pick<GrafoVehiculo, 'piezas'>, id: string): string {
  const motor = grafo.piezas.some((p) => p.conjunto === id && papelDeTipo(p.tipo) === 'bloque');
  return `Aquí no: la base del ${motor ? 'motor' : 'conjunto'} no toca ningún botón. Gíralo 90°`;
}

// — Dónde se arma —

/** Cuánto se aparta del vehículo un conjunto nuevo, en m: cabe un motor largo sin tocarlo. */
const AL_LADO_M = 0.8;

/** El centro de una mesa nueva, a la altura del suelo: al lado del vehículo, o en el medio si todavía no hay nada. */
export function lugarDeMesa(grafo: GrafoVehiculo, def: BuscarDef): Vec3 {
  const caja = cajaVehiculo(grafo, def);
  if (caja.isEmpty()) return [0, 0, 0];
  const r = (x: number) => Math.round(x / PASO_CUADRICULA_FINO_M) * PASO_CUADRICULA_FINO_M;
  return [r(caja.max.x + AL_LADO_M), 0, r((caja.min.z + caja.max.z) / 2)].map((x) => Math.round(x * 1e4) / 1e4) as Vec3;
}

/** La primera pieza de una mesa, apoyada en el centro (cae sola: no hay a qué unirla). */
export function primeraEnMesa(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, lugar: Vec3, extras: ExtrasPieza = {}): PiezaColocada | null {
  const d = def(tipo);
  if (!d) return null;
  const p: PiezaColocada = { ...structuredClone(extras), uid: nuevoUid(grafo, tipo.slice(0, 1)), tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false };
  const caja = cajaPieza(d, p);
  p.posicion = [lugar[0], lugar[1] - caja.min.y, lugar[2]].map((x) => Math.round(x * 1e4) / 1e4) as Vec3;
  return p;
}

/** ¿Va esta pieza en la mesa? Las del juego chico y las de motor. */
export const vaEnLaMesa = (d: DefinicionPieza | undefined): boolean => !!d && esChica(d);
