// BL-T6-RELOJ: ayudas de las pruebas del escape y de «Mi primer reloj».
// La simulación ya arma los escapes por su cuenta (cierre de la tanda 2 de F6): el enganche que hacía falta antes se quitó.
// `engancharEscapes()` y `simulacionArmaEscapes()` se quedan para las pruebas que los nombran; ya no tocan nada.
import type { Telemetria } from '../../../src/contratos/fisica';
import type { Acoples } from '../../../src/fisica/acoples';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import type { Mesa } from '../actuadores/ayudas';

/** ¿La simulación arma los escapes por su cuenta? Se mira en el código de `armarAcoples`. */
const armaPorSuCuenta = String((SimulacionVehiculo.prototype as unknown as { armarAcoples: () => unknown }).armarAcoples).includes('entradasEscape');
export const simulacionArmaEscapes = (): boolean => armaPorSuCuenta;

/** Ya no hace nada: la simulación arma los escapes. Se queda para no romper las pruebas que lo llaman. */
export function engancharEscapes(): void {}

/** El estado de cada escape de la simulación (giro acumulado en rad, desfase, parado). */
export const estadosEscapes = (m: Mesa): ReturnType<Acoples['estadosEscapes']> => m.sim.estadosEscapes();

/** Lo que el banco muestra de los escapes, de la telemetría. */
export function escapesBanco(m: Mesa): NonNullable<Telemetria['escapesBanco']> {
  return m.ultimo.telemetria.escapesBanco ?? [];
}
