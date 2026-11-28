// Nodo `interfaz-informacion`: cómo se muestra una cifra. Toda cifra lleva unidad y dice qué la sube o la baja (RD-10).
import type { Cifra } from '../contratos/stats';

export function formatear(valor: number | null, decimales: number): string {
  if (valor === null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: true });
}

function escapar(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Una cifra completa: nombre, valor, unidad, «≈» si es estimada, y su línea de qué la mueve (detalle progresivo). */
export function htmlCifra(c: Cifra, opciones: { conDetalle?: boolean; clase?: string } = {}): string {
  const valor = formatear(c.valor, c.decimales);
  const estimada = c.estimada && c.valor !== null ? '<span class="bl-cifra__estimada" title="Estimada con fórmulas, sin simular">≈</span>' : '';
  const motivo = c.valor === null && c.motivo ? `<span class="bl-cifra__motivo">${escapar(c.motivo)}</span>` : '';
  const detalle = opciones.conDetalle === false ? '' : `<small class="bl-cifra__mueve">${escapar(c.queLaMueve)}</small>`;
  return `<div class="bl-cifra ${opciones.clase ?? ''}" data-mueve="${escapar(c.queLaMueve)}" title="${escapar(c.queLaMueve)}">
    <span class="bl-cifra__nombre">${escapar(c.nombre)}</span>
    <span class="bl-cifra__valor">${estimada}<span class="bl-cifra__numero">${valor}</span> <span class="bl-cifra__unidad">${escapar(c.unidad)}</span></span>
    ${motivo}${detalle}
  </div>`;
}
