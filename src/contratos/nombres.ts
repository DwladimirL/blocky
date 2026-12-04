// Nombres de pieza (F5, D-38): el nombre es del jugador y es lo que ve el texto de la lógica; la lógica guarda siempre el `uid`.
// Funciones puras y sin dependencias de ejecución: las usan `vehiculo` (que las reexporta), `logica` y la lectura de planos.
import type { DefinicionPieza } from './catalogo';
import type { Uid } from './comunes';
import type { GrafoVehiculo } from './vehiculo';

/** Largo máximo de un nombre de pieza (después de quitar espacios de los extremos). */
export const LARGO_MAX_NOMBRE_PIEZA = 24;

/**
 * La forma en que se comparan dos nombres: sin espacios en los extremos, con los espacios del medio juntos, en minúsculas.
 * «Aleta  1» y «aleta 1» son el mismo nombre; un nombre repetido en el vehículo se descarta al leer el plano.
 */
export function normalizarNombre(nombre: string): string {
  return nombre.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** ¿Es un nombre que se puede guardar? Texto, no vacío tras quitar espacios, de hasta `LARGO_MAX_NOMBRE_PIEZA` caracteres y sin caracteres de control. */
export function nombrePiezaBienFormado(x: unknown): x is string {
  if (typeof x !== 'string') return false;
  const t = x.trim();
  if (t.length === 0 || t.length > LARGO_MAX_NOMBRE_PIEZA) return false;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c < 32 || c === 127) return false;
  }
  return true;
}

type BuscarDefinicion = (tipo: string) => DefinicionPieza | undefined;

/**
 * El nombre de todas las piezas del vehículo, por `uid`. Un nombre propio bien formado y no repetido se respeta (si dos piezas llevan el mismo, gana la primera de
 * `piezas`); una pieza sin nombre propio recibe `<nombre del tipo> <n>`, con `n` su lugar (desde 1) entre las piezas de su mismo tipo en `piezas`, de modo
 * que darle nombre a una pieza no renombra a las demás. Si ese nombre ya lo usa otra pieza, `n` sube hasta el primero libre. Un tipo que ya no está en el catálogo
 * usa el id del tipo como nombre del tipo.
 */
export function nombresDePiezas(grafo: GrafoVehiculo, def: BuscarDefinicion): Map<Uid, string> {
  const nombres = new Map<Uid, string>();
  const usados = new Set<string>();
  for (const p of grafo.piezas) {
    if (!nombrePiezaBienFormado(p.nombre)) continue;
    const norm = normalizarNombre(p.nombre);
    if (usados.has(norm)) continue;
    usados.add(norm);
    nombres.set(p.uid, p.nombre.trim());
  }
  const lugarPorTipo = new Map<string, number>();
  for (const p of grafo.piezas) {
    const lugar = (lugarPorTipo.get(p.tipo) ?? 0) + 1;
    lugarPorTipo.set(p.tipo, lugar);
    if (nombres.has(p.uid)) continue;
    const base = def(p.tipo)?.nombre ?? p.tipo;
    let n = lugar;
    while (usados.has(normalizarNombre(`${base} ${n}`))) n++;
    const nombre = `${base} ${n}`;
    usados.add(normalizarNombre(nombre));
    nombres.set(p.uid, nombre);
  }
  return nombres;
}

/** El nombre de la pieza `uid`: el que le dio el jugador o el estable por defecto (`<nombre del tipo> <n>`). Si el `uid` no está en el vehículo, devuelve el propio `uid`. */
export function nombrePieza(grafo: GrafoVehiculo, uid: Uid, def: BuscarDefinicion): string {
  return nombresDePiezas(grafo, def).get(uid) ?? uid;
}

/** El `uid` de la pieza que se llama así (se compara con `normalizarNombre`), o `undefined` si ninguna. Es lo que usa el texto para citar piezas. */
export function uidDePiezaPorNombre(grafo: GrafoVehiculo, nombre: string, def: BuscarDefinicion): Uid | undefined {
  const buscado = normalizarNombre(nombre);
  for (const [uid, n] of nombresDePiezas(grafo, def)) if (normalizarNombre(n) === buscado) return uid;
  return undefined;
}
