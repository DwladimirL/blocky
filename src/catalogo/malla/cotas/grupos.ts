// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): qué formas van juntas. Dos formas unidas por una cota se resuelven a la vez; las demás, cada una aparte. Puro.
import { cotasDe, formasDeCota, problemaDeCota } from './ecuaciones';
import { Sistema, type Dibujo } from './sistema';
import type { Cota, DibujoConCotas, ParteDibujo } from './tipos';

/** Las formas unidas por cotas a las de `desde`, con ellas. La cara no une: no se mueve. */
function unidas(cotas: readonly Cota[], desde: Iterable<string>): Set<string> {
  const out = new Set(desde);
  for (let crecio = true; crecio; ) {
    crecio = false;
    for (const c of cotas) {
      const f = [...formasDeCota(c)];
      if (!f.some((id) => out.has(id))) continue;
      for (const id of f) if (!out.has(id)) (out.add(id), (crecio = true));
    }
  }
  return out;
}

/** Las cotas que se resuelven: sin las que solo se leen ni las que no se entienden. */
export const vigentes = (d: Dibujo): Cota[] => cotasDe(d.rasgos).filter((c) => !c.soloLee && !problemaDeCota(c, d));

export interface Problema<R extends DibujoConCotas = DibujoConCotas> {
  s: Sistema;
  cotas: Cota[];
  /** Las formas que nombra cada una de `cotas`. */
  formas: ReadonlySet<string>[];
  rasgos: readonly R[];
}

/** El sistema de las formas unidas a `desde`. `cotas` debe traer solo cotas sin problema. */
export function plantear<R extends DibujoConCotas>(d: Dibujo<R>, cotas: readonly Cota[], desde: Iterable<string>, tomada?: ParteDibujo): Problema<R> {
  const cuales = unidas(cotas, desde);
  const suyas = cotas.filter((c) => cuales.has(c.a.rasgo!));
  return { s: new Sistema(d.rasgos.filter((r) => cuales.has(r.id)), d.cara, suyas, tomada), cotas: suyas, formas: suyas.map(formasDeCota), rasgos: d.rasgos };
}

/** Un sistema por cada grupo de formas unidas: lo que no se toca se resuelve aparte. */
export function porGrupos<R extends DibujoConCotas>(d: Dibujo<R>, cotas: readonly Cota[] = vigentes(d)): Problema<R>[] {
  const vistas = new Set<string>();
  return d.rasgos.flatMap((r) => {
    if (vistas.has(r.id)) return [];
    const p = plantear(d, cotas, [r.id]);
    for (const id of p.s.porId.keys()) vistas.add(id);
    return [p];
  });
}
