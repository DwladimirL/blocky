// Nodo `separar-piezas` (F18, D-164): qué se va al jalar lo elegido y qué se queda. Puro: calcula sobre el grafo y no toca el modelo ni la pantalla. El gesto y la mano los lleva
// `src/editor/taller/separar.ts`.
import type { Uid } from '../contratos/comunes';
import { conLoSoldado, UMBRAL_SEPARAR_PX } from '../contratos/seleccion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { masaPiezaKg } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';
import { partesUnidas } from '../vehiculo/unido';
import { conjuntoExacto } from './mesa/conjuntos';

/** El id del interruptor «Solo esta» en la barra. No está en el contrato de acciones porque no hace nada: es un estado que se elige antes de jalar. */
export const SOLO_ESTA = 'soloEsta';

export interface OpcionesSeparar {
  /** El conjunto abierto en la mesa: adentro se separa pieza por pieza y solo se mira lo suyo. */
  mesa?: string | null;
  /** «Solo esta»: lo que cuelga de lo elegido no va con ello; se queda en su sitio, suelto si nada más lo sostiene. */
  solo?: boolean;
}

/** Por qué va más de lo que se tocó. */
export type MotivoDeIr = 'sola' | 'soldadura' | 'conjunto' | 'tramo';

export interface LoQueSeVa {
  /** Todo lo que se va, en el orden del grafo. */
  van: Uid[];
  /** Lo elegido con su soldadura y, desde afuera, su conjunto: va siempre junto. */
  juntas: Uid[];
  /** Lo que quedaría desprendido sin ellas. Van con ellas o, con «Solo esta», se quedan donde están. */
  cuelgan: Uid[];
  /** Las uniones con lo que se queda, que se quitan. */
  uniones: Uid[];
  /** Los cables entre lo que se va y lo que se queda, que se conservan. */
  cables: number;
  kg: number;
  motivo: MotivoDeIr;
  /** El conjunto que va entero, o null. */
  conjunto: string | null;
  /** ¿Estaba unido a algo que se queda? Sin eso no hay nada que separar: solo se mueve. */
  unida: boolean;
}

export function masaKgDe(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, uids: Iterable<Uid>): number {
  const cuales = new Set(uids);
  return grafo.piezas.reduce((s, p) => {
    const d = cuales.has(p.uid) ? def(p.tipo) : undefined;
    return d ? s + masaPiezaKg(d, p) : s;
  }, 0);
}

/** Qué se va al separar `elegidas`: ellas, lo que viaja con ellas y lo que sin ellas se desprende. Se queda el grupo con más masa. Null si no hay nada elegido. */
export function queSeVa(grafo: GrafoVehiculo, def: BuscarDef, elegidas: readonly Uid[], op: OpcionesSeparar = {}): LoQueSeVa | null {
  const mesa = op.mesa ?? null;
  const juntas = conLoSoldado(elegidas, grafo, mesa);
  if (!juntas.length) return null;
  const van = new Set(juntas);
  // En la mesa solo cuenta el conjunto: lo de afuera no se ve, así que no puede irse nada de ahí.
  const piezas = mesa === null ? grafo.piezas : grafo.piezas.filter((p) => p.conjunto === mesa || van.has(p.uid));
  const antes = partesUnidas({ piezas, uniones: grafo.uniones });
  const tocadas = new Set(juntas.map((u) => antes.get(u)!));
  const resto = piezas.filter((p) => !van.has(p.uid) && tocadas.has(antes.get(p.uid)!));
  // Desde afuera un conjunto va entero: sus piezas cuentan como unidas entre sí aunque lo que las une sea lo que se va.
  const comoSoldadas = mesa === null ? resto.map((p) => (p.conjunto === undefined || p.soldadura ? p : { ...p, soldadura: `conjunto:${p.conjunto}` })) : resto;
  const despues = partesUnidas({ piezas: comoSoldadas, uniones: grafo.uniones });
  const cuelgan: Uid[] = [];
  // Cada parte del vehículo se mira aparte: lo elegido puede tocar dos que no estaban unidas entre sí.
  for (const parte of tocadas) {
    const suyas = resto.filter((p) => antes.get(p.uid) === parte);
    const pedazos = new Map<number, Uid[]>();
    for (const p of suyas) pedazos.set(despues.get(p.uid)!, [...(pedazos.get(despues.get(p.uid)!) ?? []), p.uid]);
    const conMasa = [...pedazos.values()].map((uids) => ({ uids, kg: masaKgDe(grafo, def, uids) }));
    const queda = conMasa.reduce<(typeof conMasa)[number] | null>((m, x) => (m && m.kg >= x.kg - 1e-9 ? m : x), null);
    for (const x of conMasa) if (x !== queda) cuelgan.push(...x.uids);
  }
  if (!op.solo) for (const u of cuelgan) van.add(u);
  const enOrden = grafo.piezas.filter((p) => van.has(p.uid)).map((p) => p.uid);
  const cruza = (a: Uid, b: Uid) => van.has(a) !== van.has(b);
  const conjunto = mesa === null ? conjuntoExacto(grafo, juntas) : null;
  const motivo: MotivoDeIr = enOrden.length > juntas.length ? 'tramo' : conjunto !== null ? 'conjunto' : juntas.length > new Set(elegidas).size ? 'soldadura' : 'sola';
  return {
    van: enOrden,
    juntas,
    cuelgan: grafo.piezas.filter((p) => cuelgan.includes(p.uid)).map((p) => p.uid),
    uniones: grafo.uniones.filter((u) => cruza(u.a.pieza, u.b.pieza)).map((u) => u.uid),
    cables: grafo.cables.filter((c) => cruza(c.desde, c.hasta)).length,
    kg: masaKgDe(grafo, def, enOrden),
    motivo,
    conjunto,
    unida: grafo.uniones.some((u) => cruza(u.a.pieza, u.b.pieza)),
  };
}

/** Las gemelas cuyo par no va con ellas dejan de serlo, de los dos lados (D-164). Cambia `g`. */
export function soltarGemelas(g: Pick<GrafoVehiculo, 'piezas'>, van: ReadonlySet<Uid>): void {
  const partidas = new Set<Uid>();
  for (const p of g.piezas) if (p.gemela !== undefined && van.has(p.uid) !== van.has(p.gemela)) partidas.add(p.uid).add(p.gemela);
  for (const p of g.piezas) if (partidas.has(p.uid)) delete p.gemela;
}

/** ¿Pasó el puntero el umbral desde donde empezó a jalar? */
export const pasoElUmbral = (dx: number, dy: number, dedo: boolean): boolean => Math.hypot(dx, dy) >= UMBRAL_SEPARAR_PX[dedo ? 'dedo' : 'raton'];

// — Lo que se lee en la placa —

const kilos = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
export const textoKg = (kg: number): string => `${kilos.format(kg)} kg`;
export const textoPiezas = (n: number): string => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

export interface PalabrasDeSeparar {
  /** El nombre de una pieza como la ve el jugador («Bloque 5»). */
  nombreDe: (uid: Uid) => string;
  /** La pieza que se jaló. */
  tocada: Uid;
  /** El conjunto es un motor. */
  esMotor?: boolean;
  nombreConjunto?: string;
}

/** «45 kg · al jalar se van 3 piezas», junto al nombre de lo elegido. */
export function textoAlJalar(v: LoQueSeVa, elegidas: number): string {
  if (!v.unida) return '';
  if (v.van.length > elegidas) return `al jalar se van ${textoPiezas(v.van.length)}`;
  return elegidas === 1 ? 'al jalar sale sola' : 'al jalar salen juntas';
}

/** Lo que dice la placa mientras lo jalado va en la mano. */
export function textoSeVa(v: LoQueSeVa, w: PalabrasDeSeparar): string {
  const cuanto = `${v.van.length === 1 ? 'Se va' : 'Se van'} ${textoPiezas(v.van.length)} · ${textoKg(v.kg)}`;
  const notas: string[] = [];
  if (v.conjunto !== null) {
    const que = w.esMotor ? 'Se va el motor entero' : `Se va el conjunto ${w.nombreConjunto ?? ''} entero`.replace('  ', ' ');
    return `${que} · ${textoPiezas(v.van.length)} · ${textoKg(v.kg)} · para sacar solo una, ábrelo en la mesa (K)`;
  }
  const compañera = v.juntas.find((u) => u !== w.tocada);
  if (v.motivo === 'soldadura' && compañera !== undefined) {
    const otras = v.juntas.length - 2;
    notas.push(`${w.nombreDe(w.tocada)} va soldado a ${w.nombreDe(compañera)}${otras > 0 ? ` y ${otras} más` : ''}`);
  } else if (v.motivo === 'tramo') notas.push(`${v.cuelgan.length === 1 ? 'una cuelga' : `${v.cuelgan.length} cuelgan`} de ${w.nombreDe(w.tocada)}`);
  // «Solo esta»: lo que colgaba no va; se dice qué le pasa.
  if (v.cuelgan.length && v.motivo !== 'tramo') notas.push(v.cuelgan.length === 1 ? 'la que colgaba de ella queda suelta donde está' : `las ${v.cuelgan.length} que colgaban de ella quedan sueltas donde están`);
  else notas.push('el resto se queda quieto');
  if (v.cables) notas.push(v.cables === 1 ? 'su cable se conserva' : 'sus cables se conservan');
  return [cuanto, ...notas].join(' · ');
}
