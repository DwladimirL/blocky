import { Vector3 } from 'three';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { cuaternionDe } from '../../../src/vehiculo/geometria';

/** Un punto y una dirección de una pieza, en el marco del vehículo. */
export function vecTransformado(p: PiezaColocada, posicion: Vec3, eje: Vec3): { posicion: Vec3; eje: Vec3 } {
  const q = cuaternionDe(p.rotacion);
  return {
    posicion: new Vector3(...posicion).applyQuaternion(q).add(new Vector3(...p.posicion)).toArray(),
    eje: new Vector3(...eje).applyQuaternion(q).toArray(),
  };
}
