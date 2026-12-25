// Arranque · F18 (nodo `separar-piezas`, D-164, D-165): engancha separar lo elegido jalándolo o con «Separar». Vacío: lo llena el bloque SEPARAR, que pone `ctx.separar`, la
// tecla (`entrada.fijarConsultaF18('separar', …)`) y su fila en la hoja «?» (`mostrarEnAyuda('separar')`).
import type { Contexto } from './contexto';

/** Lo que separar comparte con los demás archivos de enganche (`ctx.separar`). */
export interface SepararEnJuego {
  /** ¿Se está jalando algo ahora? La cámara no gira mientras tanto. */
  readonly jalando: boolean;
}

export function registrarSeparar(_ctx: Contexto): void {}
