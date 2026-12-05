// Ayudas de las pruebas de BL-T8-AIRE (criterios 3, 4 y 8 de F8): vehículos generados con aletas en posiciones y giros al azar (semilla fija),
// el arrastre del cuerpo que da la física en un paso, y un catálogo con una aleta sin masa (para que añadirla solo pueda cambiar el aire).
import { Vector3 } from 'three';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { esFuerzaAerodinamica } from '../../../src/contratos/vistas';
import type { BuscarDef } from '../../../src/vehiculo/geometria';
import { def, pasoA } from '../vistas/ayudas';

export { def };

/** Generador con semilla (LCG): las mismas piezas en cada corrida. */
export function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Un giro de colocación al azar, en pasos de 15° (D-49). */
export function giroAlAzar(r: () => number): [number, number, number] {
  const g = () => Math.floor(r() * 24) * 15 - 180;
  return [g(), g(), g()];
}

/**
 * Un cuerpo de `largo` bloques a lo largo de Z y `n` aletas en giros y sitios al azar, cada una unida con una unión fija a un bloque (un solo cuerpo).
 * Devuelve también el mismo cuerpo sin las aletas.
 */
export function cuerpoConAletas(semilla: number, largo: number, n: number): { conAletas: GrafoVehiculo; sinAletas: GrafoVehiculo } {
  const r = azar(semilla);
  const piezas: PiezaColocada[] = [];
  const uniones: Union[] = [];
  for (let i = 0; i < largo; i++) {
    piezas.push({ uid: `c${i}`, tipo: 'bloque', posicion: [0, 0.25, -i * 0.5], rotacion: [0, 0, 0], enGrilla: true });
    if (i > 0) uniones.push({ uid: `uc${i}`, tipo: 'fija', a: { pieza: `c${i - 1}`, punto: 'z-' }, b: { pieza: `c${i}`, punto: 'z+' } });
  }
  const sinAletas: GrafoVehiculo = { nombre: `cuerpo ${semilla}`, piezas: [...piezas], uniones: [...uniones], cables: [], controles: [] };
  for (let k = 0; k < n; k++) {
    const i = Math.floor(r() * largo);
    const lado = r() < 0.5 ? -1 : 1;
    const pos: Vec3 = [lado * (0.5 + r() * 1.5), 0.25 + (r() - 0.3) * 2, -i * 0.5 + (r() - 0.5)];
    piezas.push({ uid: `a${k}`, tipo: 'aleta', posicion: pos, rotacion: giroAlAzar(r), enGrilla: false });
    uniones.push({ uid: `ua${k}`, tipo: 'fija', a: { pieza: `c${i}`, punto: lado > 0 ? 'x+' : 'x-' }, b: { pieza: `a${k}`, punto: 'x-' } });
  }
  return { conAletas: { ...sinAletas, nombre: `cuerpo ${semilla} con aletas`, piezas, uniones }, sinAletas };
}

/** El arrastre del cuerpo (la fuerza de aire sin `tipo`) que da la física en un paso a `vel` (m/s), en N. */
export function arrastreCuerpoFisica(grafo: GrafoVehiculo, vel: Vec3): number {
  const r = pasoA(grafo, vel);
  const f = r.estado.fuerzas.filter((x) => esFuerzaAerodinamica(x) && x.tipo === undefined);
  return f.reduce((s, x) => s + new Vector3(...x.fuerza).length(), 0);
}

/** La fuerza de aire de las aletas (las que la física anota con `tipo`) en un paso a `vel`, sumada, en N y en el marco del mundo. */
export function fuerzaAletasFisica(grafo: GrafoVehiculo, vel: Vec3): Vector3 {
  const r = pasoA(grafo, vel);
  return r.estado.fuerzas.filter((x) => esFuerzaAerodinamica(x) && x.tipo !== undefined).reduce((s, x) => s.add(new Vector3(...x.fuerza)), new Vector3());
}

/** El catálogo del juego con la aleta sin masa: añadirla a un vehículo solo puede cambiar el aire. */
export const defAletaSinMasa: BuscarDef = (tipo) => {
  const d = def(tipo);
  if (!d || tipo !== 'aleta') return d;
  return { ...d, masa: { modo: 'fija', kg: 0 } } as DefinicionPieza;
};
