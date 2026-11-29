// Nodo `interfaz-informacion`: el HTML de la vista previa del cambio (antes → después de cada cifra).
// Puro (sin DOM) para poder probarlo en Node. Reglas: una cifra «—» dice su motivo (CLAUDE.md), y si antes y después
// se ven iguales una vez redondeados sale «＝» sin color, porque una flecha o un color con el mismo número confunde.
import type { CambioStat, ClaveStat } from '../contratos/stats';
import type { VistaPrevia } from '../editor/taller';
import { escapar, formatear } from './cifras';

/** Las cifras que la vista previa muestra siempre (las otras, solo si cambian). */
export const SIEMPRE: ClaveStat[] = ['masa', 'potencia', 'balanceEnergia', 'velocidadMax'];

export interface ResumenFila {
  flecha: '▲' | '▼' | '＝';
  /** Clase de color: vacía cuando no hay mejora ni empeora, o cuando se ven iguales al redondear. */
  clase: '' | 'bl-mejor' | 'bl-peor';
  /** Antes y después se leen igual en pantalla (mismo texto con los decimales de la cifra). */
  igualEnPantalla: boolean;
}

/** Cómo se ve el cambio de una fila: la flecha y el color salen de lo que el jugador lee, no del valor sin redondear. */
export function resumenFila(c: CambioStat): ResumenFila {
  const igualEnPantalla = c.antes.valor !== null && c.despues.valor !== null && formatear(c.antes.valor, c.antes.decimales) === formatear(c.despues.valor, c.despues.decimales);
  if (igualEnPantalla) return { flecha: '＝', clase: '', igualEnPantalla };
  const flecha = c.sentido === 'sube' || c.sentido === 'aparece' ? '▲' : c.sentido === 'baja' || c.sentido === 'desaparece' ? '▼' : '＝';
  const clase = c.esMejor === true ? 'bl-mejor' : c.esMejor === false ? 'bl-peor' : '';
  return { flecha, clase, igualEnPantalla };
}

/** Por qué una cifra de la fila sale «—»: el motivo de la cifra de antes, de después, o de las dos. Vacío si ninguna es «—». */
export function motivoFila(c: CambioStat): string {
  const antes = c.antes.valor === null ? c.antes.motivo?.trim() || 'no se puede calcular' : '';
  const despues = c.despues.valor === null ? c.despues.motivo?.trim() || 'no se puede calcular' : '';
  if (antes && despues) return antes === despues ? antes : `antes: ${antes} · después: ${despues}`;
  if (antes) return `antes: ${antes}`;
  if (despues) return `después: ${despues}`;
  return '';
}

export function htmlFilaVista(c: CambioStat): string {
  const { flecha, clase, igualEnPantalla } = resumenFila(c);
  const motivo = motivoFila(c);
  // En el teléfono se esconden las filas que no cambian (y no tienen motivo que contar): la tarjeta debe ser chica.
  const igual = igualEnPantalla && !motivo ? ' bl-vista__fila--igual' : '';
  const principal = `<tr class="bl-vista__fila ${clase}${igual}" data-clave="${c.clave}" data-mueve="${escapar(c.antes.queLaMueve)}" title="${escapar(c.antes.queLaMueve)}">
        <th scope="row">${escapar(c.antes.nombre)}</th>
        <td class="bl-vista__antes">${formatear(c.antes.valor, c.antes.decimales)}</td>
        <td class="bl-vista__flecha" aria-hidden="true">${flecha}</td>
        <td class="bl-vista__despues">${formatear(c.despues.valor, c.despues.decimales)} <span class="bl-cifra__unidad">${escapar(c.despues.unidad)}</span></td>
      </tr>`;
  if (!motivo) return principal;
  return `${principal}<tr class="bl-vista__sub" data-motivo-de="${c.clave}"><td colspan="4" class="bl-vista__motivo-fila">${escapar(motivo)}</td></tr>`;
}

/** El contenido completo de la tarjeta: título, tabla, motivo, nota y botones. */
export function htmlVistaPrevia(v: VistaPrevia): string {
  const filas = v.diferencia.cambios.filter((c) => SIEMPRE.includes(c.clave) || c.sentido !== 'igual');
  const motivo = v.motivo ? `<p class="bl-vista__motivo">${v.valida ? '' : '✕ '}${v.motivo}</p>` : '';
  const botones = v.pideConfirmar
    ? `<div class="bl-vista__botones">
          <button type="button" class="bl-boton" data-accion="cancelar">Cancelar</button>
          <button type="button" class="bl-boton bl-boton--primario" data-accion="confirmar" data-prueba="confirmar" ${v.valida ? '' : 'disabled'}>${v.etiquetaConfirmar ?? (v.titulo.startsWith('Quitar') ? 'Quitar' : v.titulo.startsWith('Cable') ? 'Cablear' : 'Colocar')}</button>
        </div>`
    : `<p class="bl-vista__ayuda">${v.ayuda ?? (v.valida ? 'Clic para aplicar · Enter' : 'No se puede aplicar aquí')}</p>`;
  const nota = v.nota ? `<p class="bl-vista__nota" data-prueba="vista-nota">${v.nota}</p>` : '';
  return `<h3>${v.titulo} <span class="bl-vista__etiqueta">vista previa ≈</span></h3>
      <table><thead><tr><th></th><th>antes</th><th></th><th>después</th></tr></thead><tbody>${filas.map(htmlFilaVista).join('')}</tbody></table>
      ${motivo}${nota}${botones}`;
}
