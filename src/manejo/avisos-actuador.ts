// Nodo `manejo-vehiculo` (D-35, D-36): el texto de los avisos de un actuador, con el nombre de su pieza y sus cifras con unidad.
import type { AvisoFisica, EstadoActuador } from '../contratos/fisica';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { AvisoActuador, EstadoActuadorFisica } from '../fisica/actuadores';
import type { BuscarDef } from '../vehiculo/geometria';

const coma = (x: number, decimales: number) => x.toFixed(decimales).replace('.', ',');

/** Una cifra con su unidad: «246 N·m», «0,50 m», «90°». */
function cifra(x: number, unidad: 'grados' | 'm', esfuerzo = false): string {
  if (esfuerzo) return unidad === 'grados' ? `${coma(x, 0)} N·m` : `${coma(x, 0)} N`;
  return unidad === 'grados' ? `${coma(x, 0)}°` : `${coma(x, 2)} m`;
}

/**
 * El texto del aviso `aviso` del actuador `uid`, o '' si no es de un actuador. «Falta fuerza» sigue la forma de D-36 («necesitas X, tienes Y»):
 * lo que la carga pide y lo que la pieza da, en la unidad de la pieza.
 */
export function textoAvisoActuador(a: AvisoActuador, grafo: GrafoVehiculo, def: BuscarDef, estados: EstadoActuador[] | undefined): string {
  const pieza = grafo.piezas.find((p) => p.uid === a.uid);
  const d = pieza && def(pieza.tipo);
  const nombre = d?.nombre ?? 'El actuador';
  const e = estados?.find((x) => x.uid === a.uid) as EstadoActuadorFisica | undefined;
  const textos: Partial<Record<AvisoFisica, () => string>> = {
    'actuador-sin-fuerza': () =>
      e ? `Falta fuerza en ${nombre}: necesitas ${cifra(e.esfuerzoPedido ?? e.pedido, e.unidad, true)}, tienes ${cifra(e.esfuerzoMax, e.unidad, true)}. Se queda donde llega.` : `Falta fuerza en ${nombre}: se queda donde llega.`,
    'objetivo-recortado': () => {
      const [min, max] = d?.actuador?.recorrido ?? [0, 0];
      const u = e?.unidad ?? 'grados';
      return `${nombre}: el objetivo está fuera de su recorrido (de ${cifra(min, u)} a ${cifra(max, u)}); va hasta el límite.`;
    },
    'actuador-sin-energia': () => `${nombre} no recibe energía y se queda quieto: únelo con un cable a una batería.`,
  };
  return textos[a.aviso]?.() ?? '';
}
