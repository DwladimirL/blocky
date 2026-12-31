// Nodo `pasos-pieza` (F23, D-199): cambiar la lista de pasos. Cada función devuelve una lista nueva, bien armada, o por qué no; nunca toca la que recibe ni rehace la malla (eso es `rehacerPasos`,
// que dice si cabe). Puro.
import type { OperacionPaso, PasoPieza } from '../../../contratos/pasos';
import { MAX_PASOS_POR_PIEZA, pasosConCotasQueValen, problemaDePaso, rasgosDePasos } from '../../../contratos/pasos';
import type { Rasgo } from '../../../contratos/rasgos';
import { cambiarRasgo, encimaDe, type CambioRasgo } from '../rasgos/rehacer';
import { referenciasDe } from './rehacer';

/** `otro`: el paso que lo impide, para nombrarlo. */
export type ResultadoLista = { ok: true; lista: PasoPieza[] } | { ok: false; motivo: string; otro?: string };

export const MOTIVOS_LISTA = {
  noEsta: 'ese paso no está',
  muchos: `una pieza lleva hasta ${MAX_PASOS_POR_PIEZA} pasos`,
  primero: 'es la forma de la pieza: los demás pasos salen de él',
  repetido: 'otro paso lo repite',
  dependeDe: 'usa lo que hizo otro paso: tiene que ir después de él',
  loUsan: 'otro paso usa lo que hizo este: tiene que ir antes que él',
  tipo: 'un paso no cambia de tipo',
} as const;

const no = (motivo: string, otro?: string): ResultadoLista => ({ ok: false, motivo, ...(otro !== undefined ? { otro } : {}) });
const haceLaPieza = (p: PasoPieza | undefined): boolean => p?.tipo === 'girar' && p.como === undefined;

/** La lista, si todos sus pasos valen, sin las medidas que perdieron su parte. */
function revisada(lista: PasoPieza[]): ResultadoLista {
  if (lista.length > MAX_PASOS_POR_PIEZA) return no(MOTIVOS_LISTA.muchos);
  for (const [i, p] of lista.entries()) {
    if (i > 0 && haceLaPieza(p)) return no(MOTIVOS_LISTA.primero, p.id);
    const mal = problemaDePaso(p, lista.slice(0, i));
    if (mal) return no(`el paso ${mal}`, p.id);
  }
  return { ok: true, lista: [...pasosConCotasQueValen(lista).lista] };
}

/** Un id libre para un paso nuevo (o para el dibujo de ese paso). Pura. */
export function idDePasoLibre(lista: readonly PasoPieza[]): string {
  let k = 1;
  for (const p of lista) {
    const m = /^[a-z](\d{1,9})$/.exec(p.id);
    if (m) k = Math.max(k, Number(m[1]) + 1);
  }
  return `p${k}`;
}

/** De qué pasos anteriores depende cada uno: el que repite, los que hicieron las caras o los bordes que usa y el dibujo en cuyo piso está. Pura. */
export function dependencias(lista: readonly PasoPieza[]): Map<string, Set<string>> {
  const out = new Map(lista.map((p) => [p.id, new Set<string>()]));
  const antes = new Set<string>();
  const rasgos = rasgosDePasos(lista);
  for (const p of lista) {
    const suyas = [p.tipo === 'repetir' ? p.que : undefined, p.tipo === 'dibujo' ? p.de : undefined, ...referenciasDe(p).map((r) => r.de)];
    for (const d of suyas) if (d !== undefined && antes.has(d)) out.get(p.id)!.add(d);
    antes.add(p.id);
    // Los de su piso que van después.
    if (p.tipo === 'dibujo') for (const x of encimaDe(rasgos, p.id)) if (!antes.has(x)) out.get(x)!.add(p.id);
  }
  return out;
}

/** Lo que se le cambia a un paso: en un dibujo, su forma, su sitio o su hondo; en los demás, cualquiera de sus campos (`undefined` lo quita). */
export type CambioPaso = CambioRasgo | Record<string, unknown>;

/** Cambia un paso. Al mover un dibujo o cambiarle el hondo, los que están en su piso se van con él. Pura. */
export function cambiarPaso(lista: readonly PasoPieza[], id: string, cambio: CambioPaso): ResultadoLista {
  const p = lista.find((x) => x.id === id);
  if (!p) return no(MOTIVOS_LISTA.noEsta);
  if (p.tipo === 'dibujo') return ponerDibujos(lista, cambiarRasgo(rasgosDePasos(lista), id, cambio as CambioRasgo));
  const { id: _id, tipo, apagado: _apagado, ...campos } = cambio as Record<string, unknown>;
  if (tipo !== undefined && tipo !== p.tipo) return no(MOTIVOS_LISTA.tipo);
  const nuevo = Object.fromEntries(Object.entries({ ...p, ...campos }).filter(([, v]) => v !== undefined)) as unknown as PasoPieza;
  return revisada(lista.map((x) => (x === p ? nuevo : x)));
}

/** Pone al día los dibujos de la lista con los del mismo id: lo que devuelve quien resuelve sus medidas. Pura. */
export function ponerDibujos(lista: readonly PasoPieza[], rasgos: readonly Rasgo[]): ResultadoLista {
  const porId = new Map(rasgos.map((r) => [r.id, r]));
  return revisada(lista.map((p) => (p.tipo === 'dibujo' && porId.has(p.id) ? { ...p, rasgo: porId.get(p.id)! } : p)));
}

/** Apaga un paso (la pieza se hace sin él, y los que dependen de él quedan perdidos) o lo enciende. Pura. */
export function apagarPaso(lista: readonly PasoPieza[], id: string, apagar = true): ResultadoLista {
  const p = lista.find((x) => x.id === id);
  if (!p) return no(MOTIVOS_LISTA.noEsta);
  if (apagar && haceLaPieza(p)) return no(MOTIVOS_LISTA.primero);
  const { apagado: _antes, ...encendido } = p;
  const nuevo = (apagar ? { ...encendido, apagado: true } : encendido) as PasoPieza;
  return revisada(lista.map((x) => (x === p ? nuevo : x)));
}

/** Quita un paso. Los que usaban lo que hizo quedan perdidos hasta que vuelva; si otro lo repite, no se quita y se nombra. Sin pasos, la lista vuelve vacía y la pieza es su forma de partida. Pura. */
export function quitarPaso(lista: readonly PasoPieza[], id: string): ResultadoLista {
  const p = lista.find((x) => x.id === id);
  if (!p) return no(MOTIVOS_LISTA.noEsta);
  if (haceLaPieza(p) && lista.length > 1) return no(MOTIVOS_LISTA.primero);
  const repite = lista.find((x) => x.tipo === 'repetir' && x.que === id);
  if (repite) return no(MOTIVOS_LISTA.repetido, repite.id);
  return revisada(lista.filter((x) => x !== p));
}

/** Mete un paso después de otro; con `null`, al principio. Pura. */
export function insertarPaso(lista: readonly PasoPieza[], paso: PasoPieza, tras: string | null): ResultadoLista {
  const i = tras === null ? 0 : lista.findIndex((x) => x.id === tras) + 1;
  if (tras !== null && i === 0) return no(MOTIVOS_LISTA.noEsta);
  return revisada([...lista.slice(0, i), paso, ...lista.slice(i)]);
}

/** Lleva un paso al lugar `a` de la lista (0 es el primero). Si pasa por delante de uno del que depende, o deja atrás a uno que depende de él, no se mueve y se nombra ese otro. Pura. */
export function moverPaso(lista: readonly PasoPieza[], id: string, a: number): ResultadoLista {
  const p = lista.find((x) => x.id === id);
  if (!p) return no(MOTIVOS_LISTA.noEsta);
  const nueva = lista.filter((x) => x !== p);
  nueva.splice(Math.max(0, Math.min(nueva.length, a)), 0, p);
  if (nueva.every((x, i) => x === lista[i])) return { ok: true, lista: nueva };
  if (haceLaPieza(p) || haceLaPieza(lista[0]) && nueva[0] !== lista[0]) return no(MOTIVOS_LISTA.primero, haceLaPieza(p) ? undefined : lista[0]!.id);
  const deps = dependencias(lista);
  const lugar = nueva.indexOf(p);
  const antes = nueva.slice(lugar + 1).findLast((x) => deps.get(id)!.has(x.id));
  if (antes) return no(MOTIVOS_LISTA.dependeDe, antes.id);
  const despues = nueva.slice(0, lugar).find((x) => deps.get(x.id)!.has(id));
  if (despues) return no(MOTIVOS_LISTA.loUsan, despues.id);
  return revisada(nueva);
}

/** Un paso nuevo a partir de su operación, con un id libre. En un dibujo, el del rasgo es el mismo. Pura. */
export function pasoNuevo(lista: readonly PasoPieza[], operacion: OperacionPaso): PasoPieza {
  const id = idDePasoLibre(lista);
  return (operacion.tipo === 'dibujo' ? { id, ...operacion, rasgo: { ...operacion.rasgo, id } } : { id, ...operacion }) as PasoPieza;
}

