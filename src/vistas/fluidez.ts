// Cuántas líneas de aire se dibujan según la fluidez (F7, criterio 7): si los FPS caen por debajo de la meta, menos líneas, y lo dice; nunca menos de
// `LINEAS_AIRE_MIN` (por debajo, la capa se apaga y lo dice `calcularAire`). Con la fluidez de vuelta, sube de a una línea por llamada: sin vaivén.
// Puro: quien mide (el bucle, con `MedidorFps` de src/rendimiento/medidor.ts) le pasa sus FPS y las líneas que lleva.
import type { CapaAire, CalcularAire } from '../contratos/vistas';
import { LINEAS_AIRE_MIN, LINEAS_AIRE_POR_DEFECTO } from '../contratos/vistas';
import { META_FPS } from '../rendimiento/medidor';
import { calcularAire, motivoMenosLineas } from './aire';

/** Margen bajo la meta antes de quitar líneas, en FPS: los aparatos dan unos 61 y la medida tiembla un cuadro (RD-32). Sin medir. */
export const MARGEN_FPS = 2;

export interface LineasSegunFluidez {
  lineas: number;
  /** Presente si van menos de `LINEAS_AIRE_POR_DEFECTO`: lo que dice la capa (criterio 7). */
  motivoLineas?: string;
}

/**
 * Las líneas para el cuadro siguiente. `fpsMedidos`: los FPS del último segundo; `meta`: la de `presupuesto-rendimiento` (`META_FPS`; null = sin meta,
 * nunca recorta); `actuales`: las que lleva la capa.
 * - Con FPS bajo `meta − MARGEN_FPS`: baja en proporción a lo que falta (al menos una), sin pasar de `LINEAS_AIRE_MIN`.
 * - Con FPS en la meta o más: sube una, hasta `LINEAS_AIRE_POR_DEFECTO`.
 * - En medio: se queda.
 */
export function lineasSegunFluidez(fpsMedidos: number, meta: number | null = META_FPS, actuales: number = LINEAS_AIRE_POR_DEFECTO): LineasSegunFluidez {
  const ahora = Math.max(LINEAS_AIRE_MIN, Math.min(LINEAS_AIRE_POR_DEFECTO, Math.round(Number.isFinite(actuales) ? actuales : LINEAS_AIRE_POR_DEFECTO)));
  let lineas = ahora;
  if (meta !== null && meta > 0 && Number.isFinite(fpsMedidos) && fpsMedidos > 0) {
    if (fpsMedidos < meta - MARGEN_FPS) lineas = Math.max(LINEAS_AIRE_MIN, Math.min(ahora - 1, Math.floor((ahora * fpsMedidos) / meta)));
    else if (fpsMedidos >= meta) lineas = Math.min(LINEAS_AIRE_POR_DEFECTO, ahora + 1);
  } else if (meta === null) lineas = LINEAS_AIRE_POR_DEFECTO;
  return lineas < LINEAS_AIRE_POR_DEFECTO
    ? { lineas, motivoLineas: `Menos líneas (${lineas} de ${LINEAS_AIRE_POR_DEFECTO}) para no bajar de ${meta ?? '—'} FPS.` }
    : { lineas };
}

/**
 * La capa de aire con las líneas que deja la fluidez: pide `LINEAS_AIRE_POR_DEFECTO`, dibuja las de `fluidez` y, si son menos con aire que mover, lo dice
 * (la forma de la capa recortada de los ejemplos del contrato). Lo usa quien engancha la capa al bucle.
 */
export function aireConFluidez(
  fluidez: LineasSegunFluidez,
  grafo: Parameters<CalcularAire>[0],
  def: Parameters<CalcularAire>[1],
  estado: Parameters<CalcularAire>[2],
  velocidadKmh: number,
  densidadAireKgM3?: number,
): CapaAire {
  const capa = calcularAire(grafo, def, estado, velocidadKmh, fluidez.lineas, densidadAireKgM3);
  const { motivoLineas, ...resto } = capa;
  const pedidas = Math.max(capa.lineasPedidas, LINEAS_AIRE_POR_DEFECTO);
  const conAire = capa.centroPresion !== null || capa.lineasDibujadas > 0;
  return capa.lineasDibujadas < pedidas && conAire
    ? { ...resto, lineasPedidas: pedidas, motivoLineas: fluidez.motivoLineas ?? motivoLineas ?? motivoMenosLineas(capa.lineasDibujadas, pedidas) }
    : { ...resto, lineasPedidas: pedidas };
}
