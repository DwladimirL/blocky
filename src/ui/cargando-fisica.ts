// Placa «Cargando la física…» (D-124, BL-T14-CARGA): sale al pulsar «Probar ▶» si la física aún no cargó (`src/fisica/cargar.ts`). La escena del taller
// se queda detrás. «Volver al taller» la cancela: con toque o ratón, con Intro o Espacio sobre el botón, o con Esc (sobre la placa la atiende ella; con
// el foco en la escena llega por la acción abstracta `subirNivel`, `src/arranque/bucle-juego.ts`). Cancelada, no se entra a la prueba aunque la carga
// termine. Si la carga falla, la placa lo dice con el mismo botón; «Probar ▶» otra vez vuelve a intentarlo.
// Al aparecer, el foco pasa a «Volver al taller» (BL-VR-22: antes quedaba a 36 Tab) y se anuncia con role="status". Colores y medidas de tokens.css
// (vía cargando-fisica.css).
import './cargando-fisica.css';

export const TEXTO_CARGANDO_FISICA = 'Cargando la física…';
export const TEXTO_FALLO_FISICA = 'No se pudo cargar la física. Revisa la conexión y vuelve a probar.';
export const TEXTO_VOLVER_TALLER = 'Volver al taller';

/** Lo que muestra la placa: cargando, el fallo, o nada (escondida). */
export type EstadoPlacaFisica = 'cargando' | 'fallo' | null;

/** Qué hace una tecla pulsada con el foco dentro de la placa: Intro y Espacio pulsan el botón; Esc vuelve al taller. */
export function accionDeTeclaPlaca(code: string): 'pulsar' | 'volver' | null {
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') return 'pulsar';
  if (code === 'Escape') return 'volver';
  return null;
}

/** El texto de la placa para cada estado. Pura. */
export function textoPlacaFisica(e: Exclude<EstadoPlacaFisica, null>): string {
  return e === 'cargando' ? TEXTO_CARGANDO_FISICA : TEXTO_FALLO_FISICA;
}

export class PlacaCargandoFisica {
  readonly el: HTMLElement;
  private readonly texto: HTMLElement;
  private readonly boton: HTMLButtonElement;
  private estadoActual: EstadoPlacaFisica = null;

  /** `alVolver`: lo que hace «Volver al taller» (cancelar la espera y esconder la placa). */
  constructor(raiz: HTMLElement, alVolver: () => void) {
    const doc = raiz.ownerDocument;
    this.el = doc.createElement('div');
    this.el.className = 'bl-cargando-fisica';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    this.el.hidden = true;
    this.texto = doc.createElement('span');
    this.texto.className = 'bl-cargando-fisica__texto';
    this.boton = doc.createElement('button');
    this.boton.type = 'button';
    this.boton.className = 'bl-cargando-fisica__volver';
    this.boton.textContent = TEXTO_VOLVER_TALLER;
    this.boton.addEventListener('click', () => alVolver());
    // La placa atiende sus teclas y no las deja subir: el taller no las toma como acciones (Esc no baja además un nivel del editor).
    this.el.addEventListener('keydown', (e) => {
      const accion = accionDeTeclaPlaca(e.code);
      if (!accion) return;
      e.preventDefault();
      e.stopPropagation();
      if (accion === 'volver') alVolver();
      else if (e.target === this.boton) this.boton.click();
    });
    this.el.addEventListener('keyup', (e) => {
      if (accionDeTeclaPlaca(e.code)) e.stopPropagation();
    });
    this.el.append(this.texto, this.boton);
    raiz.append(this.el);
  }

  get estado(): EstadoPlacaFisica {
    return this.estadoActual;
  }

  mostrar(e: EstadoPlacaFisica): void {
    this.estadoActual = e;
    this.el.hidden = e === null;
    if (e === null) {
      // Si el foco estaba en el botón, vuelve a la escena (no queda en un nodo escondido).
      if (this.el.contains(this.el.ownerDocument.activeElement)) (this.el.ownerDocument.activeElement as HTMLElement).blur();
      return;
    }
    this.el.dataset['estado'] = e;
    this.texto.textContent = textoPlacaFisica(e);
    // BL-VR-22: con teclado, «Volver al taller» queda a un Intro (o Esc) de distancia.
    this.boton.focus({ preventScroll: true });
  }
}
