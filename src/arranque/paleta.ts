// Arranque · F18 (nodo `paleta-piezas`, D-166): engancha la paleta con buscador, grupos, favoritas y recientes. Vacío: lo llena el bloque PALETA, que pone `ctx.paleta`, la tecla
// (`entrada.fijarConsultaF18('paleta', …)`) y su fila en la hoja «?» (`mostrarEnAyuda('paleta')`).
import type { Contexto } from './contexto';

/** Lo que la paleta comparte con los demás archivos de enganche (`ctx.paleta`). */
export interface PaletaEnJuego {
  /** Lleva el foco al buscador. */
  buscar(): void;
}

export function registrarPaleta(_ctx: Contexto): void {}
