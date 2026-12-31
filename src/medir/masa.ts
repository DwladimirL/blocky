// Nodo `medir` (F22): lo que pesa un grupo de piezas (un conjunto, lo elegido) y dónde está su centro de masa. Puro.
import type { Uid, Vec3 } from '../contratos/comunes';
import { centroideMallaMm, MM_POR_M } from '../contratos/malla';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { cuaternionDe, type BuscarDef, v3 } from '../vehiculo/geometria';
import { masaPiezaKg } from '../fisica/ruedas';
import { Vector3 } from 'three';

export interface MasaDeGrupo {
  masaKg: number;
  /** En el marco del vehículo, en m; null si no pesa nada. */
  centro: Vec3 | null;
  piezas: number;
}

/** La masa y el centro de masa de unas piezas. Una pieza moldeada pesa en el centro de su volumen; las demás, en su posición. */
export function masaDeGrupo(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, uids: Iterable<Uid>): MasaDeGrupo {
  const van = new Set(uids);
  const centro = new Vector3();
  let masaKg = 0;
  let piezas = 0;
  for (const p of grafo.piezas) {
    const d = van.has(p.uid) ? def(p.tipo) : undefined;
    if (!d) continue;
    const kg = masaPiezaKg(d, p);
    const c = p.malla ? centroideMallaMm(p.malla) : null;
    const local = c ? new Vector3(p.espejada ? -c[0] : c[0], c[1], c[2]).divideScalar(MM_POR_M) : new Vector3();
    centro.addScaledVector(local.applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion)), kg);
    masaKg += kg;
    piezas++;
  }
  return { masaKg, centro: masaKg > 0 ? v3(centro.divideScalar(masaKg)) : null, piezas };
}
