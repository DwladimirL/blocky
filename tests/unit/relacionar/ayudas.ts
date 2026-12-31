// Ayudas de las pruebas de «Relacionar» (F22): el motor chico del catálogo real, sin culata, con su pistón suelto al lado.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { motorChico, UIDS_MOTOR_CHICO } from '../../../src/contratos/ejemplos/motor-chico';
import type { RelacionPosicion } from '../../../src/contratos/relaciones';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { acomodar, type Acomodada, type PedidoDeRelacion } from '../../../src/editor/relacionar';
import type { RayoVehiculo } from '../../../src/editor/encaje-superficie';
import { referenciasDe, type ReferenciaPuesta } from '../../../src/relaciones/referencia';
import { def } from '../relaciones/ayudas';

export { def, escalado, fija, grafo, pieza, ref } from '../relaciones/ayudas';
export const U = UIDS_MOTOR_CHICO;

// El bloque del catálogo tiene su apoyo 15 mm más arriba que el del ejemplo: baja eso para que el cigüeñal quede en él.
export function conPistonSuelto(posicion: Vec3 = [0.3, 0.6, 0.1], rotacion: Vec3 = [0, 0, 90]): GrafoVehiculo {
  const g = motorChico();
  return {
    ...g,
    piezas: g.piezas.filter((p) => p.uid !== U.culata).map((p) => (p.uid === U.piston ? { ...p, posicion, rotacion } : p.uid === U.bloque ? { ...p, posicion: [0, p.posicion[1] - 0.015, 0] } : p)),
    uniones: g.uniones.filter((u) => ![u.a.pieza, u.b.pieza].some((x) => x === U.piston || x === U.culata)),
  };
}
export const eje = (g: GrafoVehiculo, uid: Uid, conector: string): ReferenciaPuesta => referenciasDe(g, def, uid, 'eje').find((r) => r.ref.conector === conector)!;
export function acomodada(g: GrafoVehiculo, p: PedidoDeRelacion): Acomodada {
  const r = acomodar(g, def, p);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}
/** El pistón armado con sus dos relaciones: mismo eje que el cilindro y mismo eje que la biela. */
export function pistonRelacionado(): Acomodada {
  const g = conPistonSuelto();
  const uno = acomodada(g, { tipo: 'concentrica', a: eje(g, U.piston, 'costado').ref, b: eje(g, U.bloque, 'cilindro').ref });
  return acomodada(uno.grafo, { tipo: 'concentrica', a: eje(g, U.piston, 'bulon').ref, b: eje(g, U.biela, 'cabeza').ref });
}
export const rayo = (de: Vec3, a: Vec3): RayoVehiculo => ({ origen: de, dir: new Vector3(...a).sub(new Vector3(...de)).normalize().toArray() as Vec3 });
export const conRelaciones = (g: GrafoVehiculo, relaciones: RelacionPosicion[]): GrafoVehiculo => ({ ...g, relaciones });
export const lugar = (g: GrafoVehiculo, uid: Uid): Vec3 => g.piezas.find((p) => p.uid === uid)!.posicion;
