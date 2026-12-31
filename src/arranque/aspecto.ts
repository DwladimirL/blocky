// Arranque · F20, D-189, D-191 (nodo `materiales-estudio`): los materiales de estudio del taller y la sección «Aspecto». Vacío hasta que lo llene BL-T20-ASPECTO: mientras tanto `ctx.aspecto` es null y nada cambia.
import type { Contexto } from './contexto';

/** Lo que el aspecto comparte con los demás archivos de enganche (`ctx.aspecto`). */
export interface AspectoEnJuego {
  /** El taller se ve con los materiales de estudio. Apagado, con el dibujo de siempre. */
  readonly encendido: boolean;
}

export function registrarAspecto(_ctx: Contexto): void {}
