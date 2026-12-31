// Nodo `medir` (F22): lo que pesa un grupo de piezas (un conjunto, lo elegido) y dónde está su centro de masa. Las cuentas son las de la física. Puro.
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { centroDeMasa, masaPiezaKg } from '../fisica/ruedas';
import { v3, type BuscarDef } from '../vehiculo/geometria';

export interface MasaDeGrupo {
  masaKg: number;
  /** En el marco del vehículo, en m; null si no pesa nada. */
  centro: Vec3 | null;
  piezas: number;
}

export function masaDeGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: Iterable<Uid>): MasaDeGrupo {
  const van = new Set(uids);
  const piezas = grafo.piezas.filter((p) => van.has(p.uid) && def(p.tipo));
  const masaKg = piezas.reduce((s, p) => s + masaPiezaKg(def(p.tipo)!, p), 0);
  return { masaKg, centro: masaKg > 0 ? v3(centroDeMasa({ ...grafo, piezas }, def)) : null, piezas: piezas.length };
}
