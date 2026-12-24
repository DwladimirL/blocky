// Nodo `modelo-vehiculo` (BL-MEC): dónde quedan los agujeros de una pieza de armar con agujeros según su largo, y el agujero más cercano a un toque.
// Puro: lo usan el taller (para pegar el giro de «Unir» a un agujero), el dibujo (los anillos oscuros) y las pruebas.
import { Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { PiezaColocada } from '../contratos/vehiculo';
import { medidasForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { cuaternionDe, defAjustada } from './geometria';

const INDICE = { x: 0, y: 1, z: 2 } as const;
/** A esta distancia (m) o menos de un agujero, un toque se pega a él. */
export const RADIO_PEGADO_M = 0.12;

/** Los centros de los agujeros en el marco de la pieza: uno cada `pasoM`, centrados, mientras quepan con medio paso de borde. Vacío si la pieza no tiene agujeros. */
export function agujerosLocales(deFabrica: DefinicionPieza, p: PiezaColocada): Vec3[] {
  const def = defAjustada(deFabrica, p);
  const a = def.agujeros;
  if (!a) return [];
  const medidas = medidasForma(def, parametrosEfectivos(def, p.parametros));
  const largo = medidas[INDICE[a.aLoLargo]];
  const n = Math.max(1, Math.floor(largo / a.pasoM + 1e-6));
  const centros: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const c: Vec3 = [0, 0, 0];
    c[INDICE[a.aLoLargo]] = Math.round(((i - (n - 1) / 2) * a.pasoM) * 10000) / 10000;
    centros.push(c);
  }
  return centros;
}

/** Los agujeros en el marco del vehículo, con su eje (unitario). */
export function agujerosEnVehiculo(deFabrica: DefinicionPieza, p: PiezaColocada): { posicion: Vector3; eje: Vector3 }[] {
  const def = defAjustada(deFabrica, p);
  const a = def.agujeros;
  if (!a) return [];
  const q = cuaternionDe(p.rotacion);
  const ejeLocal = new Vector3(a.eje === 'x' ? 1 : 0, a.eje === 'y' ? 1 : 0, a.eje === 'z' ? 1 : 0);
  const eje = ejeLocal.applyQuaternion(q).normalize();
  return agujerosLocales(def, p).map((c) => ({ posicion: new Vector3(...c).applyQuaternion(q).add(new Vector3(...p.posicion)), eje: eje.clone() }));
}

/**
 * El agujero de la pieza que atraviesa la recta del toque, o el más cercano al punto tocado, si está a `RADIO_PEGADO_M` o menos. Se mide sin la distancia a lo largo
 * del eje del agujero: tocar la cara de una viga encima de un agujero lo pega aunque el centro del agujero esté en medio del espesor. null si no hay ninguno cerca.
 */
export function agujeroCercano(def: DefinicionPieza, p: PiezaColocada, punto: Vector3): { posicion: Vector3; eje: Vector3 } | null {
  let mejor: { posicion: Vector3; eje: Vector3 } | null = null;
  // F17: en una viga chica, con un agujero cada 50 mm, el toque se pega desde un paso como mucho; en las de antes (paso de 0,12 m o más), como siempre.
  let dMejor = Math.min(RADIO_PEGADO_M, defAjustada(def, p).agujeros?.pasoM ?? RADIO_PEGADO_M);
  for (const h of agujerosEnVehiculo(def, p)) {
    const d = punto.clone().sub(h.posicion);
    d.addScaledVector(h.eje, -d.dot(h.eje));
    const dist = d.length();
    if (dist <= dMejor) (dMejor = dist), (mejor = h);
  }
  return mejor;
}
