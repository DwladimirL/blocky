// Arranque · F19 (nodos `transmision-armada` y `piezas-transmision`, D-173, D-174): engancha las piezas de la transmisión en el taller. Vacío: lo llena el bloque PIEZAS, que pone
// `ctx.transmision`. Las teclas y la placa de las marchas las engancha el bloque MANEJO donde vive la prueba (`entrada.fijarConsultaF19`, `mostrarEnAyuda('marchas')`).
import type { ArbolGiro } from '../contratos/transmision';
import type { Contexto } from './contexto';

/** Lo que la transmisión comparte con los demás archivos de enganche (`ctx.transmision`). */
export interface TransmisionEnJuego {
  /** El camino de cada motor del vehículo de ahora, con lo que le falta. Vacío sin piezas de transmisión. */
  readonly arboles: readonly ArbolGiro[];
}

export function registrarTransmision(_ctx: Contexto): void {}
