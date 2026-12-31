// Nodo `operaciones-cad` (F23 · BL-T23-OPERAR): el aviso con que la hoja «Dibujar» pide girar o repetir el dibujo elegido. Lo atiende `ModelarF11`, que cierra «Dibujar»
// y abre la operación; así ninguna de las dos hojas conoce a la otra.
import type { DibujoVivo } from '../../editor/dibujo/controlador';

export const EVENTO_OPERAR = 'bl:operar';
export type DetalleOperar = { op: 'girar'; dibujo: DibujoVivo; destino: 'esta' | 'nueva' } | { op: 'repetir'; dibujo: DibujoVivo } | { op: 'vaciar' };

export function pedirOperar(detail: DetalleOperar): void {
  document.dispatchEvent(new CustomEvent<DetalleOperar>(EVENTO_OPERAR, { detail }));
}
