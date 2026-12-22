// Arranque · F16 (nodo `dibujo-caras`, D-144): el enganche de «Dibujar» en las caras. Vacío desde BL-T16-CONTRATOS; lo llena BL-T16-DIBUJAR, que aquí conecta
// `ctx.entrada.fijarConsultaDibujar`, llama a `mostrarEnAyuda('dibujar')` y pone `ctx.dibujo`.
import type { Contexto } from './contexto';

/** Lo que «Dibujar» comparte con los demás archivos de enganche (`ctx.dibujo`). La forma la decide BL-T16-DIBUJAR. */
export type DibujoEnJuego = object;

export function registrarDibujo(_ctx: Contexto): void {}
