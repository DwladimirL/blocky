// Nodo `interfaz-informacion` (BL-T4-INTERFAZ, D-35): «Falta fuerza» sale UNA vez en la prueba. La fuente general es la banda del diagnóstico (nombra la pieza,
// lleva la cifra y se abre con un toque); el aviso rojo del HUD (D-36) sobra cuando la banda ya dice el mismo déficit. Puro (sin DOM) para probarlo en Node.
import type { Diagnostico } from '../contratos/diagnostico';

/** true si el diagnóstico ya dice que falta par: un causante cuyo déficit es de `par` («Falta fuerza: necesitas X N·m, tienes Y N·m»). */
export function diagnosticoDiceFaltaFuerza(d: Diagnostico | null | undefined): boolean {
  return !!d && d.causantes.some((c) => c.deficit?.recurso === 'par');
}

/**
 * Los datos del HUD de vuelo sin su aviso «Falta fuerza» cuando el diagnóstico ya lo dice (se devuelve el mismo objeto si no hay nada que quitar).
 * El resto de los avisos del HUD (motor ahogado, rueda patina, mecanismos…) no se toca: dicen otra cosa.
 */
export function sinFaltaFuerzaRepetida<T extends { faltaFuerza?: unknown }>(datos: T, d: Diagnostico | null | undefined): T {
  if (!datos.faltaFuerza || !diagnosticoDiceFaltaFuerza(d)) return datos;
  return { ...datos, faltaFuerza: null };
}

/** El selector del aviso «Falta fuerza» del HUD: sirve para quitarlo del DOM en cuanto la banda lo dice. */
export const SELECTOR_FALTA_FUERZA_HUD = '[data-tipo="falta-fuerza"]';
