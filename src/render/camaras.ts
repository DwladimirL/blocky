// Nodo `camaras-vehiculo` (D-42): la lista de cámaras de la creación (la de persecución de siempre más cada pieza cámara colocada),
// la activa y su encuadre. Puro (solo vectores de Three.js): se prueba en Node.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { cajaOrientada, cuaternionDe, type BuscarDef } from '../vehiculo/geometria';

/** El campo de visión de la cámara de persecución, en grados (el de siempre). */
export const CAMPO_PERSECUCION_GRADOS = 60;
/** Campo de visión por defecto de una pieza cámara, si su definición no lo trae. */
export const CAMPO_CAMARA_GRADOS = 70;

export interface CamaraVehiculo {
  /** `persecucion` o el uid de la pieza cámara. */
  id: 'persecucion' | Uid;
  /** «Persecución» o «Cámara 1», «Cámara 2»… en el orden en que están en el grafo. */
  nombre: string;
  /** Campo de visión vertical, en grados. */
  campoVisionGrados: number;
  /** La pieza cámara; ausente en la de persecución. */
  pieza?: PiezaColocada;
}

/** La cámara de persecución primero y, detrás, cada pieza cámara del grafo. Sin piezas cámara, solo la de persecución. */
export function listaDeCamaras(grafo: GrafoVehiculo, def: BuscarDef): CamaraVehiculo[] {
  const lista: CamaraVehiculo[] = [{ id: 'persecucion', nombre: 'Persecución', campoVisionGrados: CAMPO_PERSECUCION_GRADOS }];
  let n = 0;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d?.camara) continue;
    n++;
    lista.push({ id: p.uid, nombre: `Cámara ${n}`, campoVisionGrados: d.camara.campoVisionGrados, pieza: p });
  }
  return lista;
}

/** El índice de la cámara que sigue (da la vuelta). Una lista de una sola cámara se queda donde está. */
export function camaraSiguiente(indice: number, total: number): number {
  return total <= 1 ? 0 : (indice + 1) % total;
}

/** «Cámara: Cámara 2 (3 de 3)» o, sin piezas cámara, `null` (el HUD no dice nada). */
export function textoCamaraActiva(lista: CamaraVehiculo[], indice: number): string | null {
  if (lista.length <= 1) return null;
  const c = lista[Math.min(Math.max(indice, 0), lista.length - 1)]!;
  return `Cámara: ${c.nombre} (${Math.min(Math.max(indice, 0), lista.length - 1) + 1} de ${lista.length})`;
}

export interface EncuadreCamara {
  posicion: Vector3;
  /** Giro de la cámara de Three.js (que mira por −Z): apunta hacia la cara delantera (+Z) de la pieza. */
  rotacion: Quaternion;
}

/**
 * El encuadre de una pieza cámara en el mundo. `cuerpo` es la pose del cuerpo físico que la lleva (la del grupo del dibujo, que cuelga las mallas
 * con las coordenadas del marco del vehículo): la pieza va donde la lleve su cuerpo. Mira hacia +Z de la pieza
 * (su «cara delantera», `D-42`); Three.js mira por −Z, así que se gira media vuelta sobre Y.
 */
export function encuadreDeCamara(pieza: PiezaColocada, cuerpo: Matrix4): EncuadreCamara {
  const local = new Matrix4().compose(new Vector3(...pieza.posicion), cuaternionDe(pieza.rotacion), new Vector3(1, 1, 1));
  const mundo = cuerpo.clone().multiply(local);
  const posicion = new Vector3();
  const giro = new Quaternion();
  mundo.decompose(posicion, giro, new Vector3());
  giro.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
  return { posicion, rotacion: giro };
}

/**
 * Las piezas sólidas que contienen el centro de una cámara (D-42): la cámara está metida dentro de ellas, y verlas por dentro daría una pantalla negra.
 * El dibujo las muestra transparentes mientras esa cámara está activa. No cuenta la propia cámara ni otras piezas cámara.
 */
export function piezasQueEnvuelven(grafo: GrafoVehiculo, def: BuscarDef, uidCamara: Uid): Uid[] {
  const camara = grafo.piezas.find((p) => p.uid === uidCamara);
  if (!camara) return [];
  const centro = new Vector3(...camara.posicion);
  const dentro: Uid[] = [];
  for (const p of grafo.piezas) {
    if (p.uid === uidCamara) continue;
    const d = def(p.tipo);
    if (!d || d.camara) continue;
    const c = cajaOrientada(d, p);
    const rel = centro.clone().sub(c.centro);
    if (c.ejes.every((e, i) => Math.abs(rel.dot(e)) < c.mitad[i]! - 1e-6)) dentro.push(p.uid);
  }
  return dentro;
}
