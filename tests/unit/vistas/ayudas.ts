// Ayudas de las pruebas de las capas de análisis (BL-T7-DATOS): el catálogo del juego, un paso de física a una velocidad dada y un carro de 60 piezas.
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import type { BuscarDef } from '../../../src/vehiculo/geometria';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { ESCENARIO_PLANO } from '../tren/ayudas';

export const def: BuscarDef = cargarCatalogo().obtener;

/** Una distancia entre dos puntos, en m. */
export const distancia = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** `a` está a ±`rel` de `b` (fracción de |b|, con un piso para valores cerca de 0). */
export function cerca(a: number, b: number, rel = 0.01, piso = 1e-6): boolean {
  return Math.abs(a - b) <= Math.max(rel * Math.abs(b), piso);
}

/** Un paso de física con el vehículo lanzado a `vel` (m/s, marco del mundo), sin órdenes: las fuerzas del aire salen con esa velocidad. */
export function pasoA(grafo: GrafoVehiculo, vel: Vec3, buscar: BuscarDef = def): ResultadoPaso {
  const sim = new SimulacionVehiculo(grafo, buscar, { ...ESCENARIO_PLANO, apariciones: [{ id: 'alto', posicion: [0, 20, 0], rumboGrados: 0 }] });
  sim.fijarVelocidad(vel);
  const r = sim.avanzar({ paso: 0, ordenes: [], demandaTotalW: 0 }, { paso: 0, fracciones: {}, sinEnergia: [] });
  sim.liberar();
  return r;
}

/**
 * Un carro de 60 piezas para medir el costo: el carro de los contratos con 44 bloques más (un piso de 11 × 4) y 4 aletas de alerón con cables
 * de la batería a dos motores más (60 piezas, 3 cables).
 */
export function carroDe60(): GrafoVehiculo {
  const piezas: PiezaColocada[] = [...CARRO_EJEMPLO.piezas];
  for (let i = 0; i < 44; i++) piezas.push({ uid: `p${i}`, tipo: 'bloque', posicion: [-0.75 + (i % 4) * 0.5, 0.75, -2.5 + Math.floor(i / 4) * 0.5], rotacion: [0, 0, 0], enGrilla: true });
  for (let i = 0; i < 2; i++) piezas.push({ uid: `mx${i}`, tipo: 'motor-electrico', posicion: [-0.5 + i, 1.15, -2], rotacion: [0, 0, 0], enGrilla: true });
  for (let i = 0; i < 2; i++) piezas.push({ uid: `al${i}`, tipo: 'aleta', posicion: [-0.5 + i, 1.5, -2.5], rotacion: [-75, 0, 0], enGrilla: false });
  return {
    ...CARRO_EJEMPLO,
    nombre: 'Carro de 60 piezas',
    piezas,
    cables: [...CARRO_EJEMPLO.cables, { uid: 'cx0', desde: 'e1', hasta: 'mx0' }, { uid: 'cx1', desde: 'e1', hasta: 'mx1' }],
  };
}
