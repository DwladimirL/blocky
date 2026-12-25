// Nodo `interfaz-informacion` (BL-P2): la paleta no cabe entera en un teléfono. Con desplazamiento, degradado y una placa «+N ›» (tira) o «+N ▾» (riel)
// que dice cuántas piezas quedan sin ver, para que se sepa que hay más (nunca una paleta «cortada» sin aviso).

export interface Tramo {
  inicio: number;
  fin: number;
}

/**
 * Cuántos elementos no se ven enteros más allá del final de la ventana visible (`ventanaFin`). Puro: recibe las posiciones, no el DOM.
 * `tolerancia` absorbe el redondeo del navegador (un elemento que asoma menos de eso cuenta como visto).
 */
export function contarOcultas(tramos: Tramo[], ventanaFin: number, tolerancia = 2): number {
  return tramos.filter((t) => t.fin > ventanaFin + tolerancia).length;
}

/** El texto de la placa: «+3 ›» en una tira (se desliza a los lados) o «+3 ▾» en un riel (se desliza hacia abajo); vacío si no queda nada. */
export function textoPlacaMas(n: number, horizontal: boolean): string {
  return n > 0 ? `+${n} ${horizontal ? '›' : '▾'}` : '';
}

/** Vigila la paleta y mantiene su placa «+N» al día cuando se desliza, cambia de tamaño o de clase. Devuelve cómo medir otra vez, para quien cambia lo que hay adentro. */
export function vigilarPaleta(paleta: HTMLElement): () => void {
  const placa = paleta.querySelector<HTMLElement>('.bl-paleta__mas');
  const texto = placa?.querySelector<HTMLElement>('.bl-paleta__placa');
  if (!placa || !texto) return () => {};
  const medir = () => {
    if (paleta.hidden || paleta.clientWidth === 0) {
      placa.hidden = true;
      return;
    }
    const horizontal = getComputedStyle(paleta).flexDirection.startsWith('row');
    const tramos: Tramo[] = [...paleta.querySelectorAll<HTMLElement>('.bl-herramienta, .bl-paleta-res')]
      .filter((b) => !b.hidden && b.offsetParent !== null)
      .map((b) => (horizontal ? { inicio: b.offsetLeft, fin: b.offsetLeft + b.offsetWidth } : { inicio: b.offsetTop, fin: b.offsetTop + b.offsetHeight }));
    const fin = horizontal ? paleta.scrollLeft + paleta.clientWidth : paleta.scrollTop + paleta.clientHeight;
    const n = contarOcultas(tramos, fin);
    placa.hidden = n === 0;
    texto.textContent = textoPlacaMas(n, horizontal);
    paleta.dataset.mas = String(n);
  };
  paleta.addEventListener('scroll', medir, { passive: true });
  window.addEventListener('resize', medir);
  document.addEventListener('bl:clase-tamano', medir);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(medir).observe(paleta);
  medir();
  return medir;
}
