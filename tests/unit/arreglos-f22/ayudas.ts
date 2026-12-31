// Ayudas de las pruebas de los arreglos de F22: el kit del motor con sus tres piezas sueltas y giradas, y la puerta sobre una bisagra con motor.
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { acomodar } from '../../../src/editor/relacionar';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { def, grafo, pieza } from '../relaciones/ayudas';
import { eje } from '../relacionar/ayudas';

export { def, eje, grafo, pieza };
export type Sueltas = Record<Uid, [Vec3, Vec3]>;
/** Cómo se dejan las tres antes de armar: rectas, giradas y revueltas. */
export const SUELTAS: Record<string, Sueltas> = {
  rectas: { m2: [[0.2, 0.3, 0.1], [0, 0, 0]], m3: [[-0.16, 0.45, 0.06], [0, 0, 0]], m4: [[-0.13, 0.3, 0.12], [0, 0, 0]] },
  giradas: { m2: [[0.2, 0.3, 0.1], [0, 90, 0]], m3: [[-0.16, 0.45, 0.06], [0, 0, 90]], m4: [[-0.13, 0.3, 0.12], [90, 0, 0]] },
  revueltas: { m2: [[0.2, 0.3, 0.1], [35, 0, 0]], m3: [[-0.16, 0.45, 0.06], [60, 0, 0]], m4: [[-0.13, 0.3, 0.12], [0, 90, 90]] },
  'con el pistón arriba': { m2: [[0.2, 0.3, 0.1], [0, 90, 0]], m3: [[-0.16, 0.45, 0.06], [0, 0, 90]], m4: [[0.11, 0.8, 0.06], [0, 0, 0]] },
};
/** El bloque del kit en su sitio, y cigüeñal (m2), biela (m3) y pistón (m4) sueltos. */
export function motorSuelto(sueltas: Sueltas): GrafoVehiculo {
  const g = structuredClone(KITS_DE_FABRICA.find((k) => k.id === 'kit-motor')!.crear());
  const piezas = g.piezas.filter((p) => p.uid === 'm1' || sueltas[p.uid]).map(({ conjunto: _, ...p }) => (sueltas[p.uid] ? { ...p, posicion: sueltas[p.uid]![0], rotacion: sueltas[p.uid]![1] } : p));
  return { ...grafo(piezas), nombre: g.nombre };
}
export type Paso = [Uid, string, Uid, string];
/** Dos órdenes de armarlo; siempre «Mismo eje» entre dos cosas que se corresponden. */
export const ORDENES: Record<string, Paso[]> = {
  'desde el cigüeñal': [['m2', 'munon', 'm1', 'apoyo'], ['m3', 'pie', 'm2', 'munequilla'], ['m4', 'costado', 'm1', 'cilindro'], ['m4', 'bulon', 'm3', 'cabeza']],
  'desde el pistón': [['m4', 'costado', 'm1', 'cilindro'], ['m3', 'cabeza', 'm4', 'bulon'], ['m2', 'munon', 'm1', 'apoyo'], ['m3', 'pie', 'm2', 'munequilla']],
};
export function armar(g: GrafoVehiculo, pasos: Paso[]): GrafoVehiculo {
  for (const [u, a, v, b] of pasos) {
    const r = acomodar(g, def, { tipo: 'concentrica', a: eje(g, u, a).ref, b: eje(g, v, b).ref });
    if (!r.ok) throw new Error(`${u} ${a} → ${v} ${b}: ${r.motivo}`);
    g = r.grafo;
  }
  return g;
}
/** Una viga (la hoja) encima de una bisagra con motor que va sobre un bloque: todavía sin unir. */
export const puertaSinUnir = (hoja: Vec3 = [0.5, 0.85, 0]): GrafoVehiculo => ({
  ...grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('h', 'bisagra-motor', [0, 0.625, 0]), pieza('p', 'viga', hoja)]),
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b', punto: 'y+' }, b: { pieza: 'h', punto: 'base' } }],
});
