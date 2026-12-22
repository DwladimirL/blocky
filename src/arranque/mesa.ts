// Arranque · F17 (nodo `mesa-detalle`, D-148): engancha la mesa donde se arma un conjunto por dentro. Vacío hasta que el bloque MESA lo llene: sin él no hay mesa, K no hace
// nada en el taller y nada cambia a la vista. Al llenarlo: `ctx.mesa`, `ctx.taller.fijarMesa`, `ctx.escena.aislarPiezas`, `ctx.entrada.fijarConsultaMesa` y
// `mostrarEnAyuda('mesa')`.
import type { Contexto } from './contexto';

/** Lo que la mesa comparte con los demás archivos de enganche (`ctx.mesa`). */
export interface MesaEnJuego {
  /** El id del conjunto abierto; null con la mesa cerrada. */
  readonly conjunto: string | null;
}

export function registrarMesa(_ctx: Contexto): void {}
