// Nodo `motor-en-taller` (F24) · cuántos motores propios entran en un vehículo. Puro.
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { MAX_MOTORES_PROPIOS } from '../contratos/motor-propio';
import { cabenMotores } from '../motor-propio/limpiar';

/** Por qué no entran esas piezas (pegadas, duplicadas, de un ensamble): el vehículo ya lleva el máximo de motores propios. null si entran. */
export function sinSitioParaMotores(g: Pick<GrafoVehiculo, 'piezas'>, nuevas: readonly Pick<PiezaColocada, 'motorPropio'>[]): string | null {
  const mas = nuevas.filter((p) => p.motorPropio).length;
  return mas && !cabenMotores(g, mas) ? `Un carro lleva hasta ${MAX_MOTORES_PROPIOS} motores tuyos. Quita uno para poner otro.` : null;
}
