// Aletas (piezas con la cifra `cn`): lo que se lee de ellas para el aire, en un cohete y en un vehículo de tierra (D-39, RD-20).
// Puro (sin Rapier). El cohete (`datosCohete`) y el alerón de un vehículo de tierra salen de la misma lectura.
import { Vector3 } from 'three';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { BuscarDef } from '../vehiculo/geometria';
import { colliderEscalado, cuaternionDe } from '../vehiculo/geometria';
import type { AletaDatos } from './cohete';

/** Lo del aire de una aleta, o null si la pieza no es una (no declara `cn`). La normal de la placa es su lado más fino, en el marco del vehículo. */
export function datosDeAleta(d: DefinicionPieza, p: PiezaColocada): AletaDatos | null {
  const stat = (clave: string) => d.stats.find((s) => s.clave === clave)?.valor;
  const cn = stat('cn');
  if (cn === undefined) return null;
  const q = cuaternionDe(p.rotacion);
  const c = colliderEscalado(d, p);
  const m = c.tipo === 'caja' ? c.medidas : ([0.5, 0.5, 0.05] as const);
  const fino = m[0] <= m[1] && m[0] <= m[2] ? 0 : m[1] <= m[2] ? 1 : 2;
  const normal = new Vector3(fino === 0 ? 1 : 0, fino === 1 ? 1 : 0, fino === 2 ? 1 : 0).applyQuaternion(q);
  const area = fino === 0 ? m[1] * m[2] : fino === 1 ? m[0] * m[2] : m[0] * m[1];
  return { uid: p.uid, posLocal: new Vector3(...p.posicion), normalLocal: normal, areaM2: area, cn, cdCanto: stat('cdCanto') ?? 0 };
}

/** Todas las aletas del vehículo, en el orden de sus piezas. */
export function datosAletas(grafo: GrafoVehiculo, def: BuscarDef): AletaDatos[] {
  const aletas: AletaDatos[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    const a = d && datosDeAleta(d, p);
    if (a) aletas.push(a);
  }
  return aletas;
}
