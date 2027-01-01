// Nodo `editor-construccion` (BL-MEC parte 3): el ejemplo guiado «Mi primera biela». Una biela-manivela armada con piezas sueltas (bloques, una bisagra con motor
// en giro continuo y tres uniones hechas con «Unir»), lista para probar en el banco. Es el mismo armado que usan las pruebas de los mecanismos.
// Marco del vehículo: la manivela gira sobre X; el pistón sube y baja a lo largo de Y. Se arma en el punto muerto superior (θ = 0).
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { unir } from './unir';

export const ID_EJEMPLO_BIELA = 'primera-biela';

/** Altura del eje de la manivela: sobre un segundo bloque, para que la manivela gire sin tocar la mesa del banco. */
export const EJE_Y = 0.75;
export const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

/** El grafo: bancada `b1` (ancla del banco) y `b2` encima con batería, bisagra `m1` en giro continuo, manivela `c1`, biela `d1` y pistón `p1` en su guía (corredera sobre `b1`). */
export function bielaManivela(def: BuscarDef, op: { radioM?: number; largoBielaM?: number; rpm?: number; recorrido?: [number, number]; conViga?: boolean } = {}): GrafoVehiculo {
  const r = op.radioM ?? 0.2;
  const L = op.largoBielaM ?? 0.7;
  const pms = EJE_Y + r + L;
  const piezas: PiezaColocada[] = [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', nombre: 'Bancada', posicion: [0, EJE_Y, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'e1', tipo: 'bateria', posicion: [0, EJE_Y + 0.375, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'm1', tipo: 'bisagra-motor', posicion: [0.375, EJE_Y, 0], rotacion: [0, 0, -90], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90, giro: { rpm: op.rpm ?? 15 } } },
    { uid: 'c1', tipo: 'bloque', nombre: 'Manivela', posicion: [0.75, EJE_Y, 0], rotacion: [0, 0, 0], enGrilla: true },
    // La biela y el pistón: bloques sueltos al lado de la manivela; los unen las bisagras y la corredera, no la cara que tocan.
    { uid: 'd1', tipo: 'bloque', nombre: 'Biela', posicion: [1.25, EJE_Y + r + L / 2, 0], rotacion: [0, 0, 0], enGrilla: false },
    { uid: 'p1', tipo: 'bloque', nombre: 'Pistón', posicion: [0.75, pms + 0.25, 0], rotacion: [0, 0, 0], enGrilla: false },
  ];
  let g: GrafoVehiculo = {
    nombre: 'Mi primera biela',
    piezas,
    uniones: [fija('u0', 'b1', 'y+', 'b2', 'y-'), fija('u1', 'b2', 'x+', 'm1', 'base'), fija('u2', 'm1', 'salida', 'c1', 'x-'), fija('u3', 'b2', 'y+', 'e1', 'base')],
    cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
    controles: [],
    anclaBanco: 'b1',
  };
  // Una viga con agujeros pegada a la bancada, solo para verla en las capturas (no es parte del lazo).
  if (op.conViga) {
    g.piezas.push({ uid: 'v1', tipo: 'viga', posicion: [0, EJE_Y, -0.3], rotacion: [0, 0, 0], enGrilla: false });
    g.uniones.push(fija('u4', 'b2', 'z-', 'v1', 'z+'));
  }
  const paso = (a: string, b: string, o: Parameters<typeof unir>[4]) => {
    const res = unir(g, def, a, b, o);
    if (!res.ok) throw new Error(res.motivo);
    g = res.grafo;
  };
  // Pasador de la manivela (a r del eje), bulón del pistón (a L del pasador) y la guía del pistón sobre la bancada.
  paso('c1', 'd1', { tipo: 'bisagra', ancla: [1, EJE_Y + r, 0], eje: 'x' });
  paso('d1', 'p1', { tipo: 'bisagra', ancla: [1, pms, 0], eje: 'x' });
  paso('b2', 'p1', { tipo: 'corredera', ancla: [1, pms, 0], eje: 'y', recorrido: op.recorrido ?? [-(2 * r + 0.05), 0.05] });
  return g;
}

/** Desplazamiento teórico del pistón desde el punto muerto superior, en m (negativo = baja), con la manivela a θ rad: r·cos θ + √(L² − r²·sin² θ) − (r + L). */
export function desplazamientoTeorico(r: number, L: number, theta: number): number {
  const s = Math.sin(theta);
  return r * Math.cos(theta) + Math.sqrt(L * L - r * r * s * s) - (r + L);
}
