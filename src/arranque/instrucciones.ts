// Arranque · F18 (nodo `kit-etapas`, D-159, D-163): engancha convertir en kit lo que ya está armado y ordenar sus etapas. Vacío: lo llena el bloque INSTRUCCIONES, que pone
// `ctx.instrucciones`, las teclas (`entrada.fijarConsultaF18('instrucciones', …)`) y sus filas en la hoja «?» (`mostrarEnAyuda('instrucciones')`).
import type { Contexto } from './contexto';

/** Lo que las instrucciones comparten con los demás archivos de enganche (`ctx.instrucciones`). */
export interface InstruccionesEnJuego {
  /** ¿Está a la vista la lista de etapas para cambiarla? */
  readonly abiertas: boolean;
}

export function registrarInstrucciones(_ctx: Contexto): void {}
