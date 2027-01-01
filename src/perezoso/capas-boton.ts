// El botón «Capas» (F20, BL-T20-PESO): está desde el arranque en su sitio de siempre; el menú, las leyendas y el dibujo (`src/ui/capas.ts`) llegan al usarlo.
import type { CapaVista } from '../contratos/vistas';
import { engancharAyuda, textoAyuda } from '../ui/barra-contextual';
import { claseTamano } from '../ui/clase-tamano';
import '../ui/capas.css';

/** BL-MJ-10: lo que dice la ayuda del botón «Capas» (mantener el dedo o Tab), con sus teclas. */
export const AYUDA_BOTON_CAPAS = textoAyuda('Capas de análisis', 'G, H, J');
const ICONO_CAPAS = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 21 8 12 13 3 8Z"/><path d="M3 12 12 17 21 12"/><path d="M3 16 12 21 21 16"/></g></svg>`;
/** BL-MJ-10: qué lleva por dentro el botón «Capas»: el ícono, su nombre (a la vista solo en la clase amplia) y la insignia. */
export const HTML_BOTON_CAPAS = `${ICONO_CAPAS}<span class="bl-capas__nombre-boton" aria-hidden="true">Capas</span><span class="bl-capas__insignia" hidden></span>`;


export function crearBotonCapas(): { boton: HTMLButtonElement; fila: HTMLElement } {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'bl-boton bl-capas';
  boton.dataset.prueba = 'capas';
  boton.setAttribute('aria-pressed', 'false');
  boton.setAttribute('aria-expanded', 'false');
  boton.setAttribute('aria-label', 'Capas de análisis');
  boton.title = 'Capas de análisis: esfuerzo (G), aire (H) y flujo (J)';
  boton.dataset.ayuda = AYUDA_BOTON_CAPAS;
  boton.innerHTML = HTML_BOTON_CAPAS;
  boton.addEventListener('pointerdown', (e) => e.stopPropagation());
  engancharAyuda(boton);
  const fila = document.createElement('div');
  fila.className = 'bl-capas-fila';
  return { boton, fila };
}

/** Pone el botón donde toca según el tamaño de la pantalla y si se está probando. */
export function colocarBotonCapas(raiz: HTMLElement, boton: HTMLElement, fila: HTMLElement, enPrueba: boolean): void {
  const clase = claseTamano();
  const hud = raiz.querySelector<HTMLElement>('.bl-hud');
  if (enPrueba && clase === 'CV') {
    hud?.appendChild(fila);
    fila.appendChild(boton);
    return;
  }
  if (enPrueba) {
    const filaHud = hud?.querySelector<HTMLElement>('.bl-hud__fila');
    filaHud?.insertBefore(boton, filaHud.querySelector('[data-accion="reiniciar"]'));
  } else if (clase === 'CH') {
    const barra = raiz.querySelector<HTMLElement>('.bl-barra');
    barra?.insertBefore(boton, barra.querySelector('[data-accion="logica"]'));
  } else raiz.querySelector<HTMLElement>('.bl-camara-taller__columna')?.appendChild(boton);
  fila.remove();
}
