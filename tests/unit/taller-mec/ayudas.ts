// BL-T4-TALLER · ayudas comunes de las pruebas de «mecanismos en el taller y en pantalla».
import { cargarCatalogo } from '../../../src/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';

export const catalogo = cargarCatalogo();
export const def = catalogo.obtener;

/** El carro con puerta: bisagra con motor `a1` (grupo 1, 0° → 90°) que levanta la puerta `b7`, cámara `k1` y anclado a `b3`. */
export const puerta = (): GrafoVehiculo => structuredClone(PUERTA_EJEMPLO);

/** La puerta con otra configuración de la bisagra. */
export function puertaCon(config: Partial<NonNullable<GrafoVehiculo['piezas'][number]['actuador']>>): GrafoVehiculo {
  const g = puerta();
  const a = g.piezas.find((p) => p.uid === 'a1')!;
  a.actuador = { ...a.actuador!, ...config };
  return g;
}
