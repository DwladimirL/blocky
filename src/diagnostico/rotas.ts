// Nodo `diagnostico-fallas` (F13, D-121, `Dano.md` DA1, BL-VR-19): las uniones rotas que trae el grafo de una prueba anterior y lo que cuelga de ellas.
// Una unión rota no une en la próxima prueba: lo que estaba del otro lado del núcleo (la pieza más pesada, como en `src/fisica/dano.ts`) va suelto.
// Puro: no toca el grafo. Lo usan `diagnosticarTaller` (marca en rojo y nombra el causante), la escena (contorno discontinuo de lo suelto) y la prueba (A10).
import type { TipoUnion } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { capacidadDeUnion } from '../catalogo/capacidad-union';
import type { BuscarDef } from '../vehiculo/geometria';
import { masaKg } from '../vehiculo/geometria';

/** La pista del taller con una unión rota (`Dano.md` DA1). */
export const PISTA_UNION_ROTA = 'Lo rojo es una unión rota: no une en la próxima prueba';

/** Las uniones que sostienen una pieza contra otra (las mismas que `src/fisica/dano.ts`): un acople no sostiene. */
const SOSTIENEN: ReadonlySet<TipoUnion> = new Set<TipoUnion>(['fija', 'bisagra', 'corredera', 'rotula']);

/** Una unión rota del grafo y lo que cuelga de ella. */
export interface UnionRotaDiagnostico {
  union: Uid;
  /** La pieza de la unión que quedó del lado suelto (la que se nombra: «el Brazo»). */
  pieza: Uid;
  /** Todo lo que deja de estar unido al núcleo por esta unión, `pieza` incluida. Vacío si otra unión sigue sosteniendo las dos piezas. */
  cuelga: Uid[];
  /** Lo que aguanta la unión en un golpe, en N (`capacidadDeUnion`); null si no tiene cifra. */
  capacidadN: number | null;
  /** El golpe que la rompió, en N, si se sabe (el resumen de la prueba); null si no. */
  golpeN: number | null;
}

/** La pieza más pesada del vehículo: el núcleo, como en la prueba (`DanoEnPrueba.nucleo`). null sin piezas. */
export function nucleoDelVehiculo(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef): Uid | null {
  let nucleo: Uid | null = null;
  let mayor = -Infinity;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    const m = d ? masaKg(d, p) : 0;
    if (m > mayor) {
      mayor = m;
      nucleo = p.uid;
    }
  }
  return nucleo;
}

type Vecinos = Map<Uid, { union: Uid; otra: Uid }[]>;

function vecinosDe(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>): Vecinos {
  const v: Vecinos = new Map(grafo.piezas.map((p) => [p.uid, []]));
  for (const u of grafo.uniones) {
    if (!SOSTIENEN.has(u.tipo) || u.a.pieza === u.b.pieza) continue;
    v.get(u.a.pieza)?.push({ union: u.uid, otra: u.b.pieza });
    v.get(u.b.pieza)?.push({ union: u.uid, otra: u.a.pieza });
  }
  return v;
}

/** Lo que se alcanza desde `desde` sin cruzar las uniones `cortadas`. */
function alcanzables(desde: Uid, vecinos: Vecinos, cortadas: ReadonlySet<Uid>): Set<Uid> {
  const vistas = new Set<Uid>([desde]);
  const pila = [desde];
  while (pila.length) {
    const p = pila.pop()!;
    for (const x of vecinos.get(p) ?? []) {
      if (cortadas.has(x.union) || vistas.has(x.otra)) continue;
      vistas.add(x.otra);
      pila.push(x.otra);
    }
  }
  return vistas;
}

/**
 * Las uniones rotas del grafo (`rota: true`, D-121), en el orden del grafo, con la pieza del lado suelto y lo que cuelga de cada una. `golpes`: el golpe
 * que rompió cada unión, en N, por uid de unión (si quien llama tiene el resumen de la prueba). Sin uniones rotas, []. Puro.
 */
export function unionesRotasDelGrafo(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, def: BuscarDef, golpes?: ReadonlyMap<Uid, number>): UnionRotaDiagnostico[] {
  const rotas = grafo.uniones.filter((u) => u.rota === true);
  if (rotas.length === 0) return [];
  const vecinos = vecinosDe(grafo);
  const todasRotas = new Set(rotas.map((u) => u.uid));
  const nucleo = nucleoDelVehiculo(grafo, def);
  const conNucleo = nucleo === null ? new Set<Uid>() : alcanzables(nucleo, vecinos, todasRotas);
  return rotas.map((u) => {
    // La pieza suelta es la que no queda unida al núcleo; si las dos quedan sin él (cuelgan de otra unión rota), la del lado `b`.
    const aConNucleo = conNucleo.has(u.a.pieza);
    const bConNucleo = conNucleo.has(u.b.pieza);
    const pieza = aConNucleo && !bConNucleo ? u.b.pieza : !aConNucleo && bConNucleo ? u.a.pieza : u.b.pieza;
    let cuelga: Uid[] = [];
    if (aConNucleo !== bConNucleo) {
      // Lo que cuelga de esta unión: lo que se alcanza desde la pieza suelta sin pasar por ninguna unión rota y sin volver al núcleo.
      const lado = alcanzables(pieza, vecinos, todasRotas);
      cuelga = grafo.piezas.map((p) => p.uid).filter((uid) => lado.has(uid) && !conNucleo.has(uid));
    }
    const c = capacidadDeUnion(u, grafo, def).capacidadN;
    const g = golpes?.get(u.uid);
    return { union: u.uid, pieza, cuelga, capacidadN: c, golpeN: g !== undefined && Number.isFinite(g) && g > 0 ? g : null };
  });
}

/** Todas las piezas que van sueltas por una unión rota (el contorno discontinuo `--diag-pasado` del taller, `Dano.md` DA1). Puro. */
export function piezasSueltasPorRotas(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, def: BuscarDef): Set<Uid> {
  if (!grafo.uniones.some((u) => u.rota === true)) return new Set();
  const vecinos = vecinosDe(grafo);
  const rotas = new Set(grafo.uniones.filter((u) => u.rota === true).map((u) => u.uid));
  const nucleo = nucleoDelVehiculo(grafo, def);
  if (nucleo === null) return new Set();
  const conNucleo = alcanzables(nucleo, vecinos, rotas);
  // Solo lo que cuelga de una unión rota: una pieza que nunca estuvo unida al núcleo (suelta desde que se colocó) no lleva el contorno.
  const antes = alcanzables(nucleo, vecinos, new Set());
  return new Set(grafo.piezas.map((p) => p.uid).filter((uid) => antes.has(uid) && !conNucleo.has(uid)));
}

/** Un entero en N con espacio de miles desde 5 cifras («5 200»), como la banda A9 y la hoja del daño. */
export const enteroN = (x: number): string => {
  const t = String(Math.round(x));
  return t.length <= 4 ? t : t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

/** La cifra de una unión rota para el diagnóstico: «golpe 5 200 N > 4 500 N», «aguanta 4 500 N» sin golpe, o null sin cifras. Pura. */
export function cifraUnionRota(r: Pick<UnionRotaDiagnostico, 'capacidadN' | 'golpeN'>): string | null {
  if (r.golpeN !== null && r.capacidadN !== null && r.capacidadN > 0) return `golpe ${enteroN(r.golpeN)} N > ${enteroN(r.capacidadN)} N`;
  if (r.golpeN !== null) return `golpe ${enteroN(r.golpeN)} N`;
  if (r.capacidadN !== null && r.capacidadN > 0) return `aguanta ${enteroN(r.capacidadN)} N`;
  return null;
}
