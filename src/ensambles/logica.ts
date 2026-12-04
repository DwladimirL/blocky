// Nodo `ensambles` (D-48): la parte de la lógica que viaja con un ensamble. Puro: se prueba en Node.
// Al guardar se queda solo con las reglas que nombran piezas del ensamble (o ninguna) y que llegan a una salida de adentro;
// al montar, la copia cita las piezas nuevas (uids traducidos) y sus bloques toman ids que no chocan con los del destino.
import type { Uid } from '../contratos/comunes';
import type { BloqueLogica, LogicaVehiculo } from '../contratos/logica';
import { esSalida, LARGO_MAX_ID_BLOQUE, logicaBienFormada, MAX_MODOS } from '../contratos/logica';
import { normalizarNombre } from '../contratos/nombres';

/** La pieza que nombra un bloque (sensor de posición, mover un actuador, mandar a una pieza), o undefined. */
export function piezaDeBloque(b: BloqueLogica): Uid | undefined {
  const p = (b.parametros as { pieza?: unknown }).pieza;
  return typeof p === 'string' && p ? p : undefined;
}

/**
 * La lógica que viaja con las piezas `uids`: cada salida que solo nombra piezas de adentro, con todo lo que la alimenta (si algo de eso nombra
 * una pieza de afuera, esa salida se queda). Los modos van todos si queda algún bloque que los usa. `null` si no queda ninguna salida.
 */
export function logicaDeEnsamble(logica: LogicaVehiculo | undefined, uids: ReadonlySet<Uid>): LogicaVehiculo | null {
  if (!logica) return null;
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  // ¿Se puede llevar este bloque? Solo si no nombra una pieza de afuera y todo lo que lo alimenta tampoco.
  const memo = new Map<string, boolean>();
  const sirve = (id: string, camino: Set<string>): boolean => {
    if (id === '') return true;
    if (memo.has(id)) return memo.get(id)!;
    const b = porId.get(id);
    if (!b || camino.has(id)) return false;
    camino.add(id);
    const p = piezaDeBloque(b);
    const ok = (p === undefined || uids.has(p)) && b.entradas.every((e) => sirve(e, camino));
    camino.delete(id);
    memo.set(id, ok);
    return ok;
  };
  const llevar = new Set<string>();
  const sumar = (id: string) => {
    if (id === '' || llevar.has(id)) return;
    llevar.add(id);
    for (const e of porId.get(id)?.entradas ?? []) sumar(e);
  };
  for (const b of logica.bloques) {
    if (!esSalida(b)) continue;
    const p = piezaDeBloque(b);
    // Una salida sin pieza (cambiar de modo) viaja solo si algo de su regla nombra una pieza de adentro: si no, es del vehículo, no del ensamble.
    if (p === undefined && !nombraAdentro(b.id, porId, uids)) continue;
    if (sirve(b.id, new Set())) sumar(b.id);
  }
  if (!llevar.size) return null;
  const bloques = logica.bloques.filter((b) => llevar.has(b.id)).map((b) => structuredClone(b));
  const usaModos = bloques.some((b) => b.tipo === 'modo-es' || b.tipo === 'cambiar-modo');
  return { modos: usaModos ? [...logica.modos] : [], bloques };
}

function nombraAdentro(id: string, porId: ReadonlyMap<string, BloqueLogica>, uids: ReadonlySet<Uid>, visto = new Set<string>()): boolean {
  if (!id || visto.has(id)) return false;
  visto.add(id);
  const b = porId.get(id);
  if (!b) return false;
  const p = piezaDeBloque(b);
  if (p !== undefined && uids.has(p)) return true;
  return b.entradas.some((e) => nombraAdentro(e, porId, uids, visto));
}

/** Un id de bloque libre a partir de `base`, sin pasar del largo máximo. */
function idLibre(base: string, usados: Set<string>): string {
  const limpio = base.slice(0, LARGO_MAX_ID_BLOQUE);
  if (!usados.has(limpio)) return limpio;
  for (let n = 2; ; n++) {
    const suf = `.${n}`;
    const id = `${base.slice(0, LARGO_MAX_ID_BLOQUE - suf.length)}${suf}`;
    if (!usados.has(id)) return id;
  }
}

/**
 * Suma la lógica de un ensamble a la del destino: las piezas citadas pasan por `mapa` (uid del ensamble → uid nuevo), los bloques que chocan
 * de id toman otro y sus entradas lo siguen, y los modos nuevos se suman detrás de los del destino. Falla (con motivo) si pasaría de `MAX_MODOS`
 * o si el resultado no queda bien armado.
 */
export function sumarLogica(destino: LogicaVehiculo | undefined, deEnsamble: LogicaVehiculo | undefined, mapa: ReadonlyMap<Uid, Uid>): { ok: true; logica: LogicaVehiculo | undefined } | { ok: false; motivo: string } {
  if (!deEnsamble || !deEnsamble.bloques.length) return { ok: true, logica: destino ? structuredClone(destino) : undefined };
  const base: LogicaVehiculo = destino ? structuredClone(destino) : { modos: [], bloques: [] };
  const modos = [...base.modos];
  for (const m of deEnsamble.modos) if (!modos.some((x) => normalizarNombre(x) === normalizarNombre(m))) modos.push(m);
  if (modos.length > MAX_MODOS) return { ok: false, motivo: `la lógica tendría ${modos.length} modos y el tope es ${MAX_MODOS}: quita modos antes de montarlo` };
  const usados = new Set(base.bloques.map((b) => b.id));
  const ids = new Map<string, string>();
  for (const b of deEnsamble.bloques) {
    const id = idLibre(b.id, usados);
    usados.add(id);
    ids.set(b.id, id);
  }
  const nuevos = deEnsamble.bloques.map((b) => {
    const c = structuredClone(b);
    c.id = ids.get(b.id)!;
    c.entradas = c.entradas.map((e) => (e === '' ? '' : (ids.get(e) ?? '')));
    const p = piezaDeBloque(c);
    if (p !== undefined) (c.parametros as { pieza?: Uid }).pieza = mapa.get(p) ?? p;
    return c;
  });
  const logica: LogicaVehiculo = { modos, bloques: [...base.bloques, ...nuevos] };
  if (!logicaBienFormada(logica)) return { ok: false, motivo: 'la lógica del ensamble no se pudo sumar a la del destino' };
  return { ok: true, logica };
}
