// BL-T11-ARREGLOS (BL-F11-VIVO 5, `Malla.md` MC4): la línea «Choque» en «Stats del vehículo» cuando hay piezas con malla. Va debajo de la masa; sin mallas no sale.
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { lineaChoque, resumenMallas } from '../../stats/mallas';
import { escapar } from '../cifras';

/** El HTML de la línea «Choque» (`.bl-stats__fila[data-choque]`), o '' sin piezas con malla. Pura. */
export function htmlChoqueVehiculo(grafo: GrafoVehiculo): string {
  const l = lineaChoque(resumenMallas(grafo));
  if (!l) return '';
  return `<div class="bl-cifra bl-stats__fila" data-nombre="Choque" data-choque="${l.dato}" data-prueba="stats-choque" title="${escapar(l.detalle)}">
    <span class="bl-cifra__rotulo"><span class="bl-cifra__nombre">Choque</span></span>
    <span class="bl-cifra__valor"><span class="bl-cifra__numero">${escapar(l.valor)}</span></span>
    <small class="bl-cifra__mueve">${escapar(l.detalle)}</small>
  </div>`;
}

/** Pone (o quita) la línea «Choque» en el cuerpo del panel de stats del taller, tras la fila de la masa. */
export function ponerChoqueEnStats(raiz: ParentNode, grafo: GrafoVehiculo): void {
  const cuerpo = raiz.querySelector('[data-prueba="panel-stats"] .bl-stats__cuerpo');
  if (!cuerpo) return;
  cuerpo.querySelector('[data-prueba="stats-choque"]')?.remove();
  const html = htmlChoqueVehiculo(grafo);
  if (!html) return;
  const filas = [...cuerpo.querySelectorAll('.bl-stats__fila')];
  const masa = filas.find((f) => (f as HTMLElement).dataset?.nombre === 'Masa') ?? null;
  if (masa) masa.insertAdjacentHTML('afterend', html);
  else cuerpo.insertAdjacentHTML('beforeend', html);
}
