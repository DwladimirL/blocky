// Arranque · F18 (nodo `kit-etapas`, D-159 a D-162): engancha el kit que se arma por etapas. Vacío: lo llena el bloque KIT, que pone `ctx.kit`, las teclas
// (`entrada.fijarConsultaF18('kit', …)`) y sus filas en la hoja «?» (`mostrarEnAyuda('kit')`).
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { Contexto } from './contexto';

/** Lo que el kit comparte con los demás archivos de enganche (`ctx.kit`). */
export interface KitEnJuego {
  /** ¿Hay un kit a medio armar? Mientras lo haya, la guía del motor calla. */
  readonly abierto: boolean;
  /** Empieza a armar esa referencia, con sus etapas (`GrafoVehiculo.kit`), o la sigue si `armado` trae lo que ya había. Si no se puede, no cambia nada y dice por qué. */
  abrir(referencia: GrafoVehiculo, armado?: GrafoVehiculo): { ok: true } | { ok: false; motivo: string };
  /** Sale del kit: lo armado queda como un vehículo normal. */
  cerrar(): void;
}

export function registrarKit(_ctx: Contexto): void {}
