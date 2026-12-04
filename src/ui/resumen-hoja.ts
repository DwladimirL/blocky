// Nodo `interfaz-informacion`: la línea de resumen de la hoja asomada del teléfono vertical («173,5 kg · 2 000 W · 15 min»). Puro (sin DOM).
// Una cifra que no se puede calcular sale «—», nunca 0 (CLAUDE.md); cada una lleva su unidad.
import type { Cifra, ClaveStat, HojaStats } from '../contratos/stats';
import { formatear } from './cifras';

/** Las cifras del resumen, en orden: lo primero que se quiere saber de un vehículo. */
export const CLAVES_RESUMEN: readonly ClaveStat[] = ['masa', 'potencia', 'autonomia'];

/** «173,5 kg» o «—» (con el motivo, aparte, en el `title`). */
export function textoCifraCorta(c: Pick<Cifra, 'valor' | 'unidad' | 'decimales'>): string {
  return c.valor === null ? '—' : `${formatear(c.valor, c.decimales)} ${c.unidad}`;
}

/** El resumen de una línea de la hoja: las tres cifras con unidad, separadas por « · ». */
export function resumenDeHoja(hoja: HojaStats): string {
  return CLAVES_RESUMEN.map((k) => textoCifraCorta(hoja[k])).join(' · ');
}

/** Lo que dice el `title` del resumen: cada cifra con su nombre y qué la sube o la baja, y el motivo de las que salen «—». */
export function ayudaDeResumen(hoja: HojaStats): string {
  return CLAVES_RESUMEN.map((k) => {
    const c = hoja[k];
    return `${c.nombre}: ${textoCifraCorta(c)}${c.valor === null && c.motivo ? ` (${c.motivo})` : ''}. ${c.queLaMueve}`;
  }).join(' ');
}
