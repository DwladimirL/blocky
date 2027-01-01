// Nodo `simetria` (F10, D-92, BL-P8 `Simetria.md` v1): espejo en el plano central del vehículo (X = 0) y «Duplicar volteado».
// Puro: cada función recibe un grafo y devuelve el grafo nuevo; no toca el modelo. Quien llama lo aplica con `ModeloVehiculo.aplicarCambio`,
// así la operación y su reflejo son UN solo paso de deshacer.
//
// La transformación es una sola para colocar, mover y dibujar: `poseEspejada` del contrato (posición −x, Euler (a, −b, −c)) y la marca `espejada`
// alternada; la forma (parámetros, esculpido, rueda) se copia tal cual, porque la marca refleja el marco local (X local con signo cambiado).
// Así la copia es exactamente M · (la original), con M = diag(−1, 1, 1).
//
// Reglas locales (documentadas para el cierre):
// - Un punto de unión de una pieza `espejada` está donde `aplicarEspejadaLocal` lo pone (X local con signo cambiado). `puntosConEspejo` lo mide así;
//   `puntosEnVehiculo` de `src/vehiculo/geometria.ts` todavía no mira la marca (pedido en la entrega).
// - El `eje` de una unión es un vector del marco del vehículo: el de una corredera es una dirección (se refleja como un vector, M·e); el de una bisagra,
//   una rótula o un acople es un eje de giro (pseudovector: −M·e), así el mismo ángulo, las mismas rpm, el reposo y el activo dan el movimiento en espejo.
// - Las piezas con sentido de giro (`reflejoPorDefecto` = `giro`) no cambian sus datos: su giro en espejo lo da la pose reflejada (la física de
//   ruedas mide su eje con el sentido que empuja hacia +Z) y, en las que giran sobre un eje propio, la regla de la marca para la física (pedida al cierre).
import { girosConSusPiezas, type ExtremoGiro } from '../contratos/transmision';
import { bridaDe, bridasPuestas } from './conectores/cadena';
import type { DefinicionPieza } from '../contratos/catalogo';
import { reflejoPorDefecto } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { motivoNoVolteado } from '../contratos/seleccion';
import type { AsignacionControl, Cable, Esculpido, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { espejarVec3, nombrePieza, poseEspejada, problemasGemelas, PUNTO_LIBRE } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaOrientada, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { idDeBoton } from '../catalogo/conectores';
import type { ExtremoConector } from '../contratos/conectores';
import type { Referencia, RelacionPosicion } from '../contratos/relaciones';
import { estadoDeRelaciones } from '../relaciones/resolver';
import { sumarRelaciones } from '../vehiculo/copiar-relaciones';
import { conQueChoca, tipoUnionPara } from './candidata';
import { botonPuesto, conectoresPuestos } from './conectores/puestos';
import { esculpidoActual } from './esculpir';
import { grupoDe } from './grupo';

/** Una pieza cruza el plano X = 0 si su caja entra más que esto del otro lado, en m (tocar el plano con una cara no cuenta). */
export const MARGEN_PLANO_M = 0.01;
/** Distancia máxima para decir que un punto de unión es el reflejo de otro, en m. */
export const TOLERANCIA_PUNTO_M = 0.02;

const redondear = (x: number) => {
  const r = Math.round(x * 10000) / 10000;
  return r === 0 ? 0 : r;
};
const redondearVec = (v: Vec3): Vec3 => [redondear(v[0]), redondear(v[1]), redondear(v[2])];

export interface ResultadoSimetria {
  ok: boolean;
  /** El grafo nuevo (si `ok`), o el de partida. */
  grafo: GrafoVehiculo;
  /** Por qué no se hizo nada (BL-P8: si la copia chocaría, no se aplica ninguna de las dos y se dice dónde). */
  motivo?: string;
  avisos: string[];
  /** Las piezas creadas o reflejadas del otro lado (en Volteado, las copias, en el orden de las originales). */
  piezas: Uid[];
  /** Las elegidas que no se copiaron y por qué (cruzan el plano o ya tienen gemela). */
  saltadas: { uid: Uid; motivo: string }[];
  /** Las piezas reflejadas con sentido de giro (`reflejo: giro`): la copia gira al revés para empujar hacia el mismo lado. */
  conGiro: Uid[];
}

// — Medidas —

/** ¿Cruza la pieza el plano X = 0 (por su caja orientada, más que `MARGEN_PLANO_M`)? Una pieza así no tiene otro lado: se refleja en sí misma. */
export function cruzaPlanoCentral(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p) return false;
  if (!d) return Math.abs(p.posicion[0]) < 1e-6;
  const c = cajaOrientada(d, p);
  const ext = c.mitad[0] * Math.abs(c.ejes[0].x) + c.mitad[1] * Math.abs(c.ejes[1].x) + c.mitad[2] * Math.abs(c.ejes[2].x);
  return c.centro.x - ext < -MARGEN_PLANO_M && c.centro.x + ext > MARGEN_PLANO_M;
}

/** Los puntos de unión de una pieza en el marco del vehículo, con la marca `espejada` aplicada (X local con signo cambiado). */
export function puntosConEspejo(d: DefinicionPieza, p: PiezaColocada): { id: string; posicion: Vec3; normal: Vec3 }[] {
  if (!p.espejada) return puntosEnVehiculo(d, p).map((x) => ({ id: x.id, posicion: v3(x.posicion), normal: v3(x.normal) }));
  // La pieza espejada es M · (la misma sin marca en la pose reflejada): se miden los puntos de esa y se reflejan.
  const pose = poseEspejada(p);
  const sinMarca: PiezaColocada = { ...p, posicion: pose.posicion, rotacion: pose.rotacion };
  delete sinMarca.espejada;
  return puntosEnVehiculo(d, sinMarca).map((x) => ({ id: x.id, posicion: espejarVec3(v3(x.posicion)), normal: espejarVec3(v3(x.normal)) }));
}

/**
 * La pieza del otro lado: su gemela; la misma si cruza el plano; si no, una del mismo tipo justo en el reflejo de su centro (un chasis de bloques
 * armado simétrico a mano, sin gemelas); null si no tiene.
 */
export function parejaDe(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Uid | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return null;
  if (p.gemela && grafo.piezas.some((x) => x.uid === p.gemela)) return p.gemela;
  if (cruzaPlanoCentral(grafo, def, uid)) return uid;
  const reflejo = espejarVec3(p.posicion);
  const otra = grafo.piezas.find((q) => q.uid !== uid && q.tipo === p.tipo && Math.hypot(q.posicion[0] - reflejo[0], q.posicion[1] - reflejo[1], q.posicion[2] - reflejo[2]) < TOLERANCIA_PUNTO_M);
  return otra?.uid ?? null;
}

/** El id del punto de `destino` que está donde el reflejo del punto `punto` de `origen` (null si ninguno a menos de `TOLERANCIA_PUNTO_M`). */
function puntoReflejado(gOrigen: GrafoVehiculo, gDestino: GrafoVehiculo, def: BuscarDef, origen: Uid, punto: string, destino: Uid): string | null {
  const po = gOrigen.piezas.find((x) => x.uid === origen);
  const pd = gDestino.piezas.find((x) => x.uid === destino);
  const dO = po && def(po.tipo);
  const dD = pd && def(pd.tipo);
  if (!po || !pd || !dO || !dD) return null;
  const pt = puntosConEspejo(dO, po).find((x) => x.id === punto);
  if (!pt) return null;
  const buscado = espejarVec3(pt.posicion);
  let mejor: string | null = null;
  let dist = TOLERANCIA_PUNTO_M;
  for (const q of puntosConEspejo(dD, pd)) {
    const dd = Math.hypot(q.posicion[0] - buscado[0], q.posicion[1] - buscado[1], q.posicion[2] - buscado[2]);
    if (dd <= dist) (dist = dd), (mejor = q.id);
  }
  return mejor;
}

/** El conector de `destino` que está donde el reflejo del conector `c` de `origen` (F16, D-138), de su misma clase; null si no hay uno ahí. */
function conectorReflejado(gOrigen: GrafoVehiculo, gDestino: GrafoVehiculo, def: BuscarDef, origen: Uid, c: ExtremoConector, destino: Uid): ExtremoConector | null {
  const lugares = (g: GrafoVehiculo, uid: Uid): { id: string; en: Vec3 }[] => {
    const p = g.piezas.find((x) => x.uid === uid);
    const d = p && def(p.tipo);
    if (!p || !d) return [];
    const { pasantes, caras } = conectoresPuestos(d, p);
    if (c.clase !== 'boton') return pasantes.filter((x) => x.clase === c.clase).map((x) => ({ id: x.id, en: v3(x.posicion) }));
    return caras.flatMap((x) => x.cara.lugares.map((i) => ({ id: idDeBoton(x.cara, i), en: v3(botonPuesto(x, i)) })));
  };
  const suyo = lugares(gOrigen, origen).find((x) => x.id === c.id);
  if (!suyo) return null;
  const buscado = espejarVec3(suyo.en);
  const otro = lugares(gDestino, destino).find((x) => Math.hypot(x.en[0] - buscado[0], x.en[1] - buscado[1], x.en[2] - buscado[2]) <= TOLERANCIA_PUNTO_M);
  return otro ? { id: otro.id, clase: c.clase } : null;
}

/** El eje de una unión reflejado: dirección (corredera) o eje de giro (el resto, pseudovector). */
export function ejeReflejado(tipo: Union['tipo'], e: Vec3): Vec3 {
  const m = espejarVec3(e);
  return tipo === 'corredera' ? m : redondearVec([-m[0], -m[1], -m[2]]);
}

/** Las gemelas rotas se quitan (el modo espejo sigue sin ellas y la marca desaparece). Devuelve el mismo grafo, cambiado en sitio. */
export function limpiarGemelas(g: GrafoVehiculo): GrafoVehiculo {
  const rotas = new Set(problemasGemelas(g).map((x) => x.pieza));
  for (const p of g.piezas) if (rotas.has(p.uid)) delete p.gemela;
  return g;
}

/** Copia los campos de forma y ajuste de `p` sobre `q` (la gemela), con la pose reflejada. No toca uid, nombre, soldadura ni gemela. */
function reflejarSobre(p: PiezaColocada, q: PiezaColocada): void {
  const pose = poseEspejada(p);
  q.posicion = redondearVec(pose.posicion);
  q.rotacion = redondearVec(pose.rotacion);
  if (pose.espejada) q.espejada = true;
  else delete q.espejada;
  q.enGrilla = p.enGrilla;
  // BL-T11-NUCLEO2: también la malla (F11). Se copia tal cual, como el esculpido: la marca `espejada` (alternada por `poseEspejada`) refleja la X local,
  // así la gemela queda reflejada en X = 0 con su forma moldeada y los mismos ids (lo que supone el espejo de las operaciones, `operarConEspejo`).
  for (const k of ['parametros', 'esculpido', 'malla', 'rasgos', 'material', 'motor', 'actuador', 'rueda', 'escape', 'medidas', 'color', 'acabado', 'pasos', 'motorPropio'] as const) {
    if (p[k] === undefined) delete q[k];
    else (q as unknown as Record<string, unknown>)[k] = structuredClone(p[k]);
  }
}

const claveUnion = (u: Pick<Union, 'a' | 'b'>) => [`${u.a.pieza}|${u.a.punto}`, `${u.b.pieza}|${u.b.punto}`].sort().join('~');

/**
 * Refleja las uniones de `origen` (en `gOrigen`) sobre `gDestino`: cada extremo en una pieza de `mapa` pasa a su pareja con el mismo punto; uno en otra
 * pieza pasa a su pareja (`parejaDe`), con el punto que queda en el reflejo. Las que no tienen otro lado no se reflejan (se cuentan).
 */
function reflejarUniones(gOrigen: GrafoVehiculo, gDestino: GrafoVehiculo, def: BuscarDef, uniones: readonly Union[], mapa: ReadonlyMap<Uid, Uid>): { nuevas: Union[]; sinOtroLado: number; copiaDe: Map<Uid, Uid> } {
  const nuevas: Union[] = [];
  const copiaDe = new Map<Uid, Uid>();
  let sinOtroLado = 0;
  const yaHay = new Set(gDestino.uniones.map(claveUnion));
  const extremo = (e: Union['a']): Union['a'] | null => {
    const directo = mapa.get(e.pieza);
    if (directo) return { ...e, pieza: directo, ...(e.normal ? { normal: espejarVec3(e.normal) } : {}) };
    const otra = parejaDe(gOrigen, def, e.pieza);
    if (!otra || !gDestino.piezas.some((x) => x.uid === otra)) return null;
    // F10 (cierre de la tanda 5): un extremo en un punto libre (D-90) queda libre en la pareja; el `ancla` de la unión se refleja abajo.
    if (e.punto === PUNTO_LIBRE) return { ...e, pieza: otra, ...(e.normal ? { normal: espejarVec3(e.normal) } : {}) };
    // El punto que queda en el reflejo (en una gemela, el mismo id; en la misma pieza o en una armada a mano, el que está ahí).
    const punto = puntoReflejado(gOrigen, gDestino, def, e.pieza, e.punto, otra);
    if (punto === null) return null;
    return { ...e, pieza: otra, punto, ...(e.normal ? { normal: espejarVec3(e.normal) } : {}) };
  };
  for (const u of uniones) {
    const a = extremo(u.a);
    const b = extremo(u.b);
    if (!a || !b) {
      sinOtroLado++;
      continue;
    }
    const nu: Union = { ...structuredClone(u), uid: nuevoUid(gDestino, 'u'), a, b };
    if (u.ancla) nu.ancla = redondearVec(espejarVec3(u.ancla));
    if (u.eje) nu.eje = ejeReflejado(u.tipo, u.eje);
    if (u.conector) {
      // En la copia es el mismo conector; en una pieza que cruza el plano o en una pareja puesta a mano, el que queda del otro lado. Sin uno ahí, la unión se
      // refleja igual y solo olvida cómo se armó.
      const ca = conectorReflejado(gOrigen, gDestino, def, u.a.pieza, u.conector.a, a.pieza);
      const cb = conectorReflejado(gOrigen, gDestino, def, u.b.pieza, u.conector.b, b.pieza);
      if (ca && cb) nu.conector = { a: ca, b: cb };
      else delete nu.conector;
    }
    const k = claveUnion(nu);
    if (yaHay.has(k)) continue;
    yaHay.add(k);
    gDestino.uniones.push(nu);
    nuevas.push(nu);
    copiaDe.set(u.uid, nu.uid);
  }
  return { nuevas, sinOtroLado, copiaDe };
}

/**
 * F22 (D-193): lo tocado, visto en el espejo. Está en el marco de su pieza, y la copia lleva ese marco con la X al revés. El sentido de un eje se guarda siempre igual (su primera coordenada,
 * positiva): `voltea` dice si al reflejarlo hubo que darle la vuelta.
 */
function referenciaReflejada(r: Referencia): { ref: Referencia; voltea: boolean } {
  const ref: Referencia = { ...structuredClone(r), puntoMm: espejarVec3(r.puntoMm) };
  if (!r.direccion) return { ref, voltea: false };
  const d = espejarVec3(r.direccion);
  const voltea = r.clase !== 'cara' && Math.abs(r.direccion[0]) > 1e-4;
  ref.direccion = voltea ? (d.map((x) => -x || 0) as Vec3) : d;
  return { ref, voltea };
}
/** La misma relación entre dos copias reflejadas. */
export function relacionReflejada(r: RelacionPosicion): RelacionPosicion {
  const [a, b] = [referenciaReflejada(r.a), referenciaReflejada(r.b)];
  return { ...r, a: a.ref, b: b.ref, sentido: a.voltea === b.voltea ? r.sentido : r.sentido === 1 ? -1 : 1 };
}

/** F19 (D-173): los giros de las originales, entre las copias: cada punta va a la brida que quedó en su reflejo. Uno hacia una pieza sin otro lado no se refleja. */
function reflejarGiros(gOrigen: GrafoVehiculo, g: GrafoVehiculo, def: BuscarDef, mapa: ReadonlyMap<Uid, Uid>): void {
  const punta = (e: ExtremoGiro): ExtremoGiro | null => {
    const pieza = mapa.get(e.pieza) ?? parejaDe(gOrigen, def, e.pieza);
    const suya = bridaDe(def, gOrigen.piezas.find((p) => p.uid === e.pieza), e.brida);
    if (!pieza) return null;
    // Una rueda solo tiene su eje.
    if (!suya) return { pieza, brida: e.brida };
    const buscado = suya.posicion.clone().setX(-suya.posicion.x);
    const p = g.piezas.find((x) => x.uid === pieza);
    const otra = p && bridasPuestas(def, p).find((b) => b.posicion.distanceTo(buscado) <= TOLERANCIA_PUNTO_M);
    return otra ? { pieza, brida: otra.brida } : null;
  };
  const usadas = new Set((g.giros ?? []).flatMap((x) => [x.a, x.b]).map((e) => `${e.pieza}/${e.brida}`));
  for (const x of gOrigen.giros ?? []) {
    if (!mapa.has(x.a.pieza) && !mapa.has(x.b.pieza)) continue;
    const [a, b] = [punta(x.a), punta(x.b)];
    if (!a || !b || [a, b].some((e) => usadas.has(`${e.pieza}/${e.brida}`))) continue;
    g.giros = [...(g.giros ?? []), { ...x, uid: nuevoUid(g, 'g'), a, b }];
  }
}

/** Cables y controles de las originales, para las copias (un cable a una pieza sin copia va a su pareja, si la tiene). */
function reflejarCablesYControles(gOrigen: GrafoVehiculo, g: GrafoVehiculo, def: BuscarDef, mapa: ReadonlyMap<Uid, Uid>): void {
  const otroLado = (uid: Uid) => mapa.get(uid) ?? parejaDe(gOrigen, def, uid);
  const claves = new Set(g.cables.map((c) => `${c.desde}>${c.hasta}`));
  for (const c of gOrigen.cables) {
    if (!mapa.has(c.desde) && !mapa.has(c.hasta)) continue;
    const desde = otroLado(c.desde);
    const hasta = otroLado(c.hasta);
    if (!desde || !hasta || desde === hasta || claves.has(`${desde}>${hasta}`)) continue;
    claves.add(`${desde}>${hasta}`);
    const nuevo: Cable = { uid: nuevoUid(g, 'c'), desde, hasta };
    g.cables.push(nuevo);
  }
  const controles = new Set(g.controles.map((c) => `${c.pieza}|${c.accion}`));
  for (const c of gOrigen.controles) {
    const n = mapa.get(c.pieza);
    if (!n || controles.has(`${n}|${c.accion}`)) continue;
    const a: AsignacionControl = { ...c, pieza: n };
    g.controles.push(a);
  }
}

/**
 * Uniones fijas por contacto de las piezas de `nuevas` con las demás (como `unionesPorContacto` de `grupo.ts`, pero con los puntos de las espejadas en su
 * lugar): un punto fijo libre frente a otro punto fijo libre, a menos de `TOLERANCIA_PUNTO_M` y con normales opuestas. Así las dos mitades de un vehículo
 * volteado quedan unidas en el plano. Las añade a `g` y las devuelve.
 */
function unirPorContacto(g: GrafoVehiculo, def: BuscarDef, nuevas: ReadonlySet<Uid>): Union[] {
  const usados = new Set(g.uniones.flatMap((u) => [`${u.a.pieza}|${u.a.punto}`, `${u.b.pieza}|${u.b.punto}`]));
  const puntosFijos = (p: PiezaColocada) => {
    const d = def(p.tipo);
    if (!d || tipoUnionPara(d.categoria) !== 'fija') return [];
    const tipos = new Map(d.puntosUnion.map((x) => [x.id, x.tipos]));
    return puntosConEspejo(d, p).filter((x) => (tipos.get(x.id) ?? ['fija']).includes('fija') && !usados.has(`${p.uid}|${x.id}`));
  };
  const r: Union[] = [];
  for (const p of g.piezas) {
    if (!nuevas.has(p.uid)) continue;
    for (const mio of puntosFijos(p)) {
      for (const q of g.piezas) {
        if (q.uid === p.uid || (nuevas.has(q.uid) && q.uid < p.uid)) continue;
        const suyo = puntosFijos(q).find(
          (x) => Math.hypot(x.posicion[0] - mio.posicion[0], x.posicion[1] - mio.posicion[1], x.posicion[2] - mio.posicion[2]) <= TOLERANCIA_PUNTO_M && x.normal[0] * mio.normal[0] + x.normal[1] * mio.normal[1] + x.normal[2] * mio.normal[2] < -0.9,
        );
        if (!suyo) continue;
        const u: Union = { uid: nuevoUid(g, 'u'), tipo: 'fija', a: { pieza: q.uid, punto: suyo.id }, b: { pieza: p.uid, punto: mio.id } };
        g.uniones.push(u);
        r.push(u);
        usados.add(`${p.uid}|${mio.id}`).add(`${q.uid}|${suyo.id}`);
        break;
      }
    }
  }
  return r;
}

// — Duplicar volteado —

/**
 * «Duplicar volteado» (D-92, BL-P8 SM5/SM6): copia reflejada en X = 0 de lo elegido (una pieza, lo unido, varias o todo el vehículo), con sus grupos
 * soldados, sus uniones de adentro, sus cables y controles; cada copia queda atada como gemela de su original. Se salta lo que cruza el plano y lo que
 * ya tiene gemela; si nada queda, no se hace (con el motivo de `motivoNoVolteado`). Las uniones con piezas de afuera se reflejan hacia su pareja (la
 * gemela, o la misma si cruza el plano, en el punto reflejado). Si una copia chocaría con algo, no se hace nada y el motivo dice con qué.
 */
export function duplicarVolteado(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): ResultadoSimetria {
  const nada = (motivo: string, saltadas: ResultadoSimetria['saltadas'] = []): ResultadoSimetria => ({ ok: false, grafo, motivo, avisos: [], piezas: [], saltadas, conGiro: [] });
  const grupo = grupoDe(grafo, uids);
  if (!grupo.length) return nada(motivoNoVolteado(grafo, uids) ?? 'Elige qué voltear.');
  const saltadas: ResultadoSimetria['saltadas'] = [];
  const copiar: Uid[] = [];
  for (const uid of grupo) {
    const p = grafo.piezas.find((x) => x.uid === uid)!;
    if (cruzaPlanoCentral(grafo, def, uid)) saltadas.push({ uid, motivo: 'cruza el plano X = 0' });
    else if (p.gemela && grafo.piezas.some((x) => x.uid === p.gemela)) saltadas.push({ uid, motivo: 'ya tiene su gemela del otro lado' });
    else copiar.push(uid);
  }
  if (!copiar.length) {
    const nombre = nombrePieza(grafo, grupo[0]!, def);
    if (saltadas.every((s) => s.motivo.startsWith('cruza'))) {
      return nada(grupo.length === 1 ? `Volteado no se puede: ${nombre} cruza el plano X = 0.` : motivoNoVolteado(grafo, grupo, (u) => cruzaPlanoCentral(grafo, def, u)) ?? 'Cruza el plano central (X = 0): no tiene otro lado.', saltadas);
    }
    return nada(grupo.length === 1 ? `Volteado no se puede: ${nombre} ya tiene su gemela del otro lado.` : 'Volteado no se puede: lo elegido cruza el plano o ya tiene su gemela.', saltadas);
  }
  const r = reflejarConjunto(grafo, grafo, def, copiar, 'Volteado');
  if (!r.ok) return { ...r, saltadas };
  const cruzan = saltadas.filter((s) => s.motivo.startsWith('cruza')).length;
  const conGemela = saltadas.length - cruzan;
  if (cruzan) r.avisos.unshift(cruzan === 1 ? `${nombrePieza(grafo, saltadas.find((s) => s.motivo.startsWith('cruza'))!.uid, def)} cruza el plano: no se copia.` : `${cruzan} piezas cruzan el plano: no se copian.`);
  if (conGemela) r.avisos.push(conGemela === 1 ? '1 pieza ya tenía su gemela: no se copia.' : `${conGemela} piezas ya tenían su gemela: no se copian.`);
  r.avisos.unshift('Duplicado volteado en X = 0.');
  return { ...r, saltadas };
}

/**
 * BL-T11-DEUDA (`Simetria.md` SM6): la comprobación previa de «Duplicar volteado», para apagar el botón antes de tocarlo. Es la misma de `duplicarVolteado`
 * (no se repite: se le pregunta a ella sin aplicar nada): null si se puede, o el motivo (cruza X = 0, ya tiene gemela, la copia chocaría con…).
 */
export function motivoSinVolteado(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): string | null {
  const r = duplicarVolteado(grafo, def, uids);
  return r.ok ? null : (r.motivo ?? 'Volteado no se puede aquí.');
}

/**
 * Crea en `g` (copia de `base`) la gemela reflejada de cada pieza de `uids` (que no la tienen y no cruzan el plano), con sus uniones, cables, controles y
 * soldaduras. `gOrigen` es el grafo del que se leen las uniones (el mismo `base`, o el de después de colocar).
 */
function reflejarConjunto(base: GrafoVehiculo, gOrigen: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], titulo: string): ResultadoSimetria {
  const g = structuredClone(base);
  const mapa = new Map<Uid, Uid>();
  const soldaduras = new Map<string, string>();
  const conGiro: Uid[] = [];
  for (const uid of uids) {
    const p = gOrigen.piezas.find((x) => x.uid === uid)!;
    const nuevo = nuevoUid(g, p.tipo === 'bloque' ? 'b' : p.tipo.slice(0, 1));
    mapa.set(uid, nuevo);
    const copia: PiezaColocada = { ...structuredClone(p), uid: nuevo };
    reflejarSobre(p, copia);
    delete copia.nombre;
    copia.gemela = uid;
    if (p.soldadura) {
      if (!soldaduras.has(p.soldadura)) soldaduras.set(p.soldadura, nuevoUid(g, 's'));
      copia.soldadura = soldaduras.get(p.soldadura)!;
    }
    g.piezas.push(copia);
    g.piezas.find((x) => x.uid === uid)!.gemela = nuevo;
    const d = def(p.tipo);
    if (d && reflejoPorDefecto(d) === 'giro') conGiro.push(nuevo);
  }
  const copias = new Set(mapa.values());
  for (const c of copias) {
    const p = g.piezas.find((x) => x.uid === c)!;
    const otra = conQueChoca(g, def, p, new Set([...copias].filter((x) => x !== c && !mapa.has(x))));
    if (otra) {
      const deQuien = [...mapa].find(([, v]) => v === c)![0];
      return {
        ok: false,
        grafo: base,
        motivo: `${titulo} no se puede: la copia de ${nombrePieza(gOrigen, deQuien, def)} chocaría con ${copias.has(otra) ? 'otra copia' : nombrePieza(g, otra, def)}.`,
        avisos: [],
        piezas: [],
        saltadas: [],
        conGiro: [],
      };
    }
  }
  const tocan = gOrigen.uniones.filter((u) => mapa.has(u.a.pieza) || mapa.has(u.b.pieza));
  const { nuevas: reflejadas, sinOtroLado, copiaDe } = reflejarUniones(gOrigen, g, def, tocan, mapa);
  const relaciones = sumarRelaciones(g.relaciones, gOrigen.relaciones?.filter((r) => mapa.has(r.a.pieza) && mapa.has(r.b.pieza)).map(relacionReflejada), mapa, copiaDe);
  if (relaciones.relaciones) g.relaciones = relaciones.relaciones;
  const nuevas = [...reflejadas, ...unirPorContacto(g, def, copias)];
  reflejarGiros(gOrigen, g, def, mapa);
  reflejarCablesYControles(gOrigen, g, def, mapa);
  const avisos: string[] = [];
  if (sinOtroLado) avisos.push(sinOtroLado === 1 ? '1 unión va a una pieza sin otro lado: la copia no la lleva.' : `${sinOtroLado} uniones van a piezas sin otro lado: la copia no las lleva.`);
  if (relaciones.sobran) avisos.push(`${relaciones.sobran} relación(es) no caben en el vehículo: la copia va sin ellas.`);
  const conAfuera = nuevas.some((u) => copias.has(u.a.pieza) !== copias.has(u.b.pieza));
  if (g.piezas.length > copias.size * 2 && !conAfuera && gOrigen.uniones.some((u) => mapa.has(u.a.pieza) !== mapa.has(u.b.pieza))) avisos.push('La copia quedó suelta: no se une a nada del resto.');
  return { ok: true, grafo: g, avisos, piezas: uids.map((u) => mapa.get(u)!), saltadas: [], conGiro };
}

// — Espejo en vivo —

/** Los campos que, si cambian, se repiten en la gemela. */
const CAMPOS_ESPEJO = ['posicion', 'rotacion', 'enGrilla', 'parametros', 'esculpido', 'malla', 'rasgos', 'material', 'motor', 'actuador', 'rueda', 'escape', 'transmision', 'color', 'acabado', 'pasos', 'motorPropio'] as const;

function cambio(a: PiezaColocada, b: PiezaColocada): boolean {
  return CAMPOS_ESPEJO.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

/** ¿Coincide el marco local de la pieza con el del vehículo en X (giro solo en X), de modo que reflejar en X local es reflejar en X = 0? */
function marcoSimetrico(p: PiezaColocada): boolean {
  const cero = (g: number) => Math.abs(((g % 360) + 360) % 360) < 1e-6 || Math.abs((((g % 360) + 360) % 360) - 360) < 1e-6;
  return Math.abs(p.posicion[0]) < 1e-6 && cero(p.rotacion[1]) && cero(p.rotacion[2]);
}

/**
 * Esculpir una pieza que cruza el plano y está centrada en él la deja simétrica sobre sí misma (BL-P8: esculpir el punto 4 mueve también el 3):
 * cada punto que se movió arrastra a su reflejo en X local; uno sobre el plano (x = 0) se queda en él.
 */
function simetrizarSobreSi(despues: PiezaColocada, ea: Esculpido | null): number {
  const ed = despues.esculpido;
  if (!ea || !ed || !marcoSimetrico(despues)) return 0;
  const previo = new Map(ea.puntos.map((q) => [q.id, q.posicion]));
  const movidos = ed.puntos.filter((q) => {
    const o = previo.get(q.id);
    return o && (Math.abs(o[0] - q.posicion[0]) > 1e-9 || Math.abs(o[1] - q.posicion[1]) > 1e-9 || Math.abs(o[2] - q.posicion[2]) > 1e-9);
  });
  const ids = new Set(movidos.map((q) => q.id));
  let n = 0;
  for (const q of movidos) {
    const o = previo.get(q.id)!;
    if (Math.abs(o[0]) < 1e-6) {
      q.posicion = [0, q.posicion[1], q.posicion[2]];
      continue;
    }
    const gemelo = ea.puntos.find((x) => x.id !== q.id && Math.hypot(x.posicion[0] + o[0], x.posicion[1] - o[1], x.posicion[2] - o[2]) < 1e-6);
    if (!gemelo || ids.has(gemelo.id)) continue;
    const destino = ed.puntos.find((x) => x.id === gemelo.id);
    if (!destino) continue;
    destino.posicion = redondearVec([-q.posicion[0], q.posicion[1], q.posicion[2]]);
    n++;
  }
  return n;
}

/** El punto gemelo de un punto de una pieza que cruza el plano (`esculpir`: el aro de puntos de BL-P8 SM4), o null. */
export function puntoGemelo(p: PiezaColocada, idPunto: string): string | null {
  if (!p.esculpido || !marcoSimetrico(p)) return null;
  const q = p.esculpido.puntos.find((x) => x.id === idPunto);
  if (!q || Math.abs(q.posicion[0]) < 1e-6) return null;
  return p.esculpido.puntos.find((x) => x.id !== idPunto && Math.hypot(x.posicion[0] + q.posicion[0], x.posicion[1] - q.posicion[1], x.posicion[2] - q.posicion[2]) < 1e-6)?.id ?? null;
}

/**
 * El modo espejo en vivo (D-92, BL-P8 SM3/SM4): dado el grafo de antes y el de después de una operación del taller (colocar, mover, girar, estirar,
 * esculpir, ajustar o quitar), repite la operación reflejada del otro lado del plano X = 0 y devuelve el grafo de las dos. Quien llama aplica el
 * resultado con UN `aplicarCambio` (un paso de deshacer) en vez de `despues`.
 * - Lo que se colocó (piezas nuevas sin gemela que no cruzan el plano): se pone su gemela, atada.
 * - Lo que se movió, giró, estiró, esculpió o ajustó y tiene gemela (que no cambió también): la gemela toma la pose reflejada y la misma forma, y sus
 *   uniones son el reflejo de las de la pieza.
 * - Lo que cruza el plano y está centrado en él, al esculpirlo: cada punto movido arrastra a su reflejo.
 * - Lo que se quitó: se quita también su gemela.
 * - F22 (D-193): si al seguir a su pieza una gemela dejaría de cumplir una relación suya, manda la relación: la gemela se queda donde está y se avisa.
 * Si una gemela chocaría con algo, no se aplica ninguna de las dos (`ok: false`, el motivo dice dónde) y quien llama deja el grafo como estaba.
 */
export function aplicarEspejo(antes: GrafoVehiculo, despues: GrafoVehiculo, def: BuscarDef): ResultadoSimetria {
  const porUidAntes = new Map(antes.piezas.map((p) => [p.uid, p]));
  const porUidDespues = new Map(despues.piezas.map((p) => [p.uid, p]));
  let g = structuredClone(despues);
  const avisos: string[] = [];
  const tocadas: Uid[] = [];
  let conGiro: Uid[] = [];

  // 1. Quitar: la gemela de lo quitado también se va.
  const quitadas = antes.piezas.filter((p) => !porUidDespues.has(p.uid));
  const gemelasAQuitar = quitadas.map((p) => p.gemela).filter((u): u is Uid => !!u && porUidDespues.has(u));
  if (gemelasAQuitar.length) {
    g = quitarDeGrafo(g, gemelasAQuitar);
    tocadas.push(...gemelasAQuitar);
  }

  // 2. Cambiadas con gemela: la gemela se refleja. Si las dos cambiaron (se movieron juntas), se respeta lo hecho.
  const cambiadas = despues.piezas.filter((p) => {
    const a = porUidAntes.get(p.uid);
    return a && cambio(a, p);
  });
  const cambiadasSet = new Set(cambiadas.map((p) => p.uid));
  const mapa = new Map<Uid, Uid>();
  for (const p of cambiadas) {
    const gem = p.gemela;
    if (gem && porUidDespues.has(gem) && !cambiadasSet.has(gem)) {
      reflejarSobre(p, g.piezas.find((x) => x.uid === gem)!);
      mapa.set(p.uid, gem);
    } else if (!gem && cruzaPlanoCentral(despues, def, p.uid)) {
      const enG = g.piezas.find((x) => x.uid === p.uid)!;
      if (simetrizarSobreSi(enG, esculpidoActual(antes, def, p.uid))) tocadas.push(p.uid);
    }
  }
  if (mapa.size && despues.relaciones) avisos.push(...dejarLasRelacionadas(despues, g, def, mapa));
  if (mapa.size) {
    const gemelas = new Set(mapa.values());
    for (const gem of gemelas) {
      const otra = conQueChoca(g, def, g.piezas.find((x) => x.uid === gem)!, new Set());
      if (otra) {
        const deQuien = [...mapa].find(([, v]) => v === gem)![0];
        return { ok: false, grafo: antes, motivo: `Espejo: la gemela de ${nombrePieza(despues, deQuien, def)} chocaría con ${nombrePieza(g, otra, def)}.`, avisos: [], piezas: [], saltadas: [], conGiro: [] };
      }
    }
    // Las uniones de las gemelas se rehacen como el reflejo de las de sus piezas.
    g.uniones = g.uniones.filter((u) => !gemelas.has(u.a.pieza) && !gemelas.has(u.b.pieza));
    const tocan = despues.uniones.filter((u) => mapa.has(u.a.pieza) || mapa.has(u.b.pieza));
    const { sinOtroLado } = reflejarUniones(despues, g, def, tocan, mapa);
    if (sinOtroLado) avisos.push(sinOtroLado === 1 ? 'Espejo: 1 unión va a una pieza sin otro lado; la gemela no la lleva.' : `Espejo: ${sinOtroLado} uniones van a piezas sin otro lado; la gemela no las lleva.`);
    tocadas.push(...gemelas);
  }

  // 3. Colocadas: su gemela del otro lado.
  const nuevas = despues.piezas.filter((p) => !porUidAntes.has(p.uid) && !p.gemela && !cruzaPlanoCentral(despues, def, p.uid)).map((p) => p.uid);
  if (nuevas.length) {
    const r = reflejarConjunto(g, despues, def, nuevas, 'Espejo');
    if (!r.ok) return { ...r, grafo: antes };
    g = r.grafo;
    tocadas.push(...r.piezas);
    conGiro = r.conGiro;
    avisos.push(...r.avisos);
  }

  limpiarGemelas(g);
  return { ok: true, grafo: g, avisos, piezas: tocadas, saltadas: [], conGiro };
}

/** Devuelve a su sitio las gemelas que al reflejarse rompieron una relación que cumplían, y las quita de `mapa`. Cambia `g` y `mapa`; da los avisos. */
function dejarLasRelacionadas(despues: GrafoVehiculo, g: GrafoVehiculo, def: BuscarDef, mapa: Map<Uid, Uid>): string[] {
  const avisos: string[] = [];
  const antes = estadoDeRelaciones(despues, def, despues.relaciones!);
  for (;;) {
    const gemelas = new Map([...mapa].map(([p, gem]) => [gem, p]));
    const suyas = despues.relaciones!.filter((r) => antes.get(r.id) === 'cumple' && (gemelas.has(r.a.pieza) || gemelas.has(r.b.pieza)));
    const ahora = estadoDeRelaciones(g, def, suyas);
    const rota = suyas.find((r) => ahora.get(r.id) !== 'cumple');
    if (!rota) return avisos;
    for (const uid of new Set([rota.a.pieza, rota.b.pieza])) {
      if (!gemelas.has(uid)) continue;
      mapa.delete(gemelas.get(uid)!);
      g.piezas[g.piezas.findIndex((p) => p.uid === uid)] = structuredClone(despues.piezas.find((p) => p.uid === uid)!);
      avisos.push(`Espejo: ${nombrePieza(g, uid, def)} se queda donde está. Manda su relación con ${nombrePieza(g, rota.a.pieza === uid ? rota.b.pieza : rota.a.pieza, def)}.`);
    }
  }
}

/** Quita piezas con sus uniones, cables y controles (y el ancla del banco si era una de ellas), y limpia las gemelas que quedaron solas. */
function quitarDeGrafo(grafo: GrafoVehiculo, uids: readonly Uid[]): GrafoVehiculo {
  const fuera = new Set(uids);
  const g = structuredClone(grafo);
  g.piezas = g.piezas.filter((p) => !fuera.has(p.uid));
  g.uniones = g.uniones.filter((u) => !fuera.has(u.a.pieza) && !fuera.has(u.b.pieza));
  g.cables = g.cables.filter((c) => !fuera.has(c.desde) && !fuera.has(c.hasta));
  g.controles = g.controles.filter((c) => !fuera.has(c.pieza));
  if (g.giros) {
    g.giros = girosConSusPiezas(g.giros, g.piezas);
    if (!g.giros.length) delete g.giros;
  }
  if (g.anclaBanco && fuera.has(g.anclaBanco)) delete g.anclaBanco;
  return limpiarGemelas(g);
}

/**
 * Quitar una pieza (BL-P8 `Simetria.md`: con el espejo encendido cada operación sobre una pieza con gemela se repite en la gemela; apagado, cada una
 * va sola): con `espejo`, se van las dos; sin él, solo ella, y la gemela pierde la marca de gemela (sigue reflejada). Un paso de deshacer con `aplicarCambio`.
 */
export function quitarConGemela(grafo: GrafoVehiculo, uid: Uid, espejo: boolean): { grafo: GrafoVehiculo; quitadas: Uid[] } {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return { grafo, quitadas: [] };
  const uids = espejo && p.gemela && grafo.piezas.some((x) => x.uid === p.gemela) ? [uid, p.gemela] : [uid];
  return { grafo: quitarDeGrafo(grafo, uids), quitadas: uids };
}

/** Las piezas que el espejo va a crear del otro lado para una pieza que se está colocando (el fantasma gemelo de BL-P8 SM3), o null si cruza el plano. */
export function fantasmaGemelo(grafo: GrafoVehiculo, def: BuscarDef, candidata: PiezaColocada): PiezaColocada | null {
  const g = { ...grafo, piezas: [...grafo.piezas, candidata] };
  if (cruzaPlanoCentral(g, def, candidata.uid)) return null;
  const q: PiezaColocada = { ...structuredClone(candidata), uid: `${candidata.uid}~gemela` };
  reflejarSobre(candidata, q);
  return q;
}
