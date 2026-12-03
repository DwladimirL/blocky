// Ayudas de las pruebas del panel del motor, del selector de material y de los arreglos del HUD (BL-T3-PANEL).
import { CATALOGO_BASE, PIEZA_MOTOR_CILINDROS, cargarCatalogo } from '../../../src/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

/** El catálogo del juego con el motor de cilindros (hoy fuera de `CATALOGO_BASE` hasta que BL-T3-TREN lo sume): sirve igual antes y después. */
const piezas = CATALOGO_BASE.piezas.some((p) => p.id === PIEZA_MOTOR_CILINDROS.id) ? CATALOGO_BASE.piezas : [...CATALOGO_BASE.piezas, PIEZA_MOTOR_CILINDROS];
export const catalogo = cargarCatalogo({ ...CATALOGO_BASE, piezas });
export const def: BuscarDef = catalogo.obtener;

export const pieza = (uid: string, tipo: string, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

/** Un motor de cilindros base (4 en línea de 80 × 80 mm), un bloque encima y un tanque cableado al motor. */
export function vehiculoConMotor(extra: Partial<PiezaColocada> = {}): GrafoVehiculo {
  return {
    nombre: 'Prueba del panel',
    piezas: [pieza('m1', 'motor-cilindros', extra), pieza('b1', 'bloque', { posicion: [0, 0.75, 0] }), pieza('t1', 'tanque-combustible', { posicion: [0, 0.25, 0.5] })],
    uniones: [],
    cables: [{ uid: 'c1', desde: 't1', hasta: 'm1' }],
    controles: [],
  };
}
