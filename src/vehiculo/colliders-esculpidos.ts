// Nodo `modelo-vehiculo` → `simulacion-fisica`: los colliders convexos de una pieza esculpida (`esculpido-piezas`, D-29).
// Función pura: entrega los vértices de cada convexo en el marco local de la pieza. La física la usa en vez de la caja envolvente
// (pedido en la entrega: `src/fisica/` no es del bloque que la escribió). Cuando la use, `FISICA_USA_CONVEXOS_ESCULPIDOS` pasa a true.
import type { ResultadoColliders } from '../catalogo/parametricas/esculpido';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { PiezaColocada } from '../contratos/vehiculo';
import { esculpidaDe } from './geometria';

export interface ConvexosDePieza {
  modo: ResultadoColliders['modo'];
  /** Vértices de cada convexo, en m, en el marco local de la pieza (antes de su posición y su rotación). */
  convexos: Vec3[][];
  /** true si el choque no sigue exactamente la forma: el panel lo dice. */
  aproximado: boolean;
  aviso: string | null;
}

/** null si la pieza no está esculpida (sirve su collider de siempre). */
export function convexosDePieza(def: DefinicionPieza, p: PiezaColocada): ConvexosDePieza | null {
  const e = esculpidaDe(def, p);
  if (!e) return null;
  const c = e.colliders();
  return { modo: c.modo, convexos: c.convexos.map((x) => x.vertices.map((v): Vec3 => [v[0], v[1], v[2]])), aproximado: c.aproximado, aviso: c.aviso };
}
