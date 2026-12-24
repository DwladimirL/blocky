// Nodo `mesa-detalle` (F17, D-148): cómo se une un grupo de piezas chicas, que va entero, con lo que lo rodea. Lo usan montar un conjunto y mover o girar un grupo. Es la misma regla
// del encaje de una pieza (`unionesDeConectores`), con una diferencia: quién gira contra quién se mira en el grupo entero, no solo en la pieza. Puro.
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';
import type { Engrane } from '../../vehiculo/engranar';
import type { BuscarDef } from '../../vehiculo/geometria';
import { conEngranes, unionesDeConectores } from '../conectores/candidatas';
import { conectoresPuestos, recibe } from '../conectores/puestos';

const MOVILES: ReadonlySet<Union['tipo']> = new Set(['bisagra', 'corredera', 'rotula']);

/** Esa pieza y todas las que están fijas a ella. */
function cuerpo(uniones: readonly Union[], de: Iterable<Uid>): Set<Uid> {
  const r = new Set(de);
  for (let antes = -1; antes !== r.size; ) {
    antes = r.size;
    for (const u of uniones) if (u.tipo === 'fija' && r.has(u.a.pieza) !== r.has(u.b.pieza)) r.add(u.a.pieza).add(u.b.pieza);
  }
  return r;
}

/** Con quiénes no puede quedar fija `uid`: lo que gira o desliza contra ella. Un cigüeñal que roza el costado del bloque de al lado tiene que seguir girando. */
function seTrabariaCon(uniones: readonly Union[], uid: Uid): Set<Uid> {
  const suyo = cuerpo(uniones, [uid]);
  return cuerpo(uniones, uniones.filter((u) => MOVILES.has(u.tipo) && suyo.has(u.a.pieza) !== suyo.has(u.b.pieza)).map((u) => (suyo.has(u.a.pieza) ? u.b.pieza : u.a.pieza)));
}

/** En cuántas uniones móviles esta pieza es la que entra en la otra: un cigüeñal en su bloque, un pistón en su cilindro. */
const entra = (uniones: readonly Union[], uid: Uid): number =>
  uniones.filter((u) => {
    const lado = u.a.pieza === uid ? u.conector?.a : u.b.pieza === uid ? u.conector?.b : undefined;
    return MOVILES.has(u.tipo) && (lado?.clase === 'eje' || lado?.clase === 'embolo');
  }).length;

/** `piezas` por esa cuenta, de menos a más o (`alReves`) de más a menos. */
function porEntrar(piezas: readonly PiezaColocada[], uniones: readonly Union[], alReves = false): PiezaColocada[] {
  if (piezas.length < 2) return [...piezas];
  return piezas.map((p) => ({ p, n: entra(uniones, p.uid) })).sort((a, b) => (alReves ? b.n - a.n : a.n - b.n)).map((x) => x.p);
}

/** ¿Tiene dónde recibir a otra (un agujero, un cilindro)? Un bloque queda fijo primero a otro bloque; un volante, primero a la punta del cigüeñal. */
function recibeAOtra(def: BuscarDef, p: PiezaColocada): boolean {
  const d = def(p.tipo);
  return !!d && conectoresPuestos(d, p).pasantes.some(recibe);
}

/**
 * Las uniones de `suyas` con las de afuera que tocan (`cerca` da las de cada una), por sus conectores y por sus dientes. `g.uniones` trae las de adentro del grupo y las de afuera
 * entre sí, y ninguna entre los dos.
 */
export function unirConAfuera(g: GrafoVehiculo, def: BuscarDef, suyas: readonly PiezaColocada[], cerca: (p: PiezaColocada) => readonly PiezaColocada[], op: { engranan?: (p: PiezaColocada) => boolean } = {}): { uniones: Union[]; engrane: Engrane | null } {
  const nuevas: Union[] = [];
  let engrane: Engrane | null = null;
  // Al llegar a las que entran en otra ya se sabe a qué quedó fijo lo que las sostiene.
  for (const p of porEntrar(suyas, g.uniones)) {
    const otras = porEntrar(cerca(p), g.uniones, !recibeAOtra(def, p));
    for (const otra of otras) {
      const todas = [...g.uniones, ...nuevas];
      const vista: GrafoVehiculo = { ...g, piezas: [otra], uniones: todas };
      const salen = unionesDeConectores(vista, def, p, otra.uid).uniones;
      if (salen.some((u) => u.tipo === 'fija' && u.conector?.a.clase === 'boton') && seTrabariaCon(todas, p.uid).has(otra.uid)) nuevas.push(...salen.filter((u) => u.tipo !== 'fija'));
      else nuevas.push(...salen);
    }
    if (!otras.length || op.engranan?.(p) === false) continue;
    const vista: GrafoVehiculo = { ...g, piezas: [...otras], uniones: [...g.uniones, ...nuevas] };
    const r = conEngranes(vista, def, { pieza: p, uniones: [] });
    nuevas.push(...r.uniones);
    engrane ??= r.engrane;
  }
  return { uniones: nuevas, engrane };
}
