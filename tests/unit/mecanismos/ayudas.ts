// BL-MEC: la biela-manivela de las pruebas es el ejemplo «Mi primera biela» del taller (`src/editor/ejemplos-mecanismos.ts`), con el catálogo de las pruebas.
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { bielaManivela as armar } from '../../../src/editor/ejemplos-mecanismos';
import { def } from '../actuadores/ayudas';

export { EJE_Y, desplazamientoTeorico } from '../../../src/editor/ejemplos-mecanismos';
export const bielaManivela = (op: Parameters<typeof armar>[1] = {}): GrafoVehiculo => armar(def, op);
