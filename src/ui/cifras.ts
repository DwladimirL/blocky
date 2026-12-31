// Nodo `interfaz-informacion`: cómo se muestra una cifra. Toda cifra lleva unidad y dice qué la sube o la baja (RD-10).
import type { Cifra } from '../contratos/stats';

export function formatear(valor: number | null, decimales: number): string {
  if (valor === null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: true });
}

export function escapar(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/**
 * Nombre corto para el HUD del teléfono, donde las columnas son de 40 a 60 px y un nombre largo se parte en cinco líneas.
 * El nombre completo queda en el `title` de la cifra. Un nombre que no está aquí se usa tal cual.
 */
export function nombreCorto(nombre: string): string {
  if (nombre.startsWith('Distancia de frenado')) return 'Frenado';
  if (nombre.startsWith('Radio de giro')) return 'Giro';
  if (nombre.startsWith('Velocidad vertical')) return 'Vel. vertical';
  if (nombre.startsWith('Energía restante')) return 'Energía';
  if (nombre.startsWith('Tiempo de empuje')) return 'T. empuje';
  if (nombre.startsWith('Altitud máxima')) return 'Alt. máx.';
  if (nombre.startsWith('Empuje / peso')) return 'Empuje/peso';
  return nombre;
}

/**
 * Cuántos caracteres de ancho reserva el número de una cifra del HUD, para que la placa no cambie de tamaño (ni de alto en el teléfono)
 * cuando la velocidad pasa de 99 a 100 km/h: se reserva lo que ocupa el valor más largo que puede tener. Una altitud llega a «18.731» m;
 * una velocidad vertical a «−150,3» m/s; el resto, a tres cifras (más los decimales).
 */
export function anchoNumeroCh(c: Pick<Cifra, 'nombre' | 'decimales'>): number {
  if (c.nombre.startsWith('Altitud')) return 6;
  const decimales = c.decimales > 0 ? c.decimales + 1 : 0;
  return (c.nombre.startsWith('Velocidad vertical') ? 4 : 3) + decimales;
}

/** Una cifra completa: nombre, valor, unidad, «≈» si es estimada, y su línea de qué la mueve (detalle progresivo). */
export function htmlCifra(c: Cifra, opciones: { conDetalle?: boolean; clase?: string; nombreCorto?: boolean; anchoNumero?: number; conInfo?: boolean; /** Lo que dice el botón de la explicación; sin él, «ⓘ». */ glifo?: string } = {}): string {
  const valor = formatear(c.valor, c.decimales);
  const estimada = c.estimada && c.valor !== null ? '<span class="bl-cifra__estimada" title="Estimada con fórmulas, sin simular">≈</span>' : '';
  const motivo = c.valor === null && c.motivo ? `<span class="bl-cifra__motivo">${escapar(c.motivo)}</span>` : '';
  const detalle = opciones.conDetalle === false ? '' : `<small class="bl-cifra__mueve">${escapar(c.queLaMueve)}</small>`;
  // Con `nombreCorto`, el HUD lleva las dos formas y el CSS elige: nombre largo en pantallas anchas, corto en el teléfono.
  const corto = nombreCorto(c.nombre);
  const nombre = opciones.nombreCorto && corto !== c.nombre
    ? `<span class="bl-cifra__nombre bl-cifra__nombre--largo">${escapar(c.nombre)}</span><span class="bl-cifra__nombre bl-cifra__nombre--corto" aria-hidden="true">${escapar(corto)}</span>`
    : `<span class="bl-cifra__nombre">${escapar(c.nombre)}</span>`;
  // El ⓘ (BL-P2, 1a de Wlady): en el teléfono vertical «qué la mueve» se abre con un toque, una cifra a la vez; en las demás clases sigue a la vista y el botón no se ve.
  const info = opciones.conInfo && opciones.conDetalle !== false ? `<button type="button" class="bl-cifra__info" data-info aria-expanded="false" aria-label="Qué mueve «${escapar(c.nombre)}»" title="Qué la sube o la baja">${opciones.glifo ?? 'ⓘ'}</button>` : '';
  const titulo = opciones.nombreCorto && corto !== c.nombre ? `${c.nombre}. ${c.queLaMueve}` : c.queLaMueve;
  return `<div class="bl-cifra ${opciones.clase ?? ''}" data-nombre="${escapar(c.nombre)}" data-mueve="${escapar(c.queLaMueve)}" title="${escapar(titulo)}">
    <span class="bl-cifra__rotulo">${nombre}${info}</span>
    <span class="bl-cifra__valor">${estimada}<span class="bl-cifra__numero"${opciones.anchoNumero ? ` style="min-width:${opciones.anchoNumero}ch"` : ''}>${valor}</span> <span class="bl-cifra__unidad">${escapar(c.unidad)}</span></span>
    ${motivo}${detalle}
  </div>`;
}

/**
 * BL-T6-CIERRE (BL-F6-VIVO hallazgo 1): cuando varias cifras del HUD salen «—» por el mismo motivo (el banco quieto deja Giro, Par y Potencia sin valor),
 * el motivo se dice una vez, en una línea aparte con los nombres que cubre, en lugar de repetirse bajo cada cifra. Cada cifra sigue en «—» (nunca 0).
 */
export function motivosComunes(cifras: readonly Cifra[]): { cifras: Cifra[]; lineas: { nombres: string[]; motivo: string }[] } {
  const cuenta = new Map<string, string[]>();
  for (const c of cifras) if (c.valor === null && c.motivo) cuenta.set(c.motivo, [...(cuenta.get(c.motivo) ?? []), c.nombre]);
  const repetidos = new Set([...cuenta].filter(([, n]) => n.length > 1).map(([m]) => m));
  return {
    cifras: cifras.map((c) => {
      if (c.valor !== null || !c.motivo || !repetidos.has(c.motivo)) return c;
      const { motivo: _m, ...resto } = c;
      return resto;
    }),
    lineas: [...repetidos].map((m) => ({ nombres: cuenta.get(m)!.map(nombreCorto), motivo: m })),
  };
}

/** La línea de un motivo común del HUD: «— Giro máx., Par máx. y Potencia: nada gira todavía…», con el texto entero en el `title` (en el teléfono va con elipsis). */
export function htmlMotivoComun(l: { nombres: string[]; motivo: string }): string {
  const nombres = l.nombres.length > 1 ? `${l.nombres.slice(0, -1).join(', ')} y ${l.nombres[l.nombres.length - 1]}` : l.nombres[0];
  const texto = `— ${nombres}: ${l.motivo}`;
  return `<p class="bl-cifra__motivo bl-hud__motivo" data-prueba="hud-motivo" title="${escapar(texto)}">${escapar(texto)}</p>`;
}
