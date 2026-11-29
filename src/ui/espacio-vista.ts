// Nodo `interfaz-informacion`: en el teléfono la vista previa del cambio va abajo, sobre el panel de forma y la paleta.
// Este módulo mide cuánto espacio ocupa todo eso y se lo avisa a `render-escena` (evento en el documento, sin dependencia directa)
// para que la cámara del taller suba el vehículo y la pieza candidata no quede tapada (corrige el hallazgo T1 de la revisión en vivo).

/** `detail.abajoPx`: alto, desde el borde de abajo de la pantalla, que tapa la vista previa (0 si no se ve o si no es teléfono). */
export const EVENTO_ESPACIO_VISTA = 'bl:espacio-vista';

const ES_TELEFONO = '(max-width: 640px)';

/** Alto que tapa la vista previa desde el borde de abajo; 0 fuera del teléfono o con la vista oculta. */
export function espacioQueTapa(vista: HTMLElement): number {
  if (vista.hidden || !window.matchMedia(ES_TELEFONO).matches) return 0;
  return Math.max(0, Math.round(window.innerHeight - vista.getBoundingClientRect().top));
}

/**
 * Vigila la vista previa y el panel de forma. Fija `--bl-forma-alto` en la raíz (la vista se apoya sobre el panel de forma
 * cuando está abierto) y manda el evento cuando cambia el espacio que tapa la vista.
 */
export function vigilarEspacioVista(raiz: HTMLElement, vista: HTMLElement): void {
  if (typeof ResizeObserver === 'undefined') return;
  let ultimo = -1;
  const medir = () => {
    const forma = [...raiz.querySelectorAll<HTMLElement>('.bl-forma')].find((f) => !f.hidden);
    raiz.style.setProperty('--bl-forma-alto', forma ? `${forma.offsetHeight}px` : '0px');
    const px = espacioQueTapa(vista);
    if (px === ultimo) return;
    ultimo = px;
    document.dispatchEvent(new CustomEvent(EVENTO_ESPACIO_VISTA, { detail: { abajoPx: px } }));
  };
  const observador = new ResizeObserver(medir);
  observador.observe(vista);
  const enganchadas = new WeakSet<Element>();
  const enganchar = () => {
    for (const forma of raiz.querySelectorAll('.bl-forma')) {
      if (enganchadas.has(forma)) continue;
      enganchadas.add(forma);
      observador.observe(forma);
    }
  };
  new MutationObserver(enganchar).observe(raiz, { childList: true });
  enganchar();
  window.addEventListener('resize', medir);
  medir();
}
