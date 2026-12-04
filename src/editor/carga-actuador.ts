// Nodo `editor-construccion` (F5, condición 4 de la puerta de F4): los avisos E3 y E4 del panel del actuador en el taller. Puro: se prueba en Node.
// E3: «Falta fuerza: necesitas ≈ X N·m, tienes Y N·m». La carga real sale de la física (peso y aire sobre lo que mueve, a lo largo de su eje; src/fisica/actuadores.ts);
// el taller no simula, así que da el ESTIMADO ESTÁTICO: el mismo cálculo con el peso de lo que cuelga del actuador, en las posiciones que recorre de reposo a activo,
// y se queda con la peor. Sin el aire ni el movimiento: por eso lleva «≈» y dice «estimado sin simular». E4: sin cable a una batería, no hay energía.
import { Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { consumidoresConFuente, esConsumidor } from '../energia/red';
import { configuracionDeActuador } from '../stats/mecanismo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cuaternionDe, GRAVEDAD_REF, masaKg } from '../vehiculo/geometria';
import { EJE_BISAGRA_LOCAL, EJE_PISTON_LOCAL, ladosDeActuador, mueveAlgo, transformacionDeActuador } from '../vehiculo/mecanismos';

/** Margen con que la física dice «falta fuerza» (src/fisica/actuadores.ts, `MARGEN_CARGA`): lo mismo aquí, para que taller y prueba coincidan en el borde. */
const MARGEN_CARGA = 1.001;
/** En cuántos puntos del recorrido de reposo a activo se mide la carga. */
const MUESTRAS = 9;

export interface CargaEstimada {
  /** Lo que la carga pide solo para sostenerse, en la peor posición del recorrido de reposo a activo. */
  pedido: number;
  /** Lo que el actuador da (`esfuerzoMax` de su definición). */
  maximo: number;
  unidad: 'N·m' | 'N';
}

/**
 * La carga estática de un actuador entre su reposo y su activo, o null si no se puede estimar (la pieza no es un actuador, no mueve nada o está en un anillo).
 * Bisagra: el momento del peso de lo que cuelga, alrededor del eje del pasador (`|eje · Σ r × m·g|`). Pistón: el peso de lo que levanta a lo largo de su eje.
 */
export function estimarCargaActuador(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): CargaEstimada | null {
  const pieza = grafo.piezas.find((p) => p.uid === uid);
  const a = pieza && def(pieza.tipo)?.actuador;
  if (!pieza || !a) return null;
  const lados = ladosDeActuador(grafo, def, uid);
  if (!mueveAlgo(lados)) return null;
  const cfg = configuracionDeActuador(pieza, a);
  const q = cuaternionDe(pieza.rotacion);
  const bisagra = a.tipo === 'bisagra-motor';
  const eje = (bisagra ? EJE_BISAGRA_LOCAL : EJE_PISTON_LOCAL).clone().applyQuaternion(q).normalize();
  const centro = new Vector3(...pieza.posicion);
  const peso = new Vector3(0, -GRAVEDAD_REF, 0);
  const masas = [...lados.movil].flatMap((u) => {
    const p = grafo.piezas.find((x) => x.uid === u);
    const d = p && def(p.tipo);
    return p && d ? [{ posicion: new Vector3(...p.posicion), kg: masaKg(d, p) }] : [];
  });
  let pedido = 0;
  for (let i = 0; i < MUESTRAS; i++) {
    const valor = cfg.reposo + ((cfg.activo - cfg.reposo) * i) / (MUESTRAS - 1);
    const t = transformacionDeActuador(pieza, a.tipo, valor);
    let carga = 0;
    for (const m of masas) {
      const fuerza = peso.clone().multiplyScalar(m.kg);
      const donde = m.posicion.clone().applyMatrix4(t);
      carga += bisagra ? eje.dot(new Vector3().crossVectors(donde.sub(centro), fuerza)) : eje.dot(fuerza);
    }
    pedido = Math.max(pedido, Math.abs(carga));
  }
  return { pedido, maximo: a.esfuerzoMax, unidad: bisagra ? 'N·m' : 'N' };
}

/** ¿Pide la carga más de lo que el actuador da? (con el mismo margen que la física). */
export function faltaFuerza(c: CargaEstimada | null): boolean {
  return !!c && c.pedido > c.maximo * MARGEN_CARGA;
}

/** El aviso del panel del actuador (E3 o E4): título con su cifra y la línea de «qué lo sube o lo baja». Null si la pieza está bien. */
export interface AvisoPanelActuador {
  clase: 'falta-fuerza' | 'sin-energia';
  titulo: string;
  detalle: string;
}

const cifraNm = (x: number): string => Math.ceil(x).toLocaleString('es-ES', { useGrouping: false });

/** E4 si no le llega energía (sin cable a una fuente); si no, E3 si el estimado pide más de lo que da. E4 manda: sin energía no hay fuerza que valga. */
export function avisoDeActuador(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): AvisoPanelActuador | null {
  const pieza = grafo.piezas.find((p) => p.uid === uid);
  if (!pieza || !def(pieza.tipo)?.actuador) return null;
  if (esConsumidor(pieza.tipo, def) && !consumidoresConFuente(grafo, def).has(uid)) {
    return { clase: 'sin-energia', titulo: 'Sin energía: cablea una batería.', detalle: 'Sin cable no se mueve, ni con su tecla ni con una regla.' };
  }
  const c = estimarCargaActuador(grafo, def, uid);
  if (c && faltaFuerza(c)) {
    return {
      clase: 'falta-fuerza',
      titulo: `Falta fuerza: necesitas ≈ ${cifraNm(c.pedido)} ${c.unidad}, tienes ${cifraNm(c.maximo)} ${c.unidad}. Se queda donde llega.`,
      detalle: 'Estimado sin simular. Sube con más par máximo o una pieza más liviana.',
    };
  }
  return null;
}
