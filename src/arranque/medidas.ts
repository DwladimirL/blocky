// Arranque · F17 (nodo `piezas-chicas`, D-149, D-153): engancha las medidas que se cambian con − y + en la pieza elegida. Vacío hasta que el bloque KIT lo llene: sin él, − y +
// siguen siendo del túnel y nada cambia a la vista. Al llenarlo: `ctx.medidas`, `ctx.entrada.fijarConsultaMedidas` y `mostrarEnAyuda('medidas')`.
import type { MedidaAjustable } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { Contexto } from './contexto';

/** Lo que las medidas comparten con los demás archivos de enganche (`ctx.medidas`). */
export interface MedidasEnJuego {
  /** La pieza y la medida que cambian − y + ahora; null si lo elegido no se ajusta. */
  readonly ahora: { pieza: Uid; medida: MedidaAjustable } | null;
}

export function registrarMedidas(_ctx: Contexto): void {}
