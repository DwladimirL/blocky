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

/** Cuántas filas caben en la hoja del teléfono (dos columnas de dos): `Distribucion.md`, «las cifras que cambian (máx. 4)». */
export const MAX_FILAS_COMPACTAS = 4;

/**
 * Las claves de las filas que se ven en la hoja del teléfono: primero las que cambian y se pueden calcular (lo que le importa a quien coloca), y si sobra sitio
 * las demás en su orden. Las otras quedan en la tarjeta (con `data-compacta="no"`) y se ven en laptop y tableta; ninguna cifra se pierde: solo cambia dónde se ve.
 */
export function clavesCompactas(cambios: CambioStat[], max = MAX_FILAS_COMPACTAS): Set<string> {
  const cambia = (c: CambioStat) => c.sentido !== 'igual' && c.antes.valor !== null && c.despues.valor !== null && !resumenFila(c).igualEnPantalla;
  const orden = [...cambios.filter(cambia), ...cambios.filter((c) => !cambia(c))];
  return new Set(orden.slice(0, max).map((c) => c.clave));
}

export function htmlFilaVista(c: CambioStat, compacta = true): string {
  const { flecha, clase, igualEnPantalla } = resumenFila(c);
  const motivo = motivoFila(c);
  // En el teléfono se esconden las filas que no cambian (y no tienen motivo que contar): la tarjeta debe ser chica.
  const igual = igualEnPantalla && !motivo ? ' bl-vista__fila--igual' : '';
  const principal = `<tr class="bl-vista__fila ${clase}${igual}" data-clave="${c.clave}" data-compacta="${compacta ? 'si' : 'no'}" data-mueve="${escapar(c.antes.queLaMueve)}" title="${escapar(c.antes.queLaMueve)}">
        <th scope="row">${escapar(c.antes.nombre)}</th>
        <td class="bl-vista__antes">${formatear(c.antes.valor, c.antes.decimales)}</td>
        <td class="bl-vista__flecha" aria-hidden="true">${flecha}</td>
        <td class="bl-vista__despues">${formatear(c.despues.valor, c.despues.decimales)} <span class="bl-cifra__unidad">${escapar(c.despues.unidad)}</span></td>
      </tr>`;
  if (!motivo) return principal;
  return `${principal}<tr class="bl-vista__sub" data-motivo-de="${c.clave}" data-compacta="${compacta ? 'si' : 'no'}"><td colspan="4" class="bl-vista__motivo-fila">${escapar(motivo)}</td></tr>`;
}

/**
 * La línea única de lo que no se pudo calcular, para el teléfono (una hoja chica no cabe con una línea de motivo por cifra): «— Potencia y Balance de energía: no hay motor».
 * Agrupa las cifras que salen «—» por el mismo motivo. Vacía si todas se calculan. Nunca inventa un valor: es el motivo de cada «—» dicho una sola vez.
 */
export function resumenSinCalculo(cambios: CambioStat[]): string {
  const grupos = new Map<string, string[]>();
  for (const c of cambios) {
    const m = motivoFila(c);
    if (!m) continue;
    grupos.set(m, [...(grupos.get(m) ?? []), c.antes.nombre]);
  }
  return [...grupos.entries()].map(([motivo, nombres]) => `— ${nombres.join(', ')}: ${motivo}`).join(' · ');
}

/**
 * El contenido completo de la tarjeta: título, tabla, motivo, nota y botones. Todo texto se escapa: el motivo puede traer el nombre que un jugador le puso a
 * una pieza («chocaría con …»), y ese nombre puede venir de otra persona (un enlace o un archivo).
 */
export function htmlVistaPrevia(v: VistaPrevia): string {
  const filas = v.diferencia.cambios.filter((c) => SIEMPRE.includes(c.clave) || c.sentido !== 'igual');
  const motivo = v.motivo ? `<p class="bl-vista__motivo">${v.valida ? '' : '✕ '}${escapar(v.motivo)}</p>` : '';
  const botones = v.pideConfirmar
    ? `<div class="bl-vista__botones">
          <button type="button" class="bl-boton" data-accion="cancelar">Cancelar</button>
          <button type="button" class="bl-boton bl-boton--primario" data-accion="confirmar" data-prueba="confirmar" ${v.valida ? '' : 'disabled'}>${v.etiquetaConfirmar !== undefined ? escapar(v.etiquetaConfirmar) : v.titulo.startsWith('Quitar') ? 'Quitar' : v.titulo.startsWith('Cable') ? 'Cablear' : 'Colocar'}</button>
        </div>`
    : `<p class="bl-vista__ayuda">${escapar(v.ayuda ?? (v.valida ? 'Clic para aplicar · Enter' : 'No se puede aplicar aquí'))}</p>`;
  const nota = v.nota ? `<p class="bl-vista__nota" data-prueba="vista-nota">${escapar(v.nota)}</p>` : '';
  const sinCalculo = resumenSinCalculo(filas);
  const compactas = clavesCompactas(filas);
  const resumen = sinCalculo ? `<p class="bl-vista__sin-calculo" data-prueba="vista-sin-calculo">${escapar(sinCalculo)}</p>` : '';
  return `<h3>${escapar(v.titulo)} <span class="bl-vista__etiqueta">vista previa ≈</span></h3>
      <div class="bl-vista__cuerpo"><table><thead><tr><th></th><th>antes</th><th></th><th>después</th></tr></thead><tbody>${filas.map((c) => htmlFilaVista(c, compactas.has(c.clave))).join('')}</tbody></table>
      ${resumen}${motivo}${nota}</div>
      ${botones}`;
}
