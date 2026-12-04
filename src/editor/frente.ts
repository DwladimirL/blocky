// Nodo `editor-construccion` (BL-VR-4): elegir el frente del vehículo. Puro: se prueba en Node.
// El frente es siempre +Z (CLAUDE.md, ejes; la física empuja hacia +Z). Si se armó mirando a otro lado, se gira el vehículo entero 90° sobre el eje
// vertical hasta que el lado que se quiere de frente quede hacia +Z: las piezas cambian de lugar y de giro, pero no sus uniones, cables ni lógica.
// Es un cambio más del grafo (se deshace con Ctrl+Z) y no toca ningún contrato.
import { Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, cuaternionDe, gradosDe } from '../vehiculo/geometria';

/** −90: el lado izquierdo del vehículo (+X) pasa a ser el frente. +90: el lado derecho (−X) pasa a ser el frente. */
export type SentidoFrente = 90 | -90;

const redondear = (x: number) => {
  const r = Math.round(x * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
};

/**
 * El eje del giro pasa por el centro de la caja del vehículo (en planta). Un giro de 90° deja la caja con el mismo centro: el vehículo gira en su lugar,
 * y cuatro giros lo dejan exactamente como estaba. Las piezas guardan sus distancias entre sí, así que las uniones siguen calzando.
 */
export function pivoteDe(grafo: GrafoVehiculo, def: BuscarDef): { x: number; z: number } {
  const caja = cajaVehiculo(grafo, def);
  if (caja.isEmpty()) return { x: 0, z: 0 };
  const c = caja.getCenter(new Vector3());
  return { x: c.x, z: c.z };
}

/**
 * Gira el vehículo entero 90° sobre el eje vertical (Y) para cambiar cuál de sus lados es el frente. Con `sentido` −90, lo que estaba a la izquierda queda
 * adelante; con +90, lo que estaba a la derecha. Falla, sin cambiar nada, si alguna pieza queda con un giro que no se escribe en pasos de 15° (D-21).
 */
export function girarFrente(grafo: GrafoVehiculo, def: BuscarDef, sentido: SentidoFrente): { ok: true; grafo: GrafoVehiculo } | { ok: false; motivo: string } {
  if (grafo.piezas.length === 0) return { ok: false, motivo: 'el vehículo está vacío' };
  const pivote = pivoteDe(grafo, def);
  // Girar +90° sobre Y lleva +X (izquierda) a −Z (atrás); por eso, para traer la izquierda adelante se gira −90°.
  const giro = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (sentido * Math.PI) / 180);
  const g = structuredClone(grafo);
  for (const p of g.piezas) {
    const rel = new Vector3(p.posicion[0] - pivote.x, p.posicion[1], p.posicion[2] - pivote.z).applyQuaternion(giro);
    p.posicion = [redondear(rel.x + pivote.x), redondear(rel.y), redondear(rel.z + pivote.z)];
    const q = giro.clone().multiply(cuaternionDe(p.rotacion));
    const rot = gradosDe(q);
    const error = (2 * Math.acos(Math.min(1, Math.abs(cuaternionDe(rot).dot(q)))) * 180) / Math.PI;
    if (error > 0.01) return { ok: false, motivo: `la pieza ${p.uid} quedaría con un giro que no va en pasos de 15°` };
    p.rotacion = rot.map((x) => (Object.is(x, -0) ? 0 : x)) as Vec3;
  }
  return { ok: true, grafo: g };
}

/** «El lado izquierdo ahora es el frente.» o «El lado derecho ahora es el frente.», para el aviso. */
export function textoFrente(sentido: SentidoFrente): string {
  return sentido === -90 ? 'Girado 90°: el lado que estaba a la izquierda ahora es el frente (la flecha del suelo).' : 'Girado 90°: el lado que estaba a la derecha ahora es el frente (la flecha del suelo).';
}
