// Nodo `kit-etapas` (F18, D-163): el orden en que se arma un vehículo. `proponerEtapas` lo saca del grafo de uniones, desde la base y siempre con algo unido a lo ya puesto; las
// demás funciones lo cambian (pasar una pieza de etapa, partir, juntar, nombrar) y dicen qué etapa empieza en el aire. Todo puro: cada cambio da una lista nueva, que
// `ModeloVehiculo.fijarEtapas` guarda en un paso de Deshacer.
import type { Uid } from '../contratos/comunes';
import { conjuntoDeEtapa, etapasDe, LARGO_MAX_NOMBRE_ETAPA, MAX_ETAPAS_KIT, nombreEtapaBienFormado, nombreEtapaPorDefecto, PIEZAS_POR_ETAPA, type EtapaKit } from '../contratos/kit';
import { PAPELES_MOTOR, papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { cajaPieza, type BuscarDef } from '../vehiculo/geometria';
import { nucleoUnido, partesUnidas } from '../vehiculo/unido';

/** Con más piezas que estas, las etapas crecen para que no pasen de doce (D-163). */
const PIEZAS_CON_ETAPA_CHICA = 72;
const ETAPAS_DE_UNO_GRANDE = 12;

/** De cuántas piezas es una etapa propuesta en un vehículo de `n`. Pura. */
export const piezasPorEtapa = (n: number): number => (n > PIEZAS_CON_ETAPA_CHICA ? Math.ceil(n / ETAPAS_DE_UNO_GRANDE) : PIEZAS_POR_ETAPA);

/** Las vecinas de cada pieza por sus uniones; una rota no une. Pura. */
export function vecinasDe(g: Pick<GrafoVehiculo, 'piezas' | 'uniones'>): Map<Uid, Set<Uid>> {
  const r = new Map<Uid, Set<Uid>>(g.piezas.map((p) => [p.uid, new Set<Uid>()]));
  for (const { a, b, rota } of g.uniones) {
    if (rota || a.pieza === b.pieza || !r.has(a.pieza) || !r.has(b.pieza)) continue;
    r.get(a.pieza)!.add(b.pieza);
    r.get(b.pieza)!.add(a.pieza);
  }
  return r;
}

/** Negativo si `a` va antes que `b`: el primer número distinto manda. */
const comparar = (a: readonly number[], b: readonly number[]): number => {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i < 0 ? 0 : a[i]! - b[i]!;
};
const primero = <T extends object>(lista: readonly T[], clave: (x: T) => readonly number[]): T => {
  let mejor = lista[0]!;
  let suya = clave(mejor);
  for (const x of lista.slice(1)) {
    const k = clave(x);
    if (comparar(k, suya) < 0) [mejor, suya] = [x, k];
  }
  return mejor;
};

/**
 * Las etapas que propone el juego (D-163): empieza por la base (la estructura con más uniones; en un motor, su bloque) y sigue siempre con algo unido a lo ya puesto: por papel de
 * motor, la estructura antes que lo que cuelga de ella, por cercanía a la base y de abajo arriba. Un conjunto se arma entero antes de seguir y no comparte etapa; un grupo
 * suelto empieza la suya. Pura.
 */
export function proponerEtapas(g: GrafoVehiculo, def: BuscarDef): EtapaKit[] {
  if (!g.piezas.length) return [];
  const vecinas = vecinasDe(g);
  const partes = partesUnidas(g);
  const lugar = new Map(g.piezas.map((p, i) => [p.uid, i]));
  const altura = new Map(g.piezas.map((p) => {
    const d = def(p.tipo);
    // Redondeada: un pelo de altura no decide.
    return [p.uid, Math.round((d ? cajaPieza(d, p).min.y : p.posicion[1]) * 100)];
  }));
  const papel = (p: PiezaColocada): number => {
    const x = papelDeTipo(p.tipo);
    return x ? PAPELES_MOTOR.indexOf(x) : PAPELES_MOTOR.length;
  };
  const esEstructura = (p: PiezaColocada) => def(p.tipo)?.categoria === 'estructura';
  const grupoDe = (p: PiezaColocada): string | null => p.conjunto ?? null;

  const nucleo = nucleoUnido(g, def);
  const porParte = new Map<number, PiezaColocada[]>();
  for (const p of g.piezas) porParte.set(partes.get(p.uid)!, [...(porParte.get(partes.get(p.uid)!) ?? []), p]);
  // Primero el vehículo; después lo suelto, de más a menos piezas.
  const enOrden = [...porParte].sort(([a, x], [b, y]) => Number(b === partes.get(nucleo!)) - Number(a === partes.get(nucleo!)) || y.length - x.length || a - b).map(([, ps]) => ps);

  /** Tramos seguidos de una misma parte y un mismo grupo: donde uno termina, la etapa se corta. */
  const tramos: Uid[][] = [];
  for (const piezas of enOrden) {
    const base = primero(piezas, (p) => [
      esEstructura(p) && grupoDe(p) === null ? 0 : papelDeTipo(p.tipo) === 'bloque' ? 1 : esEstructura(p) ? 2 : 3,
      -vecinas.get(p.uid)!.size,
      altura.get(p.uid)!,
      lugar.get(p.uid)!,
    ]);
    const capa = capasDesde(base.uid, vecinas);
    const clave = (p: PiezaColocada) => [papel(p), esEstructura(p) ? 0 : 1, capa.get(p.uid) ?? Infinity, altura.get(p.uid)!, lugar.get(p.uid)!];
    const quedan = new Set(piezas);
    const listas = new Set<PiezaColocada>();
    const porUid = new Map(piezas.map((p) => [p.uid, p]));
    let grupo: string | null | undefined;
    for (let sigue: PiezaColocada = base; ; ) {
      if (grupoDe(sigue) !== grupo) tramos.push([]);
      grupo = grupoDe(sigue);
      tramos.at(-1)!.push(sigue.uid);
      quedan.delete(sigue);
      listas.delete(sigue);
      for (const u of vecinas.get(sigue.uid)!) if (quedan.has(porUid.get(u)!)) listas.add(porUid.get(u)!);
      if (!quedan.size) break;
      // El conjunto empezado se termina, aunque lo que le queda se una por afuera. Fuera de uno, los conjuntos van al final: lo que cuelga de ellos los espera.
      const suyas = grupo === null ? [] : [...quedan].filter((p) => grupoDe(p) === grupo);
      const unidas = [...listas].filter((p) => !suyas.length || grupoDe(p) === grupo);
      const deAfuera = unidas.filter((p) => grupoDe(p) === null);
      const entre = unidas.length ? (deAfuera.length ? deAfuera : unidas) : suyas.length ? suyas : [...quedan];
      sigue = primero(entre, clave);
    }
  }

  const tope = piezasPorEtapa(g.piezas.length);
  const etapas: EtapaKit[] = [];
  for (const t of tramos) {
    // Parejas: siete piezas son cuatro y tres, no seis y una.
    const cuantas = Math.ceil(t.length / tope);
    for (let i = 0; i < cuantas; i++) etapas.push({ id: '', nombre: '', piezas: t.slice(Math.round((i * t.length) / cuantas), Math.round(((i + 1) * t.length) / cuantas)) });
  }
  const deUid = new Map(g.piezas.map((p) => [p.uid, p]));
  const puestas = new Set<Uid>();
  for (const e of etapas) {
    // El orden de un conjunto es el de su motor; en lo de afuera, las iguales van juntas.
    if (grupoDe(deUid.get(e.piezas[0]!)!) === null) e.piezas = igualesJuntas(e.piezas, puestas, vecinas, (u) => deUid.get(u)!.tipo, lugar);
    e.piezas.forEach((u) => puestas.add(u));
  }
  const conIds = etapas.map((e, i) => ({ ...e, id: `etapa-${i + 1}`, nombre: nombreEtapaPorDefecto(i) }));
  return numerar(etapasDe({ ...g, kit: { etapas: conIds } }));
}

/** Las piezas de una etapa con las iguales seguidas, sin que ninguna llegue antes que aquello a lo que se une. La primera de un vehículo sigue siendo la primera. */
function igualesJuntas(piezas: readonly Uid[], puestas: ReadonlySet<Uid>, vecinas: ReadonlyMap<Uid, ReadonlySet<Uid>>, tipoDe: (u: Uid) => string, lugar: ReadonlyMap<Uid, number>): Uid[] {
  const quedan = [...piezas];
  const listas = new Set(puestas);
  const r: Uid[] = [];
  while (quedan.length) {
    const unidas = quedan.filter((u) => [...vecinas.get(u)!].some((v) => listas.has(v)));
    const u = unidas.length ? primero(unidas.map((uid) => ({ uid })), (x) => [r.length && tipoDe(x.uid) === tipoDe(r.at(-1)!) ? 0 : 1, lugar.get(x.uid)!]).uid : quedan[0]!;
    r.push(u);
    listas.add(u);
    quedan.splice(quedan.indexOf(u), 1);
  }
  return r;
}

/** A cuántas uniones de la base está cada pieza. */
function capasDesde(base: Uid, vecinas: ReadonlyMap<Uid, ReadonlySet<Uid>>): Map<Uid, number> {
  const capa = new Map([[base, 0]]);
  // Un `Map` se recorre también por lo que se le suma mientras tanto.
  for (const [u, n] of capa) for (const v of vecinas.get(u)!) if (!capa.has(v)) capa.set(v, n + 1);
  return capa;
}

// — Cambiar las etapas —

const POR_DEFECTO = /^Etapa \d+$/;
/** ¿Le puso nombre alguien? Las que no, llevan siempre el número de su lugar. Pura. */
export const conNombrePropio = (e: Pick<EtapaKit, 'nombre'>): boolean => !POR_DEFECTO.test(e.nombre);
const numerar = (etapas: readonly EtapaKit[]): EtapaKit[] => etapas.map((e, i) => (conNombrePropio(e) ? { ...e } : { ...e, nombre: nombreEtapaPorDefecto(i) }));

/** Un cambio de las etapas: la lista nueva y cómo se llama su paso de Deshacer, o por qué no se puede. */
export type CambioEtapas = { ok: true; etapas: EtapaKit[]; nombre: string } | { ok: false; motivo: string };
const no = (motivo: string): CambioEtapas => ({ ok: false, motivo });
type Vehiculo = Pick<GrafoVehiculo, 'piezas' | 'conjuntos'>;

const cambio = (g: Vehiculo, etapas: readonly EtapaKit[], nombre: string): CambioEtapas => ({ ok: true, etapas: numerar(etapasDe({ ...g, kit: { etapas: etapas.filter((e) => e.piezas.length) } })), nombre });

/** «del motor», si las piezas de ese conjunto lo son; si no, por su nombre. */
function deQuien(g: Vehiculo, conjunto: string): string {
  if (g.piezas.some((p) => p.conjunto === conjunto && papelDeTipo(p.tipo) !== null)) return 'del motor';
  return `de «${g.conjuntos?.find((c) => c.id === conjunto)?.nombre ?? 'un conjunto'}»`;
}

/** Por qué una pieza de `conjunto` (null, de afuera) no puede ir en esa etapa, o null. Solo se impide mezclar un conjunto con lo de afuera (D-159). */
function noVa(g: Vehiculo, conjunto: string | null, etapa: EtapaKit): string | null {
  const suyo = conjuntoDeEtapa(g, etapa);
  if (suyo === conjunto) return null;
  return conjunto !== null ? `Es ${deQuien(g, conjunto)}: va en una etapa ${deQuien(g, conjunto)}.` : `Esa etapa es ${deQuien(g, suyo!)}: solo lleva sus piezas.`;
}
const conjuntoDe = (g: Vehiculo, uid: Uid): string | null => g.piezas.find((p) => p.uid === uid)?.conjunto ?? null;
export const etapaDePieza = (etapas: readonly EtapaKit[], uid: Uid): number => etapas.findIndex((e) => e.piezas.includes(uid));

/** Pasa la pieza a la etapa `destino`: entra al principio si va más adelante y al final si va más atrás, junto a la etapa de donde sale. Pura. */
export function llevarAEtapa(g: Vehiculo, etapas: readonly EtapaKit[], uid: Uid, destino: number): CambioEtapas {
  const de = etapaDePieza(etapas, uid);
  const a = etapas[destino];
  if (de < 0 || !a) return no('Esa etapa ya no está.');
  if (de === destino) return no('Ya está en esa etapa.');
  const motivo = noVa(g, conjuntoDe(g, uid), a);
  if (motivo) return no(motivo);
  return cambio(g, etapas.map((e, i) => (i === de ? { ...e, piezas: e.piezas.filter((u) => u !== uid) } : i === destino ? { ...e, piezas: destino > de ? [uid, ...e.piezas] : [...e.piezas, uid] } : e)), 'Pasar pieza de etapa');
}

/** Pasa la pieza a la etapa siguiente (1) o a la anterior (−1) donde puede ir: una de afuera salta las del motor. Pura. */
export function pasarDeEtapa(g: Vehiculo, etapas: readonly EtapaKit[], uid: Uid, paso: 1 | -1): CambioEtapas {
  const de = etapaDePieza(etapas, uid);
  if (de < 0) return no('Esa pieza ya no está.');
  const conjunto = conjuntoDe(g, uid);
  for (let i = de + paso; etapas[i]; i += paso) if (noVa(g, conjunto, etapas[i]!) === null) return llevarAEtapa(g, etapas, uid, i);
  const junto = etapas[de + paso];
  return no(junto ? noVa(g, conjunto, junto)! : paso > 0 ? 'Ya está en la última etapa.' : 'Ya está en la primera etapa.');
}

/** Parte la etapa después de esa pieza: lo que sigue pasa a una etapa nueva. Pura. */
export function partirEtapa(g: Vehiculo, etapas: readonly EtapaKit[], uid: Uid): CambioEtapas {
  const i = etapaDePieza(etapas, uid);
  if (i < 0) return no('Esa pieza ya no está.');
  const e = etapas[i]!;
  const corte = e.piezas.indexOf(uid) + 1;
  if (corte === e.piezas.length) return no('Es la última de su etapa: elige una de más arriba.');
  if (etapas.length >= MAX_ETAPAS_KIT) return no(`Un kit tiene hasta ${MAX_ETAPAS_KIT} etapas.`);
  const ids = new Set(etapas.map((x) => x.id));
  let n = etapas.length + 1;
  while (ids.has(`etapa-${n}`)) n++;
  const nueva: EtapaKit = { id: `etapa-${n}`, nombre: nombreEtapaPorDefecto(i + 1), piezas: e.piezas.slice(corte) };
  return cambio(g, [...etapas.slice(0, i), { ...e, piezas: e.piezas.slice(0, corte) }, nueva, ...etapas.slice(i + 1)], 'Partir etapa');
}

/** Con cuál se junta la etapa `i`: la anterior o, si no hay o es de otro conjunto, la siguiente; null si con ninguna. Pura. */
export function conQuienSeJunta(g: Vehiculo, etapas: readonly EtapaKit[], i: number): number | null {
  const e = etapas[i];
  if (!e) return null;
  const suyo = conjuntoDeEtapa(g, e);
  return [i - 1, i + 1].find((k) => etapas[k] && conjuntoDeEtapa(g, etapas[k]) === suyo) ?? null;
}

/** Junta la etapa `i` con la de al lado (`conQuienSeJunta`). Queda el nombre que alguien haya puesto, primero el de la de antes. Pura. */
export function juntarEtapas(g: Vehiculo, etapas: readonly EtapaKit[], i: number): CambioEtapas {
  const otra = conQuienSeJunta(g, etapas, i);
  if (otra === null) {
    if (etapas.length < 2) return no('Solo hay una etapa.');
    const suyo = conjuntoDeEtapa(g, etapas[i]!) ?? conjuntoDeEtapa(g, etapas[i - 1] ?? etapas[i + 1]!)!;
    return no(`Una etapa ${deQuien(g, suyo)} no se junta con piezas de afuera.`);
  }
  const [a, b] = [etapas[Math.min(i, otra)]!, etapas[Math.max(i, otra)]!];
  const nombre = conNombrePropio(a) || !conNombrePropio(b) ? a.nombre : b.nombre;
  return cambio(g, etapas.flatMap((e) => (e === a ? [{ ...a, nombre, piezas: [...a.piezas, ...b.piezas] }] : e === b ? [] : [e])), 'Juntar etapas');
}

/** El nombre de la etapa `i`; vacío, vuelve a su número. Pura. */
export function nombrarEtapa(g: Vehiculo, etapas: readonly EtapaKit[], i: number, texto: string): CambioEtapas {
  const nombre = texto.replace(/\s+/g, ' ').trim() || nombreEtapaPorDefecto(i);
  if (!etapas[i]) return no('Esa etapa ya no está.');
  if (!nombreEtapaBienFormado(nombre)) return no(`Ese nombre no se puede usar: hasta ${LARGO_MAX_NOMBRE_ETAPA} letras, en una línea.`);
  return cambio(g, etapas.map((e, k) => (k === i ? { ...e, nombre } : e)), 'Nombrar etapa');
}

// — Lo que empieza en el aire —

/** Las piezas de una etapa que al ponerse no tocan nada de lo puesto, y en qué etapa se unen (índices desde 0). */
export interface EnElAire {
  piezas: Uid[];
  seUnenEn: number;
}

/**
 * Las piezas de la etapa `i` que empiezan en el aire, o null. No lo están las que llegan con vecina, ni el trozo con que empieza el vehículo (el más grande de su etapa; con empate
 * no hay uno), ni un grupo suelto que nunca se une a lo demás. Pura.
 */
export function enElAire(g: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, etapas: readonly EtapaKit[], i: number): EnElAire | null {
  const e = etapas[i];
  if (!e) return null;
  const vecinas = vecinasDe(g);
  const partes = partesUnidas({ piezas: g.piezas.map(({ soldadura: _, ...p }) => p), uniones: g.uniones });
  const etapaDe = new Map(etapas.flatMap((x, k) => x.piezas.map((u) => [u, k] as const)));
  const empezadas = new Set(etapas.slice(0, i).flatMap((x) => x.piezas.map((u) => partes.get(u)!)));

  const trozos: { piezas: Uid[]; parte: number; toca: boolean; luego: number | null }[] = [];
  const vistas = new Set<Uid>();
  for (const u of e.piezas) {
    if (vistas.has(u)) continue;
    const trozo = new Set([u]);
    let toca = false;
    let luego: number | null = null;
    for (const x of trozo) {
      for (const v of vecinas.get(x) ?? []) {
        const suya = etapaDe.get(v)!;
        if (suya === i) trozo.add(v);
        else if (suya < i) toca = true;
        else luego = Math.min(luego ?? suya, suya);
      }
    }
    trozo.forEach((x) => vistas.add(x));
    trozos.push({ piezas: [...trozo], parte: partes.get(u)!, toca, luego });
  }
  const faltan = trozos.filter((t) => {
    if (t.toca || t.luego === null) return false;
    if (empezadas.has(t.parte)) return true;
    // Aquí empieza esta parte: el trozo más grande hace de base.
    return trozos.some((o) => o !== t && o.parte === t.parte && o.piezas.length >= t.piezas.length);
  });
  if (!faltan.length) return null;
  const piezas = new Set(faltan.flatMap((t) => t.piezas));
  return { piezas: e.piezas.filter((u) => piezas.has(u)), seUnenEn: Math.max(...faltan.map((t) => t.luego!)) };
}
