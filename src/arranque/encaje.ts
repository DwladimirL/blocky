// Arranque · F16 (nodo `encaje-conectores`, D-140): el enganche del encaje por conectores. Vacío desde BL-T16-CONTRATOS; lo llena BL-T16-ENCAJAR, que aquí conecta
// `ctx.entrada.fijarConsultaMano`, llama a `mostrarEnAyuda('encajar')` y pone `ctx.encaje`.
import type { Contexto } from './contexto';

/** Lo que el encaje comparte con los demás archivos de enganche (`ctx.encaje`). La forma la decide BL-T16-ENCAJAR. */
export type EncajeEnJuego = object;

export function registrarEncaje(_ctx: Contexto): void {}
