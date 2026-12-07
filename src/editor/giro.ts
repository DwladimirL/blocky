// Nodo `editor-construccion`: giro en pasos de 15° en los tres ejes (angle snapping, D-21), sobre la candidata
// y sobre una pieza ya colocada. Puro: se prueba en Node.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import { PASO_GIRO_GRADOS } from '../catalogo/parametricas/forma';
import type { BuscarDef } from '../vehiculo/geometria';
import { cuaternionDe, gradosDe, normalizarGrados, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { miembrosDe } from '../vehiculo/soldadura';
import { chocaConAlguna } from './candidata';

export type EjeGiro = 'x' | 'y' | 'z';
export const EJES_GIRO: EjeGiro[] = ['x', 'y', 'z'];
const INDICE: Record<EjeGiro, number> = { x: 0, y: 1, z: 2 };

/** Suma `grados` (múltiplo de 15) al ángulo de un eje de la rotación Euler XYZ. */
export function sumarGiro(rot: Vec3, eje: EjeGiro, grados: number): Vec3 {
  const r: Vec3 = [...rot];
  r[INDICE[eje]] = normalizarGrados(Math.round((r[INDICE[eje]]! + grados) / PASO_GIRO_GRADOS) * PASO_GIRO_GRADOS);
  return r;
}

export type ResultadoGiro =
  | { ok: true; grafo: GrafoVehiculo; rotacion: Vec3; piezas: Uid[]; pivote: Vec3 }
  | { ok: false; motivo: string };

/**
 * Gira una pieza colocada (o todo su grupo soldado) `grados` sobre un eje.
 * El pivote es el punto de unión con el resto del vehículo, así la unión sigue en su sitio; si no tiene uniones,
 * gira sobre su centro. Con dos o más uniones hacia afuera, el giro las rompería: se rechaza con el motivo.
 */
export function girarPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, eje: EjeGiro, grados: number): ResultadoGiro {
  const elegida = grafo.piezas.find((p) => p.uid === uid);
  if (!elegida) return { ok: false, motivo: 'esa pieza ya no existe' };
  const miembros = new Set(miembrosDe(grafo, uid));
  const externas = grafo.uniones.filter((u) => miembros.has(u.a.pieza) !== miembros.has(u.b.pieza));
  if (externas.length > 1) {
    return { ok: false, motivo: `tiene ${externas.length} uniones con otras piezas y girarla las rompería; gira la pieza que cuelga del extremo` };
  }
  const pivote = new Vector3();
  if (externas.length === 1) {
    const u = externas[0]!;
    const mio = miembros.has(u.a.pieza) ? u.a : u.b;
    const p = grafo.piezas.find((x) => x.uid === mio.pieza)!;
    const d = def(p.tipo);
    // F10 (D-90): un extremo en un punto libre no está en el catálogo: la unión dice dónde une con su `ancla`.
    const pt = mio.punto === PUNTO_LIBRE ? (u.ancla ? { posicion: new Vector3(...u.ancla) } : undefined) : d && puntosEnVehiculo(d, p).find((x) => x.id === mio.punto);
    if (!pt) return { ok: false, motivo: 'no encuentro el punto de unión' };
    pivote.copy(pt.posicion);
  } else {
    for (const m of miembros) pivote.add(new Vector3(...grafo.piezas.find((x) => x.uid === m)!.posicion));
    pivote.divideScalar(miembros.size);
  }
  const nueva = sumarGiro(elegida.rotacion, eje, grados);
  const delta = cuaternionDe(nueva).multiply(cuaternionDe(elegida.rotacion).invert());
  const g = structuredClone(grafo);
  for (const p of g.piezas) {
    if (!miembros.has(p.uid)) continue;
    const pos = new Vector3(...p.posicion).sub(pivote).applyQuaternion(delta).add(pivote);
    p.posicion = v3(pos).map((x) => Math.round(x * 10000) / 10000) as Vec3;
    p.rotacion = p.uid === uid ? nueva : gradosDe(delta.clone().multiply(cuaternionDe(p.rotacion)));
  }
  for (const p of g.piezas) {
    if (miembros.has(p.uid) && chocaConAlguna(g, def, p, miembros)) return { ok: false, motivo: 'al girar choca con otra pieza' };
  }
  return { ok: true, grafo: g, rotacion: nueva, piezas: [...miembros], pivote: v3(pivote) };
}
