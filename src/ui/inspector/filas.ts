// Nodo `inspector-contexto` (F20, `Inspector.md` § La cifra y § La cabecera de sección): el HTML de una cifra y de la cabecera de una sección. Puro.
import type { Cifra } from '../../contratos/stats';
import { escapar, htmlCifra } from '../cifras';

/** Una cifra del panel: 44 px, con su «?»; tocar la fila abre qué la sube y qué la baja. `texto` va en vez del número (ya escapado). */
export function htmlFila(c: Cifra, texto?: string): string {
  const html = htmlCifra(c, { clase: 'bl-stats__fila bl-insp-cifra', conInfo: true, glifo: '?' });
  return texto === undefined ? html : html.replace(/(<span class="bl-cifra__numero">)[^<]*/, (_, a: string) => a + texto);
}

const FLECHA = '<svg class="bl-insp-flecha" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7.5 4.5 5.5 5.5-5.5 5.5"/></svg>';

/** La cabecera de una sección: flecha, título y lo que se lee sin abrir. */
export const htmlCabezaSeccion = (id: string, titulo: string, resumen: string, abierta: boolean): string =>
  `<button type="button" class="bl-insp-sec__cab" data-seccion="${id}" data-prueba="seccion-${id}" aria-expanded="${abierta}" aria-controls="bl-insp-${id}">${FLECHA}<span>${escapar(titulo)}</span><small>${escapar(resumen)}</small></button>`;

/** Una sección con su cuerpo ya hecho. Plegada, el cuerpo sigue en la página: otros nodos escriben en sus filas. */
export const htmlSeccion = (id: string, titulo: string, resumen: string, abierta: boolean, dentro: string): string =>
  `<section class="bl-insp-sec" data-sec="${id}" aria-label="${escapar(titulo)}">${htmlCabezaSeccion(id, titulo, resumen, abierta)}<div class="bl-insp-sec__cuerpo" id="bl-insp-${id}"${abierta ? '' : ' hidden'}>${dentro}</div></section>`;

export const cuantasCifras = (n: number): string => `${n} ${n === 1 ? 'cifra' : 'cifras'}`;
