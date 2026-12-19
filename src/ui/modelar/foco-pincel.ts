// Nodo `interfaz-informacion` (F11 · BL-VR-17, desvío D1 de `Pinceles.md` v1.1, PI7): el Pincel con teclado sin recorrer la página.
// - Elegir la pestaña Pincel con Intro o Espacio lleva el foco a la escena (el lienzo), con un anillo y la lectura `LECTURA_PINCEL_TECLADO`.
// - Tab desde la pestaña Pincel (ya activa) llega a la escena en un paso.
// - En la escena, Esc vuelve a la pestaña y Tab pasa a los controles del Pincel (tipo, Radio, Fuerza, Afinar): siguen al alcance del teclado.
// - Con el dedo o el ratón nada cambia: el foco solo se mueve si la pestaña se eligió con una tecla.
// Sin DOM propio: recibe los elementos por funciones, así las pruebas lo corren en Node con elementos de mentira.

/** Lo que dice la hoja mientras el Pincel espera el teclado en la escena. */
export const LECTURA_PINCEL_TECLADO = 'Pincel listo: Espacio pinta, flechas mueven, corchetes cambian el radio · Esc vuelve a la pestaña';

/** Un elemento al que se le puede dar el foco (un `HTMLElement` lo cumple). */
export interface ElementoEnfocable {
  focus(opciones?: FocusOptions): void;
}

/** Lo que hace falta de una tecla (un `KeyboardEvent` lo cumple). */
export interface TeclaFoco {
  key: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  target: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

export interface OpcionesFocoPincel {
  /** La escena (el lienzo 3D). */
  lienzo: () => ElementoEnfocable | null;
  /** La pestaña Pincel de la hoja (se vuelve a dibujar: se busca cada vez). */
  pestana: () => ElementoEnfocable | null;
  /** El primer control de la sección del Pincel (el tipo elegido). */
  primerControl: () => ElementoEnfocable | null;
  /** ¿Es este destino la pestaña Pincel (o algo dentro de ella)? */
  esPestanaPincel: (destino: unknown) => boolean;
  /** ¿La hoja muestra ahora la pestaña Pincel? */
  enPincel: () => boolean;
  /** Avisa cuando el modo teclado empieza o termina (para la lectura y el anillo). */
  alCambiar: (activo: boolean) => void;
}

const sinModificadores = (e: TeclaFoco) => !e.altKey && !e.ctrlKey && !e.metaKey;

/** El foco del Pincel con teclado (BL-VR-17 · D1). */
export class FocoPincelTeclado {
  /** El Pincel espera el teclado en la escena (anillo y lectura a la vista). */
  activo = false;
  /** La próxima elección de la pestaña Pincel viene de una tecla (Intro o Espacio sobre ella). */
  private porTeclado = false;
  /** La pestaña Pincel se eligió con teclado y la hoja aún no la muestra: el foco pasa a la escena en cuanto la muestre. */
  private pendiente = false;

  constructor(private readonly o: OpcionesFocoPincel) {}

  /** Una tecla dentro de la hoja. Intro/Espacio sobre la pestaña Pincel marcan que la elección es con teclado; Tab sobre ella (ya activa) va a la escena. */
  teclaEnHoja(e: TeclaFoco): void {
    this.pendiente = false;
    if (!this.o.esPestanaPincel(e.target) || !sinModificadores(e)) return;
    if (e.key === 'Enter' || e.key === ' ') this.porTeclado = true;
    else if (e.key === 'Tab' && !e.shiftKey && this.o.enPincel()) {
      e.preventDefault();
      this.entrar();
    }
  }

  /** Un clic dentro de la hoja (después de que la pestaña se eligió). Si vino de Intro o Espacio sobre la pestaña Pincel, el foco va a la escena. */
  clicEnHoja(destino: unknown): void {
    const teclado = this.porTeclado;
    this.porTeclado = false;
    this.pendiente = teclado && this.o.esPestanaPincel(destino);
    this.pestanaCambio();
  }

  /** El dedo o el ratón bajaron en la hoja: la elección que siga no es de teclado. */
  punteroEnHoja(): void {
    this.porTeclado = false;
    this.pendiente = false;
  }

  /** Una tecla con el foco en la escena: Esc vuelve a la pestaña; Tab, a los controles del Pincel. Las demás siguen a la entrada del juego. */
  teclaEnLienzo(e: TeclaFoco): void {
    if (!this.activo) return;
    if (!this.o.enPincel()) return this.salir();
    if (!sinModificadores(e)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.salir();
      this.o.pestana()?.focus({ preventScroll: true });
    } else if (e.key === 'Tab' && !e.shiftKey) {
      const c = this.o.primerControl();
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      this.salir();
      c.focus({ preventScroll: true });
    }
  }

  /** La escena perdió el foco (clic en otro lado, otra ventana): sin anillo ni lectura. */
  focoFueraDelLienzo(): void {
    if (this.activo) this.salir();
  }

  /** La hoja cambió de pestaña (o se dibujó): entra si la elección con teclado esperaba al Pincel; sale si ya no lo muestra. */
  pestanaCambio(): void {
    if (this.pendiente && this.o.enPincel()) {
      this.pendiente = false;
      this.entrar();
    } else if (this.activo && !this.o.enPincel()) this.salir();
  }

  private entrar(): void {
    const l = this.o.lienzo();
    if (!l) return;
    this.activo = true;
    this.o.alCambiar(true);
    l.focus({ preventScroll: true });
  }

  private salir(): void {
    if (!this.activo) return;
    this.activo = false;
    this.o.alCambiar(false);
  }
}
