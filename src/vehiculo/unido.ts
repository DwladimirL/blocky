// Nodo `separar-piezas` (F18, D-165, BL-VR-33): qué parte del grafo es el vehículo y qué está suelto.
// Suelto es lo que no tiene un camino de uniones hasta el núcleo. Lo suelto no cuenta para la masa, el centro de masa, el aire, el reparto en las ruedas ni la energía,
// en la hoja (`src/stats/calculo.ts`), en la prueba (`src/fisica/simulacion.ts`, `src/manejo/prueba.ts`) y en la capa de aire (`src/vistas/aire.ts`). Puro.
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { masaPiezaKg } from '../fisica/ruedas';
import type { BuscarDef } from './geometria';

/**
 * Cada pieza con el número de su parte (dos piezas con camino de uniones entre sí comparten parte). Une cualquier tipo de unión, también un acople
 * (un tren de engranajes no sale suelto), y la misma soldadura (D-25). Una unión `rota` no une (D-121), salvo con `rotasUnen`.
 */
export function partesUnidas(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, rotasUnen = false): Map<Uid, number> {
  const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: Uid): Uid => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    while (padre.get(x) !== r) {
      const sig = padre.get(x)!;
      padre.set(x, r);
      x = sig;
    }
    return r;
  };
  for (const u of grafo.uniones) {
    if (u.rota === true && !rotasUnen) continue;
    if (padre.has(u.a.pieza) && padre.has(u.b.pieza)) padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  }
  const soldadas = new Map<string, Uid>();
  for (const p of grafo.piezas) {
    if (!p.soldadura) continue;
    const primera = soldadas.get(p.soldadura);
    if (primera === undefined) soldadas.set(p.soldadura, p.uid);
    else padre.set(raiz(p.uid), raiz(primera));
  }
  const numero = new Map<Uid, number>();
  const partes = new Map<Uid, number>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    if (!numero.has(r)) numero.set(r, numero.size);
    partes.set(p.uid, numero.get(r)!);
  }
  return partes;
}

const masaDe = (grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, masaKg?: (uid: Uid) => number): Map<Uid, number> =>
  new Map(
    grafo.piezas.map((p) => {
      if (masaKg) return [p.uid, masaKg(p.uid)];
      const d = def(p.tipo);
      return [p.uid, d ? masaPiezaKg(d, p) : 0];
    }),
  );

/**
 * El núcleo: la pieza más pesada de la parte unida con más masa (con empate, la primera del grafo). Se busca primero la parte y no la pieza, para que un bloque
 * suelto más pesado que cualquier pieza del carro no pase por el vehículo. Es el mismo núcleo del daño (`src/fisica/dano.ts`, `src/diagnostico/rotas.ts`). Las uniones rotas cuentan aquí
 * como unión: el daño no cambia cuál es el vehículo. `masaKg`: la masa de cada pieza si quien llama ya la tiene. null sin piezas.
 */
export function nucleoUnido(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, def: BuscarDef, masaKg?: (uid: Uid) => number): Uid | null {
  const masa = masaDe(grafo, def, masaKg);
  const partes = partesUnidas(grafo, true);
  const total = new Map<number, number>();
  for (const p of grafo.piezas) total.set(partes.get(p.uid)!, (total.get(partes.get(p.uid)!) ?? 0) + masa.get(p.uid)!);
  let parte = -1;
  for (const [n, m] of total) if (parte < 0 || m > total.get(parte)! + 1e-9) parte = n;
  let nucleo: Uid | null = null;
  for (const p of grafo.piezas) if (partes.get(p.uid) === parte && (nucleo === null || masa.get(p.uid)! > masa.get(nucleo)!)) nucleo = p.uid;
  return nucleo;
}

/**
 * Las piezas sueltas: las que no tienen camino de uniones hasta el núcleo. Vacío si todo está unido. `creacionDe`: de qué creación es cada pieza en un convoy (F8);
 * cada creación tiene su núcleo.
 */
export function piezasSinUnir(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, def: BuscarDef, creacionDe?: ReadonlyMap<Uid, string>): Set<Uid> {
  const partes = partesUnidas(grafo);
  const cuantas = new Set(partes.values()).size;
  if (cuantas <= 1) return new Set();
  const creacion = (uid: Uid) => creacionDe?.get(uid) ?? '';
  const porCreacion = new Map<string, GrafoVehiculo['piezas']>();
  for (const p of grafo.piezas) porCreacion.set(creacion(p.uid), [...(porCreacion.get(creacion(p.uid)) ?? []), p]);
  const sueltas = new Set<Uid>();
  for (const piezas of porCreacion.values()) {
    const nucleo = nucleoUnido({ piezas, uniones: grafo.uniones }, def)!;
    for (const p of piezas) if (partes.get(p.uid) !== partes.get(nucleo)) sueltas.add(p.uid);
  }
  return sueltas;
}

/** El vehículo sin lo suelto: sus piezas, uniones, cables y controles. Si todo está unido, el mismo objeto que entró. */
export function vehiculoUnido(grafo: GrafoVehiculo, def: BuscarDef, creacionDe?: ReadonlyMap<Uid, string>): GrafoVehiculo {
  const sueltas = piezasSinUnir(grafo, def, creacionDe);
  if (sueltas.size === 0) return grafo;
  const esta = (uid: Uid) => !sueltas.has(uid);
  return {
    ...grafo,
    piezas: grafo.piezas.filter((p) => esta(p.uid)),
    uniones: grafo.uniones.filter((u) => esta(u.a.pieza) && esta(u.b.pieza)),
    cables: grafo.cables.filter((c) => esta(c.desde) && esta(c.hasta)),
    controles: grafo.controles.filter((c) => esta(c.pieza)),
  };
}
