// BL-T11-ARREGLOS (BL-F11-VIVO 5, `Malla.md` MC4): la línea «Choque» en «Stats del vehículo» cuando hay piezas con malla. Va debajo de la masa; sin mallas no sale.
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { lineaChoque, resumenMallas } from '../../stats/mallas';
import { CATALOGO_F13 } from '../../catalogo';
import { huecoSinDetalle } from '../../catalogo/malla/pasos';
import { nombrePieza } from '../../contratos/nombres';
import { dibujosSinChoque, textoSinChoque } from '../../editor/pasos';
import { escapar } from '../cifras';

const def = (tipo: string) => CATALOGO_F13.piezas.find((d) => d.id === tipo);

/** Lo que dice de las piezas de choque aproximado: las que conservan su hueco, con lo que no cuenta; las otras, que chocan con su casco. */
function detalleAproximado(grafo: GrafoVehiculo): string {
  const aprox = grafo.piezas.filter((p) => p.malla?.choqueAproximado);
  const huecas = aprox.filter((p) => huecoSinDetalle(p.malla!));
  const enteras = aprox.filter((p) => !huecas.includes(p)).map((p) => nombrePieza(grafo, p.uid, def));
  const dicen = huecas.slice(0, 2).map((p) => textoSinChoque(nombrePieza(grafo, p.uid, def), dibujosSinChoque(p, def(p.tipo))));
  if (huecas.length > 2) dicen.push(`Y ${huecas.length - 2} más igual.`);
  if (enteras.length) dicen.push(`${enteras.slice(0, 2).join(' y ')}${enteras.length > 2 ? ` y ${enteras.length - 2} más` : ''} ${enteras.length > 1 ? 'pasan' : 'pasa'} el tope de piezas de choque y ${enteras.length > 1 ? 'chocan' : 'choca'} con su envoltura.`);
  return `${dicen.join(' ')} Sube con huecos y formas cóncavas.`;
}

/** El HTML de la línea «Choque» (`.bl-stats__fila[data-choque]`), o '' sin piezas con malla. Pura. */
export function htmlChoqueVehiculo(grafo: GrafoVehiculo): string {
  const l = lineaChoque(resumenMallas(grafo));
  if (!l) return '';
  const detalle = l.dato === 'aprox' ? detalleAproximado(grafo) : l.detalle;
  return `<div class="bl-cifra bl-stats__fila" data-nombre="Choque" data-choque="${l.dato}" data-prueba="stats-choque" title="${escapar(detalle)}">
    <span class="bl-cifra__rotulo"><span class="bl-cifra__nombre">Choque</span></span>
    <span class="bl-cifra__valor"><span class="bl-cifra__numero">${escapar(l.valor)}</span></span>
    <small class="bl-cifra__mueve">${escapar(detalle)}</small>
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
