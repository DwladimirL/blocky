// Ayudas de las pruebas de BL-T11-NUCLEO2: mover una malla y pasar sus vértices al marco del vehículo.
import { Vector3 } from 'three';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { cuaternionDe } from '../../../src/vehiculo/geometria';

/** La malla corrida `d` mm (mismos ids). */
export const mover = (m: MallaPieza, d: Vec3): MallaPieza => ({
  ...m,
  vertices: m.vertices.map((v) => ({ id: v.id, p: [v.p[0] + d[0], v.p[1] + d[1], v.p[2] + d[2]] })),
});

/** Los vértices de la malla de una pieza en el marco del vehículo (m), con la marca `espejada` (X local con signo cambiado), por id. */
export function verticesEnVehiculo(p: PiezaColocada): Map<number, Vec3> {
  const q = cuaternionDe(p.rotacion);
  const sx = p.espejada ? -1 : 1;
  return new Map(
    (p.malla?.vertices ?? []).map((v) => {
      const w = new Vector3((sx * v.p[0]) / 1000, v.p[1] / 1000, v.p[2] / 1000).applyQuaternion(q).add(new Vector3(...p.posicion));
      return [v.id, [w.x, w.y, w.z] as Vec3];
    }),
  );
}
