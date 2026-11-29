// Nodo `mundo-pruebas`: el camión de referencia de BL-T3-TREN (`?escenario=carga`). Un chasis de madera con motores de cilindros,
// un eje de entrada, una caja de cambios 3:1 y el eje trasero donde van las dos ruedas motrices: el tren motriz mixto de D-30.
// Es un grafo de vehículo como cualquier otro: las pruebas y el e2e lo cargan igual que un plano guardado.
import type { IdMaterial } from '../contratos/catalogo';
import type { AsignacionControl, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';

export interface OpcionesCamion {
  /** Cuántos motores de cilindros mueven el camión (1 o 2). Por defecto 2. */
  motores?: 1 | 2;
  /** Material de los ejes: lo que decide cuánto par aguantan (D-31). Por defecto el del catálogo (aluminio). */
  materialEje?: IdMaterial;
  /** Material del chasis. Por defecto madera: pesa 75 kg por bloque. */
  materialChasis?: IdMaterial;
}

const FILAS = 5;
const zFila = (i: number) => 1.25 - i * 0.5;

/**
 * El camión de referencia: 2 × 5 bloques de chasis, cuatro ruedas (las delanteras dirigen, las traseras van en un eje que lleva el par),
 * un tanque de combustible cableado a cada motor y, en el modo de dos motores, los dos unidos al mismo eje de entrada (suman su par).
 * Todas las piezas llevan su uid fijo para que las pruebas las nombren.
 */
export function camionDeReferencia(o: OpcionesCamion = {}): GrafoVehiculo {
  const motores = o.motores ?? 2;
  const piezas: PiezaColocada[] = [];
  const uniones: Union[] = [];
  const colocar = (uid: string, tipo: string, posicion: [number, number, number], rotacion: [number, number, number] = [0, 0, 0], extra: Partial<PiezaColocada> = {}) =>
    piezas.push({ uid, tipo, posicion, rotacion, enGrilla: false, ...extra });
  let n = 0;
  const unir = (tipo: 'fija' | 'bisagra', a: string, pa: string, b: string, pb: string) =>
    uniones.push({ uid: `u${++n}`, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

  // Chasis.
  for (let i = 0; i < FILAS; i++) {
    for (const [lado, x] of [['i', 0.25], ['d', -0.25]] as const) {
      colocar(`b${i}${lado}`, 'bloque', [x, 0.25, zFila(i)], [0, 0, 0], { enGrilla: true, material: o.materialChasis ?? 'madera' });
    }
    unir('fija', `b${i}i`, 'x-', `b${i}d`, 'x+');
    if (i > 0) {
      unir('fija', `b${i - 1}i`, 'z-', `b${i}i`, 'z+');
      unir('fija', `b${i - 1}d`, 'z-', `b${i}d`, 'z+');
    }
  }

  // Ruedas delanteras: con la dirección, unidas al chasis.
  colocar('f1', 'rueda', [0.625, 0.25, zFila(0)], [0, 180, 0]);
  colocar('f2', 'rueda', [-0.625, 0.25, zFila(0)], [0, 0, 0]);
  unir('bisagra', 'b0i', 'x+', 'f1', 'eje');
  unir('bisagra', 'b0d', 'x-', 'f2', 'eje');

  // Eje trasero con las ruedas motrices, soldado al chasis; la caja de cambios arriba, y el eje de entrada hasta los motores.
  const zTras = -1.04;
  const eje = o.materialEje ? { material: o.materialEje } : {};
  colocar('eje-tras', 'eje-transmision', [0, 0.25, zTras], [0, 0, 0], eje);
  colocar('r1', 'rueda', [0.625, 0.25, zTras], [0, 180, 0]);
  colocar('r2', 'rueda', [-0.625, 0.25, zTras], [0, 0, 0]);
  unir('fija', `b${FILAS - 1}i`, 'z-', 'eje-tras', 'y-');
  unir('bisagra', 'eje-tras', 'x+', 'r1', 'eje');
  unir('bisagra', 'eje-tras', 'x-', 'r2', 'eje');
  colocar('caja', 'caja-cambios', [0, 0.5, zTras]);
  unir('fija', 'caja', 'salida', 'eje-tras', 'y+');
  colocar('eje-motor', 'eje-transmision', [0, 0.54, -0.29], [0, 90, 0], eje);
  unir('fija', 'eje-motor', 'x+', 'caja', 'entrada');

  // Motores: el primero en la punta del eje de entrada; el segundo, encima, unido al mismo eje.
  colocar('motor-a', 'motor-cilindros', [0, 0.75, 0.46]);
  unir('fija', 'motor-a', 'z-', 'eje-motor', 'x-');
  if (motores === 2) {
    colocar('motor-b', 'motor-cilindros', [0, 0.83, -0.29]);
    unir('fija', 'motor-b', 'base', 'eje-motor', 'y+');
  }

  // Combustible: un tanque delante, cableado a cada motor.
  colocar('tanque', 'tanque-combustible', [0, 0.65, 0.96]);
  unir('fija', 'b1d', 'y+', 'tanque', 'base');
  const cables = [{ uid: 'c1', desde: 'tanque', hasta: 'motor-a' }];
  if (motores === 2) cables.push({ uid: 'c2', desde: 'tanque', hasta: 'motor-b' });

  const controles: AsignacionControl[] = [{ pieza: 'motor-a', accion: 'acelerar', invertir: false }];
  if (motores === 2) controles.push({ pieza: 'motor-b', accion: 'acelerar', invertir: false });
  for (const r of ['f1', 'f2']) for (const accion of ['girar', 'frenar'] as const) controles.push({ pieza: r, accion, invertir: false });
  for (const r of ['r1', 'r2']) controles.push({ pieza: r, accion: 'frenar', invertir: false });

  return { nombre: motores === 2 ? 'Camión de referencia (2 motores)' : 'Camión de referencia (1 motor)', piezas, uniones, cables, controles };
}
