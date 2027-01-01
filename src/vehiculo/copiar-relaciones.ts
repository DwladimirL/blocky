// Nodo `relaciones-posicion` (F22, D-193): las relaciones en una copia. Lo tocado (`Referencia`) está en el marco de su pieza, así que mover o girar la copia no lo cambia: solo
// cambian los nombres. Lo usan los ensambles; el grupo, el portapapeles y el espejo del editor pueden usar lo mismo. Puro.
import type { Uid } from '../contratos/comunes';
import { MAX_RELACIONES, type RelacionPosicion } from '../contratos/relaciones';

/** Las relaciones de adentro de un grupo de piezas, para guardarlas con ellas; ausente si no hay. La que nombraba una unión que no viene (`uniones`) sigue sin nombrarla. */
export function relacionesDeAdentro(relaciones: readonly RelacionPosicion[] | undefined, grupo: ReadonlySet<Uid>, uniones: ReadonlySet<Uid>): { relaciones?: RelacionPosicion[] } {
  const suyas = (relaciones ?? []).filter((r) => grupo.has(r.a.pieza) && grupo.has(r.b.pieza)).map((r) => conUnion(structuredClone(r), r.union !== undefined && uniones.has(r.union) ? r.union : undefined));
  return suyas.length ? { relaciones: suyas } : {};
}

/**
 * Las relaciones `propias` más las copias de `relaciones` con las dos piezas en `piezas` (la de antes → su copia), con un id libre y la copia de su unión (`uniones`). Las que pasarían de
 * `MAX_RELACIONES` no entran, y `sobran` dice cuántas.
 */
export function sumarRelaciones(propias: readonly RelacionPosicion[] | undefined, relaciones: readonly RelacionPosicion[] | undefined, piezas: ReadonlyMap<Uid, Uid>, uniones: ReadonlyMap<Uid, Uid>): { relaciones?: RelacionPosicion[]; sobran: number } {
  const lista = [...(propias ?? [])];
  const usados = new Set(lista.map((r) => r.id));
  let n = 1;
  let sobran = 0;
  for (const r of relaciones ?? []) {
    const [a, b] = [piezas.get(r.a.pieza), piezas.get(r.b.pieza)];
    if (a === undefined || b === undefined) continue;
    if (lista.length >= MAX_RELACIONES) {
      sobran++;
      continue;
    }
    while (usados.has(`rel${n}`)) n++;
    usados.add(`rel${n}`);
    const c = structuredClone(r);
    lista.push(conUnion({ ...c, id: `rel${n}`, a: { ...c.a, pieza: a }, b: { ...c.b, pieza: b } }, r.union === undefined ? undefined : uniones.get(r.union)));
  }
  return { ...(lista.length ? { relaciones: lista } : {}), sobran };
}

function conUnion(r: RelacionPosicion, union: Uid | undefined): RelacionPosicion {
  const { union: _antes, ...resto } = r;
  return union === undefined ? resto : { ...resto, union };
}
