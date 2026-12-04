// Ayudas de las pruebas del modo Texto (BL-T5-TEXTO): las mismas del lenguaje, más un modelo con un vehículo de ejemplo.
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
export { arboles, BRAZO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, CARRO_EJEMPLO, def, TODO, VEHICULO_CON_ALETA_EJEMPLO } from '../lenguaje/ayuda';

export const modeloCon = (g: GrafoVehiculo): ModeloVehiculo => new ModeloVehiculo(structuredClone(g));
